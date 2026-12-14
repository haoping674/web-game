import { Box3, Vector3 } from 'three'
import { BoxMotion } from './boxMotion'
import { CartonContacts, projectTable } from './cartonContacts'
import { CrumpledPaper } from './crumpledPaper'
import { PaperLayerContacts, paperBounds } from './paperLayerContacts'
import { splitCorner, type Side } from './paperTopology'
import { COLUMNS, FLOOR, LIP_HALF_DEPTH, LIP_HALF_LENGTH, PAPER_CLEARANCE, PITCH, SHEET_ROWS, TOP, WIDTH, type CartonPose, type PaperPoint, type PaperRow } from './tissueDimensions'

export { BOX_DEPTH, BOX_HEIGHT, BOX_LENGTH, COLUMNS, FLOOR, PITCH, SHEET_ROWS, SLOT_HALF_DEPTH, SLOT_HALF_LENGTH, WIDTH } from './tissueDimensions'
export type { PaperRow } from './tissueDimensions'

const COUPLING_DISTANCE = 0.68
const EXPOSED = 0.52
const TOTAL = (SHEET_ROWS - 1) * PITCH
const INTERACTIVE_SHEETS = 32
const ARCHIVED_SHEETS = 16
const PILE_CELL = 0.12
const PILE_LIMIT = FLOOR + 0.18
const ASSIST_DIRECTIONS = [1, -1, 0, -0.65, 0.65] as const

type Point = PaperPoint
type PaperBends = { across: Float32Array; along: Float32Array }
export type Offcut = {
  rows: PaperRow[]; bends: PaperBends; age: number; awake: number; version: number; bounds: Box3
  wad?: CrumpledPaper; landed?: boolean
}
type Grip = {
  point: Point; target: Vector3; offset: Vector3; piece?: Offcut
  origin: Vector3; velocity: Vector3; time: number; still: number; corner?: Side
  column: number; rowId: number; canCrumple: boolean
}
export type PaperEvents = {
  draw: (strength: number, x: number, z: number) => void
  slide?: (speed: number, friction: number, x: number, z: number) => void
  impact?: (strength: number, x: number, z: number, surface: 'table' | 'edge') => void
  land?: (strength: number, x: number, z: number) => void
  brush?: (strength: number, x: number, z: number) => void
  tear?: (x: number, z: number) => void
  crumple?: (x: number, z: number) => void
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const node = (): Point => ({ position: new Vector3(), previous: new Vector3() })

function captureBends(rows: PaperRow[]): PaperBends {
  const across = new Float32Array(rows.length * COLUMNS)
  const along = new Float32Array(rows.length * COLUMNS)
  const acrossSpan = 2 * WIDTH / (COLUMNS - 1)
  const alongSpan = 2 * PITCH
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]
    const far = rows[r + 2]
    for (let c = 0; c < row.points.length; c++) {
      const point = rows[r].points[c].position
      const index = r * COLUMNS + c
      if (c + 2 < row.points.length) {
        across[index] = clamp(point.distanceTo(rows[r].points[c + 2].position), acrossSpan * 0.52, acrossSpan)
      }
      const other = far?.points[c + (row.start ?? 0) - (far.start ?? 0)]
      if (other) {
        along[index] = clamp(point.distanceTo(other.position), alongSpan * 0.52, alongSpan)
      }
    }
  }
  return { across, along }
}

export class PaperPhysics {
  rows: PaperRow[] = []
  upcoming: PaperRow[] = []
  offcuts: Offcut[] = []
  archived: Offcut[] = []
  speed = 0
  economy = false
  gentle = false
  tension = 0
  lipDeflection = 0
  produced = 0
  grip: Grip | null = null
  readonly boxMotion = new BoxMotion()
  readonly box = this.boxMotion.pose
  readonly events: PaperEvents
  private exposed = EXPOSED
  private assistTime = 0
  private assistFast = false
  private assistSide = 1
  private releaseTime = 0
  private serial = 0
  private torn = false
  private pullPace = 0
  private pop = 0
  private time = 0
  private difference = new Vector3()
  private profile = new Vector3()
  private load = new Vector3()
  private readonly heldPosition = new Vector3()
  private readonly carton = new CartonContacts()
  private readonly paperContacts = new PaperLayerContacts()
  private readonly upcomingGuides = new WeakMap<Point, Vector3>()
  private readonly previousBox: CartonPose = { x: 0, z: 0, lift: 0, yaw: 0, sag: 0 }
  private contactTick = 0
  private lipVelocity = 0
  private sliding = false
  private feedDistance = 0
  private pileDirty = true
  private readonly pile = new Map<number, number>()

