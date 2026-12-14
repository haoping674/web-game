import { Vector3 } from 'three'
import type { CartonContacts } from './cartonContacts'
import { COLUMNS, SHEET_ROWS, type PaperPoint, type PaperRow } from './tissueDimensions'

/** Shape matching for the permanent creases left by squeezing a loose sheet. */
export class CrumpledPaper {
  private readonly folds = new Map<PaperPoint, Vector3>()
  private readonly centre = new Vector3()
  private readonly shift = new Vector3()
  private amount = 0

  constructor(rows: PaperRow[], grip: PaperPoint) {
    const seed = grip.position.x + grip.position.z
    const mean = new Vector3()
    for (const row of rows) {
      const latitude = (row.id / (SHEET_ROWS - 1) - 0.5) * 3.25
      row.points.forEach((point, i) => {
        const c = i + (row.start ?? 0)
        const wave = Math.sin(c * 2.36 + row.id * 1.38 + seed)
        const angle = c / (COLUMNS - 1) * Math.PI * 2.1 + latitude * 0.85 + wave * 0.24
        const phi = latitude + Math.sin(c * 1.55 - row.id * 1.9) * 0.21
        const radius = 0.22 + 0.047 * wave + Math.sin(row.id * 2.2 - c) * 0.029
        const fold = new Vector3(Math.cos(phi) * Math.cos(angle), Math.sin(phi) * 0.88,
          Math.cos(phi) * Math.sin(angle)).multiplyScalar(radius)
        this.folds.set(point, fold)
        mean.add(fold)
      })
    }
    mean.divideScalar(this.folds.size)
    for (const fold of this.folds.values()) fold.sub(mean)
  }

  squeeze(dt: number, carton: CartonContacts, held?: PaperPoint) {
    this.amount = Math.min(1, this.amount + dt * 2.6)
    const centre = this.centre.set(0, 0, 0)
    for (const point of this.folds.keys()) centre.add(point.position)
    centre.divideScalar(this.folds.size)
    if (held) centre.lerp(this.shift.subVectors(held.position, this.folds.get(held)!), this.amount)
    carton.supportWad(centre, 0.218 * this.amount)
    const stiffness = 0.014 + this.amount ** 2 * 0.57
    for (const [point, fold] of this.folds) {
      const delta = this.shift.addVectors(centre, fold).sub(point.position).multiplyScalar(stiffness)
      point.position.add(delta)
      point.previous.addScaledVector(delta, 0.86)
    }
  }
}
