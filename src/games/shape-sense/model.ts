export type Point = { x: number; y: number }
type Circle = Point & { radius: number }
export const SHAPES = [
  { id: 'circle', label: '圓形', symbol: '○' },
  { id: 'triangle', label: '正三角形', symbol: '△' },
  { id: 'square', label: '正方形', symbol: '□' },
  { id: 'pentagon', label: '正五邊形', symbol: '⬠' },
] as const

export type ShapeId = (typeof SHAPES)[number]['id']
export type ShapeResult = { score: number; reference: Circle | Point[] }
const POLYGON_SIDES = { triangle: 3, square: 4, pentagon: 5 } as const

const SAMPLE_COUNT = 128
const FULL_TURN = 2 * Math.PI

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function sampleStroke(points: readonly Point[], lengths: readonly number[], total: number): Point[] {
  let end = 1
  return Array.from({ length: SAMPLE_COUNT }, (_, index) => {
    const arc = total * (index / SAMPLE_COUNT)
    while (lengths[end] <= arc) end += 1
    const start = end - 1
    const fraction = (arc - lengths[start]) / (lengths[end] - lengths[start])
    return {
      x: points[start].x + (points[end].x - points[start].x) * fraction,
      y: points[start].y + (points[end].y - points[start].y) * fraction,
    }
  })
}

function fitCircle(points: readonly Point[]): Circle | null {
  const mean = meanPoint(points)

  // Solve the centered least-squares circle equation for the center offset.
  let xx = 0
  let yy = 0
  let xy = 0
  let xr = 0
  let yr = 0
  for (const point of points) {
    const x = point.x - mean.x
    const y = point.y - mean.y
    const squaredRadius = x * x + y * y
    xx += x * x
    yy += y * y
    xy += x * y
    xr += x * squaredRadius
    yr += y * squaredRadius
  }
  const determinant = xx * yy - xy * xy
  if (determinant <= 0.001 * (xx + yy) ** 2) return null
  const center = {
    x: mean.x + (yy * xr - xy * yr) / (2 * determinant),
    y: mean.y + (xx * yr - xy * xr) / (2 * determinant),
  }
  const radius = points.reduce((sum, point) => sum + distance(point, center), 0) / points.length
  return { ...center, radius }
}

export function scoreShape(points: readonly Point[], shape: ShapeId): ShapeResult | null {
  if (points.length < 3) return null
  const lengths = [0]
  for (let index = 1; index < points.length; index += 1) {
    lengths.push(lengths[index - 1] + distance(points[index - 1], points[index]))
  }
  const total = lengths[lengths.length - 1]
  if (total < 100) return null

  const samples = sampleStroke(points, lengths, total)
  const reference = fitCircle(samples)
  if (!reference || reference.radius < 18) return null

  const last = points[points.length - 1]
  let turn = 0
  let absoluteTurn = 0
  let previous = Math.atan2(samples[0].y - reference.y, samples[0].x - reference.x)
  for (const point of [...samples.slice(1), last]) {
    const angle = Math.atan2(point.y - reference.y, point.x - reference.x)
    const delta = Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous))
    turn += delta
    absoluteTurn += Math.abs(delta)
    previous = angle
  }
  // A partial curve or a line does not trace enough of the circle to earn a score.
  const laps = Math.abs(turn) / FULL_TURN
  if (laps < 0.65) return null

  const gap = distance(points[0], last)
  const retraced = Math.max(0, absoluteTurn / FULL_TURN - laps)
  const lapError = Math.min(1, 2 * (Math.abs(laps - 1) + retraced))
  if (shape !== 'circle') {
    const fit = fitPolygon(samples, POLYGON_SIDES[shape], Math.sign(turn))
    const shapeError = Math.min(1, 4 * fit.error)
    const gapError = Math.min(1, 1.5 * gap / (2 * fit.radius))
    return { score: pointsFor(shapeError, gapError, lapError), reference: fit.vertices }
  }
  const radiusError = Math.sqrt(samples.reduce((sum, point) =>
    sum + ((distance(point, reference) - reference.radius) / reference.radius) ** 2, 0) / SAMPLE_COUNT)
  const gapError = Math.min(1, 1.5 * gap / (2 * reference.radius))
  return { score: pointsFor(Math.min(1, 2.5 * radiusError), gapError, lapError), reference }
}

export function roundShapeScore(score: number): number {
  return Math.round(score * 100) / 100
}

function pointsFor(shapeError: number, gapError: number, lapError: number): number {
  return roundShapeScore(100 * (1 - 0.7 * shapeError - 0.2 * gapError - 0.1 * lapError))
}

function meanPoint(points: readonly Point[]): Point {
  const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 })
  return { x: sum.x / points.length, y: sum.y / points.length }
}

function fitPolygon(stroke: readonly Point[], sides: number, direction: number) {
  const unitVertices = Array.from({ length: sides }, (_, index) => ({
    x: Math.cos(index * FULL_TURN / sides),
    y: Math.sin(index * FULL_TURN / sides),
  }))
  const center = meanPoint(stroke)
  const centered = stroke.map(({ x, y }) => ({ x: x - center.x, y: y - center.y }))

  function fitAtPhase(phase: number) {
    const template = stroke.map((_, index) => {
      const edge = phase + direction * sides * index / stroke.length
      const whole = Math.floor(edge)
      const start = ((whole % sides) + sides) % sides
      const end = (start + 1) % sides
      const fraction = edge - whole
      return {
        x: unitVertices[start].x + (unitVertices[end].x - unitVertices[start].x) * fraction,
        y: unitVertices[start].y + (unitVertices[end].y - unitVertices[start].y) * fraction,
      }
    })
    const mean = meanPoint(template)

    // A similarity transform aligns position, size and rotation without stretching the regular polygon.
    let dot = 0
    let cross = 0
    let lengthSquared = 0
    for (let index = 0; index < template.length; index += 1) {
      const x = template[index].x - mean.x
      const y = template[index].y - mean.y
      const point = centered[index]
      dot += x * point.x + y * point.y
      cross += x * point.y - y * point.x
      lengthSquared += x * x + y * y
    }
    const a = dot / lengthSquared
    const b = cross / lengthSquared
    const radius = Math.hypot(a, b)
    function transform(point: Point): Point {
      const x = point.x - mean.x
      const y = point.y - mean.y
      return { x: center.x + a * x - b * y, y: center.y + b * x + a * y }
    }

    const residual = template.reduce((sum, point, index) =>
      sum + distance(transform(point), stroke[index]) ** 2, 0)
    return { phase, radius, error: Math.sqrt(residual / stroke.length) / Math.max(1, radius), vertices: unitVertices.map(transform) }
  }

  // Regular polygons repeat every edge. Search only the first edge, then refine the starting position.
  let best = fitAtPhase(0)
  for (let index = 1; index < 24; index += 1) {
    const trial = fitAtPhase(index / 24)
    if (trial.error < best.error) best = trial
  }
  for (let step = 1 / 48; step >= 1 / 768; step /= 2) {
    const earlier = fitAtPhase(best.phase - step)
    const later = fitAtPhase(best.phase + step)
    if (earlier.error < best.error) best = earlier
    if (later.error < best.error) best = later
  }
  return best
}