  constructor(events: PaperEvents) {
    this.events = events
    this.setGuidedPaper(this.rows, this.exposed, false)
  }

  private world(x: number, y: number, z: number, out: Vector3) {
    const c = Math.cos(this.box.yaw)
    const s = Math.sin(this.box.yaw)
    return out.set(x * c + z * s + this.box.x, y + this.box.lift, -x * s + z * c + this.box.z)
  }

  private silhouette(row: number, column: number, exposed: number, pending: boolean, out: Vector3) {
    const u = column / (COLUMNS - 1) * 2 - 1
    const distance = row === 0 ? 0 : (row - 1) * PITCH + this.leadingGap(exposed)
    const spread = 1 - Math.exp(-distance * 4.8)
    const edge = u * (LIP_HALF_LENGTH - 0.025 + spread * 0.26)
    const phase = (this.serial + Number(pending)) * 1.57
    const folds = Math.sin(u * 9.2 + phase) * 0.065 + Math.sin(u * 17 + distance * 4.2) * 0.029
    const drape = distance * 0.98 / (1 + distance * distance * 0.50)
    const lift = pending ? 0 : this.pop * (0.12 + 0.04 * Math.sin(u * 4 + phase))
    const y = TOP - this.box.sag + 0.01 + drape + spread * (lift - u * u * 0.115 + 0.032 * Math.sin(u * 5 + phase))
    const slitCenter = pending ? -LIP_HALF_DEPTH * 0.53 : LIP_HALF_DEPTH * 0.36
    const exit = clamp(slitCenter + (pending ? 0 : this.lipDeflection * 0.6) + folds * 0.21, -LIP_HALF_DEPTH + 0.010, LIP_HALF_DEPTH - 0.010)
    const z = exit + (folds + lift * 0.65) * spread + distance * distance * 0.14
    return this.world(edge, y, z, out)
  }

  private leadingGap(exposed: number) {
    return Math.max(0.013, exposed - Math.floor(exposed / PITCH) * PITCH)
  }

