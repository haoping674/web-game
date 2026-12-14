import { describe, expect, it } from 'vitest'
import { strokeMix } from './windowAudio'
import { bladeLiquid, bladeTips, glassRunoff, slideBlade, stoppedStroke, turnBlade, cleaningFilm } from './windowPhysics'

describe('window blade and water film', () => {
  it('keeps the same blade orientation when the player reverses a stroke', () => {
    expect(turnBlade(0, 0, 20, 20)).toBeCloseTo(0)
    expect(turnBlade(0, 0, -20, 20)).toBeCloseTo(0)
  })

  it('lets the same small movement slide on wet glass and stick on dry glass', () => {
    const start = { x: 0, y: 0, sliding: false }
    const driver = { x: 2, y: 0 }
    const wet = slideBlade(start, driver, driver, 120, 1)
    const dry = slideBlade(start, driver, driver, 120, 0)
    expect(wet.x).toBeGreaterThan(1)
    expect(dry.x).toBe(0)
    expect(dry.work).toBe(0)
  })

  it('releases stored strain once and unloads it before reversing the lip', () => {
    const start = { x: 0, y: 0, sliding: false }
    const first = slideBlade(start, { x: 8, y: 0 }, { x: 1, y: 0 }, 140, 0)
    const forward = slideBlade(first, { x: 9, y: 0 }, { x: 1, y: 0 }, 140, 0)
    const back = slideBlade(forward, { x: 8, y: 0 }, { x: -1, y: 0 }, 140, 0)
    const reversed = slideBlade(back, { x: -1, y: 0 }, { x: -1, y: 0 }, 140, 0)
    expect(first.release).toBeGreaterThan(0)
    expect(forward.release).toBe(0)
    expect(back.x).toBe(forward.x)
    expect(back.work).toBe(0)
    expect(reversed.x).toBeLessThan(back.x)
    expect(reversed.release).toBeGreaterThan(0)
  })

  it('reads the remaining film without removing it and includes rewetting from runoff', () => {
    const glass = cleaningFilm(200, 200)
    const blade = { x: 100, y: 100, angle: 0, half: 40 }
    expect(glass.probe(blade, () => 0).wetness).toBe(1)
    glass.takeLiquid(blade)
    const damp = glass.probe(blade, () => 0).wetness
    expect(damp).toBeLessThan(0.2)
    expect(glass.probe(blade, () => 0).wetness).toBe(damp)
    expect(glass.probe(blade, () => 5).wetness).toBe(1)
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
    expect(taller.clarity).toBeCloseTo(original.clarity, 5)
    taller.wet()
    expect(taller.clarity).toBe(0)
  })

  it('uses the water actually removed for the wet voice and friction for the dry voice', () => {
    const wet = strokeMix({ speed: 330, wetness: 1, friction: 0.14, slip: 0, water: 0.9 })
    const dry = strokeMix({ speed: 330, wetness: 0.04, friction: 0.7, slip: 0, water: 0.03 })
    expect(wet.bubbles).toBeGreaterThan(dry.bubbles * 10)
    expect(dry.grip).toBeGreaterThan(wet.grip * 5)
    expect(dry.resonance).toBeGreaterThan(wet.resonance)
    expect(strokeMix({ ...stoppedStroke, water: 1, wetness: 1 }).swish).toBe(0)
    expect(strokeMix({ ...stoppedStroke, water: 1, speed: 80 }).bubbles).toBeLessThan(wet.bubbles)
  })

  it('holds water at each end until a drop detaches and clears both tips on reset', () => {
    const tips = bladeTips()
    const point = { x: 90, y: 85 }
    let fallen = 0
    const drop = (at: typeof point, amount: number) => {
      expect(at).toEqual(point)
      fallen += amount
    }
    tips.feed(-1, 1, point, drop)
    tips.feed(1, 1, point, drop)
    expect(fallen).toBe(0)
    tips.feed(-1, 2, point, drop)
    expect(fallen).toBe(3)
    expect(tips.pools).toEqual([0, 1])
    tips.clear()
    expect(tips.pools).toEqual([0, 0])
  })

  it('coalesces the lifted ridge without losing mass or shifting its centre', () => {
    const liquid = bladeLiquid()
    for (let i = 0; i < 15; i++) liquid.collect(i / 14, 1)
    const deposits: number[] = []
    let volume = 0
    let moment = 0
    liquid.release((side, amount) => {
      deposits.push(side)
      volume += amount
      moment += side * amount
    })
    expect(deposits.length).toBeLessThan(15)
    expect(volume).toBeCloseTo(15)
    expect(moment).toBeCloseTo(0)
    expect(liquid.volume()).toBe(0)
  })

  it('moves between grid rows continuously and lets the lip pick up a moving drop once', () => {
    const glass = glassRunoff(96, 60)
    glass.put({ x: 14.3, y: 10 }, 3)
    glass.advance(0.01)
    const points: { x: number; y: number }[] = []
    glass.each((x, y) => points.push({ x, y }))
    expect(points).toHaveLength(1)
    expect(points[0].x).toBeCloseTo(14.3)
    expect(points[0].y).toBeGreaterThan(10)
    expect(points[0].y).toBeLessThan(12)
    expect(glass.sample({ x: 110, y: 4 })).toBe(0)
    expect(glass.take(points[0])).toBeCloseTo(3)
    expect(glass.take(points[0])).toBe(0)
    expect(glass.advance(0.04)).toBe(false)
  })

  it('drains merged drops exactly once, counting trails and the sill on a partial last row', () => {
    const glass = glassRunoff(77, 95)
    glass.put({ x: 12, y: 11 }, 9)
    glass.put({ x: 13, y: 43 }, 4)
    for (let i = 0; i < 100; i++) glass.advance(0.025)
    let trails = 0
    glass.each((_x, _y, amount) => { trails += amount })
    const landed = glass.drainSound()
    expect(landed).toBeGreaterThan(0)
    expect(landed + trails).toBeCloseTo(13, 4)
    expect(glass.drainSound()).toBe(0)
    glass.clear()
    expect(glass.lip.every(value => !value)).toBe(true)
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
