import { describe, expect, it } from 'vitest'
import { distance, scoreShape, type Point } from './model'

function perimeter(sides: number, rotation: number, x: number, y: number, radius: number): Point[] {
  return Array.from({ length: sides }, (_, index) => {
    const angle = rotation + index * 2 * Math.PI / sides
    return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle) }
  })
}

describe('shape fitting', () => {
  it.each([{ shape: 'triangle', sides: 3 }, { shape: 'square', sides: 4 }, { shape: 'pentagon', sides: 5 }] as const)(
    'matches a translated, rotated $shape drawn counterclockwise from the middle of a side',
    ({ shape, sides }) => {
      const corners = perimeter(sides, 0.73, 203, 318, 91).reverse()
      const [a, b] = corners
      const start = { x: 0.6 * a.x + 0.4 * b.x, y: 0.6 * a.y + 0.4 * b.y }
      const result = scoreShape([start, ...corners.slice(1), a, start], shape)
      expect(result?.score).toBeGreaterThanOrEqual(99)
      const reference = result?.reference
      expect(reference).toHaveLength(sides)
      if (!Array.isArray(reference)) throw new Error('Expected a reference polygon')
      for (const corner of corners) {
        expect(Math.min(...reference.map((point) => distance(corner, point)))).toBeLessThan(1)
      }
    },
  )

  it('fits a circle to the stroke center and size', () => {
    const points = perimeter(96, 0.14, 239, 172, 78)
    const result = scoreShape([...points, points[0]], 'circle')
    expect(result?.score).toBeGreaterThanOrEqual(99.95)
    const circle = result?.reference
    if (!circle || Array.isArray(circle)) throw new Error('Expected a reference circle')
    expect(distance(circle, { x: 239, y: 172 })).toBeLessThan(0.5)
    expect(Math.abs(circle.radius - 78)).toBeLessThan(0.5)
  })

  it('deducts for drawing an open or retraced circle and rejects straight strokes', () => {
    const points = perimeter(80, 0, 180, 180, 90)
    expect(scoreShape(points.slice(0, 65), 'circle')?.score).toBeLessThan(90)
    expect(scoreShape([...points, ...points, points[0]], 'circle')?.score).toBeLessThan(95)
    expect(scoreShape([{ x: 0, y: 0 }, { x: 120, y: 120 }, { x: 200, y: 200 }], 'circle')).toBeNull()
  })

  it('deducts for drawing the wrong shape', () => {
    const points = perimeter(96, 0, 200, 200, 70)
    const result = scoreShape([...points, points[0]], 'square')
    if (!result) throw new Error('Expected a score')
    expect(result.score).toBeLessThan(80)
    expect(Number.isInteger(result.score)).toBe(false)
    expect(Number(result.score.toFixed(2))).toBe(result.score)
  })
})
