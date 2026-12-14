import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { COLUMNS, FLOOR, SHEET_ROWS, TOP, type PaperRow } from './tissueDimensions'
import { PaperPhysics } from './paperPhysics'
import { stripIndices } from './paperTopology'

function setup() {
  const draws: number[] = []
  let tears = 0
  const model = new PaperPhysics({ draw: force => draws.push(force), tear: () => tears++ })
  model.boxMotion.soft = true
  function run(frames: number) {
    for (let i = 0; i < frames; i++) model.step(1 / 120)
  }
  function drag(column: number, x: number, y: number, frames: number) {
    const row = model.rows.length - 2
    const start = model.rows[row].points[column].position.clone()
    expect(model.grab(row, column, start)).toBe(true)
    for (let t = 1; t <= frames; t++) {
      model.move(start.clone().addScaledVector(new Vector3(x, y, 0), t / frames), t * 1000 / 120)
      run(1)
    }
  }
  return { model, draws, tears: () => tears, run, drag }
}

function triangles(rows: PaperRow[]) {
  let count = 0
  for (let row = 1; row < rows.length; row++) {
    const indices = stripIndices(rows[row - 1], rows[row])
    for (const index of indices) {
      expect(rows[row - 1 + Math.floor(index / COLUMNS)].points[index % COLUMNS]).toBeDefined()
    }
    count += indices.length / 3
  }
  return count
}

describe('paper gestures', () => {
  it.each([0, 7, 14])('carries a quick vertical swipe from column %i through release exactly once', column => {
    const { model, drag, run, draws, tears } = setup()
    drag(column, 0.15, 1.34, 11)
    model.release(true)
    run(160)
    expect(draws).toHaveLength(1)
    expect(tears()).toBe(0)
    expect(model.offcuts[0].rows).toHaveLength(SHEET_ROWS)
    expect(model.grip).toBeNull()
    expect(model.produced).toBeCloseTo(1.496)
  })

  it('keeps a short flick partial and a slow angled pull intact', () => {
    const { model, drag, run, draws, tears } = setup()
    drag(0, -0.18, 0.38, 8)
    model.release(true)
    run(95)
    expect(draws).toHaveLength(0)
    drag(0, -0.94, 0.63, 105)
    expect(tears()).toBe(0)
    expect(model.offcuts).toHaveLength(0)
  })

  it.each([-1, 1])('splits only an outward corner pull on side %i and keeps the remainder drawable', side => {
    const { model, drag, run, draws, tears } = setup()
    drag(side < 0 ? 1 : 13, 0.9 * side, 0.71, 13)
    expect(tears()).toBe(1)
    expect(draws).toHaveLength(0)
    const piece = model.offcuts[0]
    expect(model.grip?.piece).toBe(piece)
    expect(piece.rows.some(row => row.points.includes(model.grip!.point))).toBe(true)
    expect(triangles(piece.rows)).toBe(16)
    expect(triangles(model.rows) + triangles(piece.rows)).toBe((model.rows.length - 1) * (COLUMNS - 1) * 2)
    const total = model.produced
    model.release()
    run(90)
    expect(model.produced).toBeCloseTo(total)
    model.pull(true)
    run(110)
    expect(draws).toHaveLength(1)
    expect(model.produced).toBeCloseTo(1.496)
    expect(model.rows.at(-1)?.points).toHaveLength(COLUMNS)
    expect(model.offcuts).toHaveLength(2)
    for (const row of piece.rows) for (const p of row.points) {
      expect(p.position.toArray().every(Number.isFinite)).toBe(true)
      expect(p.position.y).toBeGreaterThanOrEqual(FLOOR)
    }
  })

  it('leaves the centre intact even when pulled sharply sideways', () => {
    const { drag, tears } = setup()
    drag(7, 1.25, 0.81, 11)
    expect(tears()).toBe(0)
  })

  it('crumples a long-pressed loose sheet once, then lets the player pick it up without another draw', () => {
    const { model, run, draws } = setup()
    let squeezes = 0
    model.events.crumple = () => { squeezes++ }
    model.pull(true)
    run(320)
    const paper = model.offcuts[0]
    const point = paper.rows[9].points[7]
    expect(model.grab(9, 7, point.position, paper)).toBe(true)
    run(40)
    expect(squeezes).toBe(0)
    run(100)
    expect(squeezes).toBe(1)
    model.release()
    run(200)
    expect(paper.bounds.getSize(new Vector3()).length()).toBeLessThan(1.15)
    expect(paper.bounds.min.y).toBeGreaterThanOrEqual(FLOOR)
    expect(model.grab(9, 7, point.position, paper)).toBe(true)
    const target = point.position.clone().add(new Vector3(0, 0.96, 0))
    model.move(target)
    run(100)
    expect(point.position.distanceTo(target)).toBeLessThan(0.08)
    expect(squeezes).toBe(1)
    expect(draws).toHaveLength(1)
  })
})

describe('soft pack supply', () => {
  it('brings a resting pack and its sheet back into reach after rotating to portrait', () => {
    const { model, run, draws } = setup()
    const hit = new Vector3(0, -0.4, 0.42)
    model.boxMotion.setBounds({ x: 3.5, lift: 1.6 })
    model.boxMotion.grab(hit, 0)
    model.boxMotion.move(hit.clone().setX(2.5), 100)
    run(90)
    model.boxMotion.release(false, 1000)
    run(60)
    expect(model.box.x).toBeGreaterThan(2)
    expect(model.boxMotion.moving).toBe(false)
    model.boxMotion.setBounds({ x: 0.43, lift: 1.6 })
    expect(model.boxMotion.moving).toBe(true)
    run(1)
    expect(model.box.x).toBeCloseTo(0.43)
    expect(model.rows.at(-1)!.points[7].position.x).toBeCloseTo(model.box.x, 1)
    expect(draws).toHaveLength(0)
  })

  it('lowers the opening with each whole sheet, then refills smoothly without creating a draw', () => {
    const { model, run, draws } = setup()
    model.pull(true)
    run(120)
    expect(model.box.sag).toBeGreaterThan(0.018)
    expect(model.rows[0].points[7].position.y).toBeCloseTo(TOP + 0.01 - model.box.sag, 3)
    const first = model.box.sag
    for (let i = 0; i < 10; i++) model.boxMotion.dispense()
    run(90)
    expect(model.box.sag).toBeCloseTo(first * 11, 3)
    model.boxMotion.dispense()
    run(39)
    const low = model.box.sag
    expect(low).toBeGreaterThan(first * 11)
    run(25)
    expect(model.box.sag).toBeGreaterThan(0)
    expect(model.box.sag).toBeLessThan(low)
    run(160)
    expect(model.box.sag).toBe(0)
    expect(draws).toHaveLength(1)
    model.boxMotion.dispense()
    run(40)
    model.replaceBox()
    expect(model.box.sag).toBe(0)
    expect(model.produced).toBeCloseTo(1.496)
  })

  it('keeps hard cartons at full height', () => {
    const { model, run } = setup()
    model.boxMotion.soft = false
    model.pull(true)
    run(140)
    expect(model.box.sag).toBe(0)
  })
})
