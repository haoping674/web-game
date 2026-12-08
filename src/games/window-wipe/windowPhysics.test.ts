import { describe, expect, it } from 'vitest'
import { bladeLiquid, glassRunoff, turnBlade, cleaningFilm } from './windowPhysics'

describe('window blade and water film', () => {
  it('keeps the same blade orientation when the player reverses a stroke', () => {
    expect(turnBlade(0, 0, 20, 20)).toBeCloseTo(0)
    expect(turnBlade(0, 0, -20, 20)).toBeCloseTo(0)
  })

  it('picks up less water on repeated passes and restores it after spraying', () => {
    const glass = cleaningFilm(720, 400)
    const blade = { x: 300, y: 180, angle: 0, half: 60 }
    const first = glass.takeLiquid(blade)
    const second = glass.takeLiquid(blade)
    expect(first).toBeGreaterThan(0.8)
    expect(second).toBeLessThan(first * 0.3)
    glass.wet()
    expect(glass.takeLiquid(blade)).toBeCloseTo(first)
  })

  it('keeps the cleared area at its proportional position on resize', () => {
    const original = cleaningFilm(720, 400)
    original.takeLiquid({ x: 360, y: 200, angle: 0, half: 60 })
    const taller = cleaningFilm(720, 800)
    taller.copyFrom(original)
    expect(taller.sample(0.5, 0.5)).toBeLessThan(0.2)
    expect(taller.sample(0.5, 0.55)).toBe(1)
  })

  it('sends cleaning solution to both ends, conserving the amount it collects', () => {
    const liquid = bladeLiquid()
    liquid.collect(0.1, 4)
    liquid.collect(0.9, 4)
    const ends = [0, 0]
    for (let step = 0; step < 60; step++) {
      liquid.advance(1 / 60, 0, 1, (side, amount) => { ends[side < 0 ? 0 : 1] += amount })
    }
    expect(ends[0]).toBeGreaterThan(2)
    expect(ends[0]).toBeCloseTo(ends[1])
    expect(ends[0] + ends[1] + liquid.volume()).toBeCloseTo(8)
  })

  it('biases an angled blade toward its lower tip and keeps runoff on the glass', () => {
    const liquid = bladeLiquid()
    const glass = glassRunoff(60, 60)
    liquid.collect(0.5, 6)
    for (let step = 0; step < 180; step++) {
      liquid.advance(1 / 60, 1, 0, (side, amount) => {
        expect(side).toBe(1)
        glass.put({ x: 27, y: 9 }, amount)
      })
      glass.advance(1 / 60)
    }
    let drained = 0
    glass.each((x, y, amount) => {
      expect(x).toBe(27)
      expect(y).toBeGreaterThanOrEqual(9)
      if (y > 9) drained += amount
    })
    expect(drained + glass.lip[4]).toBeGreaterThan(1)
  })
})
