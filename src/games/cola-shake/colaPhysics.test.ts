import { describe, expect, it } from 'vitest'
import { ColaRound, MAX_DISTANCE_CM, SEAL_BREAK } from './colaPhysics'

const dt = 1 / 120

function advance(round: ColaRound, time: number): void {
  for (let i = 0; i < Math.round(time / dt); i++) round.step(dt)
}

function taps(count: number): ColaRound {
  const round = new ColaRound()
  for (let i = 0; i < count; i++) {
    round.tapShake()
    advance(round, .25)
  }
  return round
}

describe('casual cola and liquid inertia', () => {
  it('counts actual shaking time, retains it at rest and sends a longer shake farther', () => {
    const short = taps(3)
    const long = taps(34)
    expect(short.shakeTime).toBeGreaterThan(.45)
    const time = short.shakeTime
    advance(short, 4)
    expect(short.shakeTime).toBe(time)
    expect(long.shakeTime).toBeGreaterThan(short.shakeTime)
    for (const round of [short, long]) {
      round.beginOpening()
      advance(round, 4)
      expect(round.phase).toBe('result')
    }
    expect(long.distance).toBeGreaterThan(short.distance)
  })

  it('gives the liquid momentum before it reaches the opposite wall and settles afterward', () => {
    const round = new ColaRound()
    round.tapShake()
    expect(round.wallImpact).toBeNull()
    advance(round, .025)
    expect(round.pose.sloshX).toBeLessThan(0)
    expect(round.wallImpact).toBeNull()
    let hit = null
    for (let i = 0; i < 42 && !hit; i++) {
      round.step(dt)
      hit = round.wallImpact
    }
    expect(hit).toMatchObject({ side: -1 })
    round.step(dt)
    expect(round.ripple).toBeGreaterThan(0)
    advance(round, 3.5)
    expect(Math.abs(round.pose.sloshX)).toBeLessThan(.01)
    expect(Math.abs(round.ripple)).toBeLessThan(.0001)
  })

  it('accepts finite device acceleration and stops counting after sensor input expires', () => {
    const round = new ColaRound()
    round.sensorMotion(0, 0, 12)
    advance(round, .07)
    expect(round.shakeTime).toBeGreaterThan(0)
    expect(Math.abs(round.pose.sloshY)).toBeGreaterThan(0)
    advance(round, .4)
    const time = round.shakeTime
    advance(round, 1)
    expect(round.shakeTime).toBe(time)
  })

  it('keeps desktop drag and release momentum while counting time only during the shake', () => {
    const round = new ColaRound()
    round.grab()
    round.moveGrip(.40, .095)
    advance(round, .075)
    expect(round.pose.x).toBeGreaterThan(.1)
    expect(round.pose.y).toBeGreaterThan(.02)
    expect(round.shakeTime).toBeGreaterThan(0)
    const releasedX = round.pose.x
    const time = round.shakeTime
    round.release()
    advance(round, .025)
    expect(round.pose.x).toBeGreaterThan(releasedX)
    advance(round, 1.1)
    expect(Math.abs(round.pose.x)).toBeLessThan(.002)
    expect(round.shakeTime).toBe(time)
  })

  it('opens with one tap, then displays actual landing distances', () => {
    const round = taps(36)
    round.beginOpening()
    advance(round, .3)
    expect(round.phase).toBe('opening')
    expect(round.opening).toBeGreaterThan(SEAL_BREAK)
    expect(round.distance).toBe(0)
    advance(round, .3)
    const distances: number[] = []
    for (let frame = 0; frame < 600 && round.phase !== 'result'; frame++) {
      round.step(dt)
      if (round.distance > 0 && round.distance !== distances.at(-1)) distances.push(round.distance)
    }
    expect(round.phase).toBe('result')
    expect(distances.length).toBeGreaterThan(4)
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
    expect(round.distance).toBeLessThan(MAX_DISTANCE_CM)
  })

  it('builds foam as the sealed bottle is shaken, vents only when the seal breaks, then drains', () => {
    const round = taps(30)
    const sealed = round.foamDepth
    expect(sealed).toBeGreaterThan(.031)
    expect(sealed).toBeLessThanOrEqual(.039)
    round.beginOpening()
    advance(round, .15)
    expect(round.gasRelease).toBe(0)
    expect(round.foamDepth).toBeLessThanOrEqual(sealed)
    advance(round, .34)
    const open = round.foamDepth
    expect(round.gasRelease).toBeGreaterThan(0)
    expect(open).toBeGreaterThan(sealed)
    advance(round, 4)
    expect(round.foamDepth).toBeLessThan(open * .08)
  })

  it('aerates and visibly foams from the first few shakes, then settles while sealed', () => {
    const round = taps(4)
    expect(round.aeration).toBeGreaterThan(.35)
    expect(round.foamDepth).toBeGreaterThan(.004)
    const depth = round.foamDepth
    advance(round, 3)
    expect(round.aeration).toBeLessThan(.025)
    expect(round.foamDepth).toBeLessThan(depth * .45)
    expect(round.gasRelease).toBe(0)
  })
})
