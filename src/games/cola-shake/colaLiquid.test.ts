import { describe, expect, it } from 'vitest'
import { balanceSurface, bottleBubbleBudget, COLA_BUBBLES, growBubble, INITIAL_FILL, insideRadius, layerFoam, liquidVolume, MOUTH, surfaceY, wallHeight } from './colaLiquid'

describe('cola free surface', () => {
  it('keeps approximately the same liquid volume while tilting into the shoulder', () => {
    const still = balanceSurface(INITIAL_FILL, 0, 0, 0)
    const tilted = balanceSurface(INITIAL_FILL, 1.32, -.63, .004)
    expect(liquidVolume(tilted) / liquidVolume(still)).toBeCloseTo(1, 2)
    expect(surfaceY(tilted, .02, 0) - surfaceY(tilted, -.02, 0)).toBeGreaterThan(.04)
  })

  it('places the upper edge at the intersection of the surface and the bottle wall', () => {
    const surface = balanceSurface(INITIAL_FILL, -1.25, .77, -.002)
    for (let step = 0; step < 24; step++) {
      const angle = step * Math.PI / 12
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const height = wallHeight(surface, cos, sin)
      expect(height).toBeCloseTo(surfaceY(surface, insideRadius(height) * cos, insideRadius(height) * sin), 4)
    }
  })

  it('fits a thin foam layer above the tilted drink and reports overflow past the neck', () => {
    const liquid = balanceSurface(INITIAL_FILL, .65, -.3, .002)
    const thin = layerFoam(liquid, .002)
    const full = layerFoam(liquid, .060)
    expect(thin.overflow).toBe(0)
    expect(surfaceY(thin.head, .016, 0)).toBeGreaterThan(surfaceY(liquid, .016, 0))
    expect(surfaceY(thin.head, .016, 0) - surfaceY(liquid, .016, 0)).toBeLessThan(.006)
    expect(full.overflow).toBeGreaterThan(.02)
    expect(surfaceY(full.head, 0, 0)).toBeLessThan(MOUTH)
    expect(surfaceY(full.head, 0, 0)).toBeGreaterThan(MOUTH - .0005)
  })

  it('grows a bubble faster in churning liquid without exceeding the bubble size budget', () => {
    const quiet = growBubble(.0006, .25, 0, 0)
    const shaken = growBubble(.0006, .25, .9, 0)
    expect(shaken).toBeGreaterThan(quiet * 1.6)
    expect(growBubble(.002, .25, 1, 5)).toBe(.0022)
  })

  it('gradually enables a dense population while preserving the reduced-effects budget', () => {
    const first = bottleBubbleBudget(.2, COLA_BUBBLES.full)
    const middle = bottleBubbleBudget(3, COLA_BUBBLES.full)
    const full = bottleBubbleBudget(6, COLA_BUBBLES.full)
    expect(first.mixed).toBe(0)
    expect(middle.limit).toBeGreaterThan(first.limit * 2)
    expect(middle.limit).toBeLessThan(full.limit)
    expect(full.limit).toBe(COLA_BUBBLES.full)
    expect(bottleBubbleBudget(6, COLA_BUBBLES.reduced).limit).toBe(COLA_BUBBLES.reduced)
    expect(bottleBubbleBudget(6, 0).limit).toBe(0)
  })
})