  private setGuidedPaper(rows: PaperRow[], exposed: number, pending: boolean) {
    const rowCount = Math.min(SHEET_ROWS, Math.floor(exposed / PITCH) + 2)
    while (rows.length < rowCount) {
      rows.unshift({ id: SHEET_ROWS - rows.length - 1, points: Array.from({ length: COLUMNS }, node) })
    }
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < COLUMNS; c++) {
        const sample = rows[r].points[c]
        const guide = this.silhouette(r, c, exposed, pending, this.profile)
        const prior = pending ? this.upcomingGuides.get(sample) : undefined
        if (prior && r > 0) {
          // Feed from the slot without erasing a fold displaced by another sheet.
          const delta = this.difference.subVectors(guide, prior)
          sample.position.add(delta)
          sample.previous.add(delta)
        } else {
          sample.position.copy(guide)
          sample.previous.copy(guide)
        }
        if (pending) {
          if (prior) prior.copy(guide)
          else this.upcomingGuides.set(sample, guide.clone())
        }
      }
    }
  }

  grab(row: number, column: number, target: Vector3, piece?: Offcut, now = 0): boolean {
    if (piece ? !this.offcuts.includes(piece) : row < 1) return false
    const strip = (piece?.rows ?? this.rows)[row]
    const sample = strip?.points[column]
    if (!sample) return false
    this.assistTime = 0
    this.releaseTime = 0
    const edge = !piece && !this.torn && strip.id >= SHEET_ROWS - 2
    this.grip = {
      point: sample, target: sample.position.clone(), offset: sample.position.clone().sub(target), piece,
      origin: sample.position.clone(), velocity: new Vector3(), time: now, still: 0,
      column: column + (strip.start ?? 0), rowId: strip.id, canCrumple: piece?.rows.length === SHEET_ROWS,
      corner: edge && column <= 2 ? -1 : edge && column >= COLUMNS - 3 ? 1 : undefined,
    }
    if (piece) {
      piece.age = 0
      this.wake(piece)
    }
    return true
  }

  move(target: Vector3, now?: number) {
    const grip = this.grip
    if (!grip) return
    const delta = this.difference.copy(target).add(grip.offset).sub(grip.target)
    if (delta.lengthSq() < 0.000001) return
    const elapsed = now === undefined ? grip.still : (now - grip.time) / 1000
    if (elapsed > 0.11) grip.velocity.set(0, 0, 0)
    grip.velocity.lerp(delta.multiplyScalar(1 / clamp(elapsed, 0.008, 0.11)).clampLength(0, 22), 0.62)
    grip.target.copy(target).add(grip.offset)
    if (grip.canCrumple && grip.target.distanceToSquared(grip.origin) > 0.045) grip.canCrumple = false
    grip.time = now ?? 0
    grip.still = 0
    if (grip.piece) return
    const reach = this.difference.subVectors(grip.target, grip.origin)
    if (grip.corner) {
      const side = grip.corner
      const outward = (v: Vector3) => side * (v.x * Math.cos(this.box.yaw) - v.z * Math.sin(this.box.yaw))
      if (outward(reach) > Math.max(0.46, reach.y * 0.63) && reach.y > 0.19 && outward(grip.velocity) > 3.6) {
        this.tearCorner(grip, side)
        return
      }
    }
    if (reach.y > 0.38) this.pullPace = Math.max(this.pullPace, grip.velocity.y)
  }

  private looseSheet(rows: PaperRow[]): Offcut {
    const piece = {
      rows, bends: captureBends(rows), age: 0, awake: 1.45, version: 0,
      bounds: paperBounds(rows, new Box3()),
    }
    this.offcuts.push(piece)
    return piece
  }

  private tearCorner(grip: Grip, side: Side) {
    this.torn = true
    const fragment = splitCorner(this.rows, side, grip.point)
    grip.piece = this.looseSheet(fragment)
    this.speed = this.pullPace = this.tension = 0
    this.sliding = false
    for (const { points } of fragment) for (const point of points) {
      point.previous.copy(point.position).addScaledVector(grip.velocity, -0.003)
    }
    this.events.tear?.(grip.point.position.x, grip.point.position.z)
  }

  release(fling = false) {
    if (fling && this.grip) {
      const grip = this.grip
      // A quick swipe can end before the solver catches up to the finger.
      // Carry through only a deliberate upward stroke, never a short tug.
      if (!grip.piece && grip.still < 0.105 && grip.target.y - grip.origin.y > 0.92 && grip.velocity.y > 3.45) {
        this.assistTime = 0.55
        this.assistFast = true
        this.assistSide = clamp(grip.velocity.x / 5, -1, 1)
        return
      }
      this.releaseTime = 1 / 44
      return
    }
    const piece = this.grip?.piece
    if (piece) {
      this.wake(piece)
      piece.awake = Math.max(piece.awake, 1.25)
    }
    this.grip = null
    this.assistTime = 0
    this.releaseTime = 0
  }

  pull(fast: boolean) {
    const row = this.rows.length - 1
    const side = ASSIST_DIRECTIONS[this.serial % ASSIST_DIRECTIONS.length]
    const column = clamp(Math.round((COLUMNS - 1) / 2 - side * (fast ? 3 : 1)) - (this.rows[row].start ?? 0),
      0, this.rows[row].points.length - 1)
    if (!this.grip && this.grab(row, column, this.rows[row].points[column].position)) {
      this.assistFast = fast
      this.assistSide = side
      this.assistTime = fast ? 0.53 : 1.25
    }
  }

  private constrain(a: Point, b: Point, rest: number, stiffness: number, fixed = false) {
    const p = a.position
    const q = b.position
    const x = q.x - p.x
    const y = q.y - p.y
    const z = q.z - p.z
    const length = Math.sqrt(x * x + y * y + z * z)
    if (length < 0.00001) return
    const factor = (1 - rest / length) * stiffness * (fixed ? 1 : 0.5)
    if (!fixed) {
      p.x += x * factor
      p.y += y * factor
      p.z += z * factor
    }
    q.x -= x * factor
    q.y -= y * factor
    q.z -= z * factor
  }

  private relax(rows: PaperRow[], attached: boolean, bends?: PaperBends) {
    for (let r = 0; r < rows.length; r++) {
      const span = WIDTH * (attached && r === 1 ? 0.88 : 1) / (COLUMNS - 1)
      const spacing = attached && r === 0 ? this.leadingGap(this.exposed) : PITCH
      const diagonal = Math.sqrt(span * span + spacing * spacing)
      const current = rows[r]
      const next = rows[r + 1]
      const far = rows[r + 2]
      const fixed = attached && r === 0
      const shift = (current.start ?? 0) - (next?.start ?? 0)
      const farShift = (current.start ?? 0) - (far?.start ?? 0)
      const points = current.points
      for (let c = 0; c < points.length; c++) {
        const index = r * COLUMNS + c
        if (c + 1 < points.length && !fixed) this.constrain(points[c], points[c + 1], span, 0.88)
        if (c + 2 < points.length && !fixed) this.constrain(points[c], points[c + 2], bends?.across[index] ?? span * 1.95, bends ? 0.30 : 0.21)
        if (!next) continue
        const below = c + shift
        const adjacent = next.points[below]
        if (adjacent) this.constrain(points[c], adjacent, spacing, 0.93, fixed)
        if (next.points[below + 1]) this.constrain(points[c], next.points[below + 1], diagonal, fixed ? 0.22 : 0.42, fixed)
        if (adjacent && c + 1 < points.length) this.constrain(points[c + 1], adjacent, diagonal, fixed ? 0.22 : 0.42, fixed)
        if (far?.points[c + farShift]) this.constrain(points[c], far.points[c + farShift],
          bends?.along[index] ?? spacing + PITCH, bends ? 0.28 : 0.19, fixed)
      }
    }
  }

  private integrate(rows: PaperRow[], attached: boolean, dt: number, piece?: Offcut) {
    const land = piece && !piece.landed ? this.events.land : undefined
    const gravity = (attached ? 48 : 33) * dt * dt
    const grip = this.grip
    const pinched = grip && rows === (grip.piece?.rows ?? this.rows)
    const yaw = this.box.yaw
    const cos = Math.cos(yaw)
    const sin = Math.sin(yaw)
    const pace = attached && !this.gentle ? Math.min(1, this.speed / 5) : 0
    let landingSpeed = 0.65
    let landing: Vector3 | undefined
    for (let r = attached ? 1 : 0; r < rows.length; r++) {
      const row = rows[r]
      const flutter = Math.sin(this.time * 18 - r * 0.78 + this.serial) * pace
      for (let c = 0; c < row.points.length; c++) {
        const column = c + (row.start ?? 0)
        const sample = row.points[c]
        const velocity = this.difference.subVectors(sample.position, sample.previous).multiplyScalar(attached ? 0.973 : 0.982)
        velocity.z *= attached ? 0.95 : 0.989
        if (!attached && velocity.y < 0) velocity.y *= 1 - Math.min(0.16, -velocity.y * 1.3)
        velocity.clampLength(0, 0.24)
        sample.previous.copy(sample.position)
        sample.position.add(velocity)
        sample.position.y -= gravity
        const desk = land ? this.support(sample) : FLOOR + PAPER_CLEARANCE
        if (land && sample.previous.y > desk + 0.004 && sample.position.y <= desk) {
          const speed = (gravity - velocity.y) / dt
          if (speed > landingSpeed) {
            landing = sample.position
            landingSpeed = speed
          }
        }
        if (attached && (!grip || grip.piece || r < 3)) {
          const guide = this.silhouette(r, column, this.exposed, false, this.profile)
          const folding = r < 3 ? 0.32 : 0.225 / (1 + Math.max(0, r - 7) * 0.20)
          sample.position.lerp(guide, folding / (1 + this.tension * 0.34))
        } else if (attached) {
          sample.position.z += flutter * (column - 7) * 0.00054
        }
        if (pinched) {
          // Gather the first few folds towards the fingers. Neighbouring
          // creases buckle in opposite directions instead of forming a cone.
          const dc = column - grip.column
          const dr = row.id - grip.rowId
          const weight = 1 - (dc * dc + dr * dr * 0.58) / 11
          if (weight > 0 && dc !== 0) {
            const tuck = dc * weight * 0.015
            const ridge = (Math.abs(dc) === 1 ? 1 : -1) * weight * 0.017
            sample.position.x += ridge * sin - tuck * cos
            sample.position.z += ridge * cos + tuck * sin
          }
        }
      }
    }
    if (landing && piece) {
      land?.(landingSpeed, landing.x, landing.z)
      piece.landed = true
    }
  }

  replaceBox() {
    this.release()
    this.boxMotion.reset()
    this.carton.begin(this.box, this.box)
    this.speed = 0
    this.tension = 0
    this.lipDeflection = 0
    this.sliding = false
    this.lipVelocity = 0
    this.feedDistance = 0
    this.torn = false
    this.pullPace = this.pop = 0
    this.exposed = EXPOSED
    this.rows = []
    this.upcoming = []
    this.setGuidedPaper(this.rows, this.exposed, false)
  }

  clearTable(): void {
    this.offcuts = []
    this.archived = []
    this.pile.clear()
    this.pileDirty = true
  }

  private pileCell(x: number, z: number): number {
    return Math.floor(x / PILE_CELL) * 8192 + Math.floor(z / PILE_CELL)
  }

  private rebuildPile(): void {
    this.pile.clear()
    for (const piece of [...this.archived, ...this.offcuts]) {
      if (piece.awake || piece.bounds.min.y > PILE_LIMIT) continue
      for (const { points } of piece.rows) {
        for (const { position } of points) {
          if (position.y > PILE_LIMIT) continue
          const cell = this.pileCell(position.x, position.z)
          const height = position.y + PAPER_CLEARANCE * 0.72
          if (height > (this.pile.get(cell) ?? FLOOR)) this.pile.set(cell, height)
        }
      }
    }
    this.pileDirty = false
  }

  private support(point: Point): number {
    const { position } = point
    if (position.y > PILE_LIMIT + PAPER_CLEARANCE) return FLOOR + PAPER_CLEARANCE
    return this.pile.get(this.pileCell(position.x, position.z)) ?? FLOOR + PAPER_CLEARANCE
  }

  private archiveSettled(): void {
    if (this.offcuts.length <= INTERACTIVE_SHEETS) return
    const candidates = this.offcuts.filter(piece => !piece.awake && piece !== this.grip?.piece)
    if (!candidates.length) return
    // Retain the exposed sheets on top for picking. Sink older shared footprints into the pile first.
    const buried = candidates.find(piece => this.offcuts.some(other =>
      other !== piece && !other.awake && other.bounds.min.y >= piece.bounds.min.y
      && other.bounds.intersectsBox(piece.bounds)))
    const piece = buried ?? candidates[0]
    this.offcuts.splice(this.offcuts.indexOf(piece), 1)
    const slot = this.archived.findIndex(other => {
      const a = other.bounds
      const b = piece.bounds
      return Math.abs(a.min.x + a.max.x - b.min.x - b.max.x) < 0.54
        && Math.abs(a.min.z + a.max.z - b.min.z - b.max.z) < 0.54
    })
    if (slot >= 0) this.archived.splice(slot, 1)
    else if (this.archived.length >= ARCHIVED_SHEETS) this.archived.shift()
    this.archived.push(piece)
    this.pileDirty = true
  }

  private advanceBox(dt: number, grip: Grip | null) {
    Object.assign(this.previousBox, this.box)
    const { x, z, yaw, lift, sag } = this.box
    const followsBox = this.boxMotion.grabbed || this.boxMotion.moving
    const impact = this.boxMotion.update(dt, this.load, grip ? grip.point.position.x - x : 0)
    this.carton.begin(this.previousBox, this.box)
    if (impact > 0.48) this.events.impact?.(impact, this.box.x, this.box.z, this.boxMotion.impactSurface)
    if (!followsBox || (x === this.box.x && z === this.box.z && yaw === this.box.yaw && lift === this.box.lift && sag === this.box.sag)) return
    const c = Math.cos(this.box.yaw - yaw)
    const s = Math.sin(this.box.yaw - yaw)
    const offsetY = this.box.lift - lift + sag - this.box.sag
    for (const { points } of this.rows) {
      for (const { position, previous } of points) {
        for (const p of [position, previous]) {
          const localX = p.x - x
          const localZ = p.z - z
          p.set(localX * c + localZ * s + this.box.x, p.y + offsetY, -localX * s + localZ * c + this.box.z)
        }
      }
    }
  }

  private feed(dt: number) {
    const grip = this.grip?.piece ? null : this.grip
    this.pop *= Math.exp(-dt * 8)
    // The finger often stops before the trailing fold can clear the slot.
    if (!grip || grip.still > 0.55) this.pullPace *= Math.exp(-dt * 5)
    if (grip) this.load.subVectors(grip.target, grip.point.position).multiplyScalar(7.4).clampLength(0, 10)
    else this.load.set(0, 0, 0)
    this.advanceBox(dt, grip)
    const upward = Math.max(0, this.load.y)
    const sideways = Math.hypot(this.load.x, this.load.z)
    const lipNormal = Math.sin(this.box.yaw) * this.load.x + Math.cos(this.box.yaw) * this.load.z
    const lipTarget = clamp(lipNormal * 0.009, -0.036, 0.036)
    this.lipVelocity += ((lipTarget - this.lipDeflection) * 580 - this.lipVelocity * 39) * dt
    this.lipDeflection += this.lipVelocity * dt
    const lipFriction = Math.abs(lipNormal) * 0.085 + Math.abs(this.lipDeflection) * 3
    const coupling = clamp(1 - (TOTAL - this.exposed) / COUPLING_DISTANCE, 0, 1)
    const effort = upward + sideways * 0.48
    // The overlapping fold loads the slit, then loses contact as the paper tail clears it.
    const foldDrag = coupling * (0.58 - 0.41 * coupling ** 8)
    const movingFriction = 0.43 + sideways * 0.13 + lipFriction + foldDrag
    const breakaway = movingFriction + 0.28
    if (this.boxMotion.grabbed || (!grip && this.speed < 0.08)) this.sliding = false
    else if (!this.sliding && effort > breakaway) this.sliding = true
    else if (this.speed < 0.08 && effort <= movingFriction) this.sliding = false
    this.tension += (effort - this.tension) * (1 - Math.exp(-dt * 46))
    this.speed = this.sliding ? clamp(this.speed + ((effort - movingFriction) * 11 - this.speed * 7.1) * dt, 0, 6.5) : 0
    const travel = Math.min(TOTAL - this.exposed, this.speed * dt)
    this.exposed += travel
    this.produced += travel
    this.feedDistance += travel
    if (this.feedDistance >= 0.041) {
      this.feedDistance %= 0.041
      this.events.slide?.(this.speed, movingFriction, this.box.x, this.box.z)
    }

    const wanted = Math.min(SHEET_ROWS, Math.floor(this.exposed / PITCH) + 2)
    while (this.rows.length < wanted) {
      const points = Array.from({ length: COLUMNS }, (_, column) => {
        const sample = node()
        this.silhouette(0, column, this.exposed, false, sample.position)
        sample.previous.copy(sample.position)
        return sample
      })
      this.rows.unshift({ id: SHEET_ROWS - this.rows.length - 1, points })
    }

    // The last fold drags an overlapping edge through the slot before separation.
    const fedOverlap = clamp(1 - (TOTAL - this.exposed) / COUPLING_DISTANCE, 0, 1)
    if (fedOverlap > 0.035) this.setGuidedPaper(this.upcoming, EXPOSED * fedOverlap, true)
  }

  step(dt: number) {
    this.time += dt
    if (this.grip) this.grip.still += dt
    if (this.assistTime > 0 && this.grip) {
      this.grip.target.y += dt * (this.assistFast ? 9.8 : 2.15)
      this.grip.target.x += dt * this.assistSide * (this.assistFast ? 2.55 : 0.36)
      this.grip.target.z += dt * (this.assistFast ? 0.53 : 0.27)
      this.assistTime -= dt
      if (this.assistTime <= 0) this.release()
    }
    this.feed(dt)
    if (this.pileDirty) this.rebuildPile()
    this.rows[0].points.forEach((sample, column) => {
      sample.previous.copy(sample.position)
      this.silhouette(0, column, this.exposed, false, sample.position)
    })
    this.integrate(this.rows, true, dt)
    const movingPack = this.boxMotion.grabbed || this.boxMotion.tossed
    for (let i = this.offcuts.length - 1; i >= 0; i--) {
      const offcut = this.offcuts[i]
      if (this.grip?.piece !== offcut) offcut.age += dt
      if (offcut.awake <= 0 && this.carton.reaches(offcut.bounds)) {
        const touched = this.enforce(offcut.rows, false, true, false)
        if (touched || this.carton.projectSurface(offcut.rows, false)) this.wake(offcut, movingPack ? 0.82 : 0.32)
      }
    }
    if (this.pileDirty) this.rebuildPile()
    this.enforce(this.rows, true, true)
    const grip = this.grip
    const held = grip?.piece
    if (held && grip) {
      const delta = this.difference.subVectors(grip.target, grip.point.position).clampLength(0, 0.25)
      this.heldPosition.copy(grip.point.position).add(delta)
      if (!held.wad && grip.canCrumple && grip.still >= 0.46) {
        held.wad = new CrumpledPaper(held.rows, grip.point)
        this.events.crumple?.(grip.point.position.x, grip.point.position.z)
      }
    }
    const passes = grip && !held ? 6 : 3
    for (let i = 0; i < passes; i++) {
      this.relax(this.rows, true)
      if (grip && !grip.piece) this.applyGrip(grip)
      this.enforce(this.rows, true, false)
    }
    let fullBudget = this.economy ? 1 : 3
    for (let i = this.offcuts.length - 1; i >= 0; i--) {
      const piece = this.offcuts[i]
      if (piece.awake <= 0) continue
      // Under frame pressure stagger only old folds already on the table.
      // Never skip the hand, a falling sheet, or collisions with a thrown box.
      if (this.economy && !movingPack && piece !== held && piece.age > 0.64 && piece.awake > dt
        && piece.bounds.min.y < PILE_LIMIT && (this.contactTick + i) % 3 !== 0) {
        piece.awake -= dt
        continue
      }
      const nearby = held === piece || this.carton.near(piece.bounds, 0.32)
      if (piece.landed && piece.bounds.min.y > PILE_LIMIT + 0.04) piece.landed = false
      this.integrate(piece.rows, false, dt, piece)
      this.enforce(piece.rows, false, nearby, true, nearby)
      if (piece.wad) {
        if (piece === held && grip) grip.point.position.copy(this.heldPosition)
        piece.wad.squeeze(dt, this.carton, piece === held ? grip?.point : undefined)
        this.enforce(piece.rows, false, false, true, nearby)
      } else {
        const iterations = piece === held ? 6 : fullBudget-- > 0 ? (this.economy ? 2 : 3) : 1
        for (let pass = 0; pass < iterations; pass++) {
          this.relax(piece.rows, false, piece.bends)
          if (piece === held && grip) grip.point.position.copy(this.heldPosition)
          this.enforce(piece.rows, false, false, true, nearby)
        }
      }
      if (nearby) this.finishSurface(piece.rows, false, true)
      if (piece !== held) piece.awake = Math.max(0, piece.awake - dt)
      if (piece.awake === 0) {
        this.pileDirty = true
        for (const { points } of piece.rows) {
          for (const point of points) point.previous.copy(point.position)
        }
      }
      piece.version++
      paperBounds(piece.rows, piece.bounds)
    }
    if (this.contactTick++ % 2 === 0 && held && grip) {
      const contact = this.paperContacts.touch(this.rows, held.rows)
      const { position, previous } = grip.point
      if (contact > 0.16 && position.distanceToSquared(previous) > (0.55 * dt) ** 2) {
        this.events.brush?.(contact, position.x, position.z)
      }
    }
    this.finishSurface(this.rows, true, !held)
    if (this.upcoming.length) this.finishSurface(this.upcoming, true)

    if (this.exposed >= TOTAL - 1e-6) {
      const strength = clamp(Math.max(this.speed * 0.83 + this.tension * 0.23, this.pullPace * 0.92), 0, 6)
      const mouth = this.rows[0].points[Math.floor(COLUMNS / 2)].position
      // Only the folds still against the slit inherit the released tension.
      const impulse = this.difference.set(this.load.x, Math.max(this.load.y, this.speed * 0.35), this.load.z)
      impulse.setLength(dt * Math.min(3.8, this.speed * 0.48 + this.tension * 0.28))
      for (let r = 0; r < 4; r++) {
        for (const sample of this.rows[r].points) sample.previous.addScaledVector(impulse, -((1 - r / 4) ** 2))
      }
      const piece = this.looseSheet(this.rows)
      this.boxMotion.dispense()
      this.rows = this.upcoming
      this.upcoming = []
      this.exposed = EXPOSED
      this.tension = 0
      this.feedDistance = 0
      this.serial++
      this.pop = this.gentle ? 0 : 0.54 + strength * 0.15
      this.torn = false
      this.pullPace = 0
      this.speed = 0
      this.sliding = false
      if (!this.grip?.piece) {
        if (this.grip && this.assistTime <= 0 && this.releaseTime <= 0) this.grip.piece = piece
        else this.release()
      }
      this.events.draw(strength, mouth.x, mouth.z)
    }
    this.archiveSettled()
    if (this.releaseTime > 0) {
      this.releaseTime -= dt
      if (this.releaseTime <= 0) this.release()
    }
  }

  private wake(piece: Offcut, duration = 0.82) {
    if (piece.awake <= 0) this.pileDirty = true
    piece.awake = Math.max(piece.awake, duration)
  }

  private enforce(rows: PaperRow[], anchored: boolean, swept: boolean, pile = !anchored, nearBox = true): boolean {
    let touched = false
    for (let r = anchored ? 1 : 0; r < rows.length; r++) {
      for (const point of rows[r].points) {
        projectTable(point)
        if (pile) {
          const support = this.support(point)
          if (point.position.y < support) {
            point.position.y = support
            point.previous.y = Math.max(point.previous.y, support)
          }
        }
        if (nearBox && this.carton.projectPoint(point, swept, anchored)) {
          touched = true
          projectTable(point)
        }
      }
    }
    return touched
  }

  private finishSurface(rows: PaperRow[], anchored: boolean, enforced = false) {
    if (!enforced) this.enforce(rows, anchored, false)
    // An edge can enter a corner even when all its vertices are outside the carton.
    for (let pass = 0; pass < 5; pass++) {
      if (!this.carton.projectSurface(rows, anchored)) break
    }
  }

  private applyGrip(grip: Grip) {
    grip.point.position.add(this.difference.subVectors(grip.target, grip.point.position).clampLength(0, 0.29).multiplyScalar(0.19))
  }
}
