import { COLUMNS, SHEET_ROWS, type PaperPoint, type PaperRow } from './tissueDimensions'

export type Side = -1 | 1

// Triangle indices for two adjacent rows. A clipped row can differ from its
// neighbour by one column. The last triangle closes the diagonal tear.
export function stripIndices(a: PaperRow, b: PaperRow) {
  const start = (a.start ?? 0) - (b.start ?? 0)
  const upper = Math.max(0, -start)
  const lower = Math.max(0, start)
  const n = Math.min(a.points.length - upper, b.points.length - lower) - 1
  const indices: number[] = []
  if (upper) indices.push(upper - 1, COLUMNS + lower, upper)
  if (lower) indices.push(upper, COLUMNS + lower - 1, COLUMNS + lower)
  for (let c = 0; c < n; c++) {
    const i = upper + c
    const j = COLUMNS + lower + c
    indices.push(i, j, i + 1, i + 1, j, j + 1)
  }
  const i = upper + n
  const j = lower + n
  if (i + 1 < a.points.length) indices.push(i, COLUMNS + j, i + 1)
  if (j + 1 < b.points.length) indices.push(i, COLUMNS + j, COLUMNS + j + 1)
  return indices
}

const cache = new WeakMap<PaperRow, number[]>()

export function clippedStrip(a: PaperRow, b: PaperRow) {
  let indices = cache.get(a)
  if (!indices) {
    indices = stripIndices(a, b)
    cache.set(a, indices)
  }
  return indices
}

export function splitCorner(rows: PaperRow[], side: Side, held: PaperPoint): PaperRow[] {
  const tip = SHEET_ROWS - 1
  const edge = tip - 4
  const fragment: PaperRow[] = []
  for (const row of rows) {
    if (row.id < edge) continue
    const width = row.id - edge
    const seam = side === -1 ? width : COLUMNS - 1 - width
    const points = row.points
    const a = side === -1 ? 0 : seam
    const b = side === -1 ? seam : COLUMNS - 1
    const torn = points.slice(a, b + 1)
    const rest = side === -1 ? points.slice(seam) : points.slice(0, seam + 1)
    const point = points[seam]
    // Duplicate only the cut line, so the two sides can move independently.
    const copy = { position: point.position.clone(), previous: point.previous.clone() }
    if (point === held) rest[side === -1 ? 0 : rest.length - 1] = copy
    else torn[seam - a] = copy
    row.points = rest
    row.start = side === -1 ? seam : 0
    fragment.push({ id: row.id, start: a, points: torn })
  }
  return fragment
}
