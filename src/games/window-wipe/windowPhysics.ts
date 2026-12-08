export type Point = { x: number; y: number }
export type Blade = Point & { angle: number; half: number }

export const clamp = (value: number, lower: number, upper: number): number =>
  Math.max(lower, Math.min(upper, value))

export function turnBlade(current: number, dx: number, dy: number, distance: number): number {
  // Either end can lead. Choose the nearest equivalent orientation when reversing.
  const acrossMotion = Math.atan2(dy, dx) + Math.PI / 2
  const delta = acrossMotion - current
  const turn = Math.atan2(Math.sin(delta * 2), Math.cos(delta * 2)) / 2
  return current + turn * (1 - Math.exp(-distance / 24))
}

export function bladeEnd(blade: Blade, side: number): Point {
  return {
    x: blade.x + Math.cos(blade.angle) * blade.half * side,
    y: blade.y + Math.sin(blade.angle) * blade.half * side,
  }
}

export function cleaningFilm(width: number, height: number) {
  const cell = 4
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const film = new Float32Array(columns * rows)

  function wet(): void {
    film.fill(1)
  }

  function takeLiquid(blade: Blade, collect?: (position: number, amount: number) => void): number {
    const count = Math.ceil(blade.half * 2 / cell)
    let collected = 0
    for (let step = 0; step <= count; step++) {
      const { x, y } = bladeEnd(blade, 2 * step / count - 1)
      if (x < 0 || x >= width || y < 0 || y >= height) continue
      const index = Math.floor(y / cell) * columns + Math.floor(x / cell)
      const available = film[index]
      collected += available
      film[index] = available * 0.18
      collect?.(step / count, available * 0.82)
    }
    return collected / (count + 1)
  }

  function copyFrom(previous: ReturnType<typeof cleaningFilm>): void {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        film[y * columns + x] = previous.sample(x / columns, y / rows)
      }
    }
  }

  function sample(x: number, y: number): number {
    return film[Math.floor(y * rows) * columns + Math.floor(x * columns)]
  }

  wet()
  return { wet, takeLiquid, copyFrom, sample }
}

const CHANNELS = 15

export function bladeLiquid() {
  const level = new Float64Array(CHANNELS)

  function collect(position: number, amount: number): void {
    level[Math.min(CHANNELS - 1, Math.floor(position * CHANNELS))] += amount
  }

  function advance(dt: number, slope: number, pressure: number, spill: (side: number, amount: number) => void): void {
    const current = level.slice()
    for (let i = 0; i < CHANNELS; i++) {
      const outward = (2 * i / (CHANNELS - 1) - 1) * (2.2 + pressure * 12)
      const gravity = slope * 5.8
      const drive = outward + gravity
      const next = i + Math.sign(drive)
      const movable = Math.max(0, current[i] - 0.075)
      const out = movable * Math.min(0.7, Math.abs(drive) * dt)
      if (out <= 0) continue
      level[i] -= out
      if (next < 0 || next >= CHANNELS) spill(Math.sign(drive), out)
      else level[next] += out
    }
  }

  function release(deposit: (side: number, amount: number) => void): void {
    for (let i = 0; i < CHANNELS; i++) {
      if (level[i] > 0) deposit(2 * i / (CHANNELS - 1) - 1, level[i])
    }
    level.fill(0)
  }

  return {
    collect, advance, release,
    clear() { level.fill(0) },
    height(side: number) {
      return level[side < 0 ? 0 : CHANNELS - 1]
    },
    volume() {
      return level.reduce((total, value) => total + value, 0)
    },
  }
}

const FLOW_CELL = 6

export function glassRunoff(width: number, height: number) {
  const columns = Math.ceil(width / FLOW_CELL)
  const rows = Math.ceil(height / FLOW_CELL)
  let contents = new Map<number, number>()
  const lip = new Float64Array(columns)

  function put(point: Point, amount: number): void {
    const x = clamp(Math.floor(point.x / FLOW_CELL), 0, columns - 1)
    const row = clamp(Math.floor(point.y / FLOW_CELL), 0, rows - 1)
    if (point.y >= height) lip[x] += amount
    else {
      const index = row * columns + x
      contents.set(index, (contents.get(index) ?? 0) + amount)
    }
  }

  function advance(dt: number): boolean {
    const next = new Map<number, number>()
    let flowing = false
    for (const [index, amount] of contents) {
      // An adhered film stays put. Thicker fluid drains down faster under gravity.
      const excess = Math.max(0, amount - 0.25)
      const flow = Math.min(excess, excess * dt * (6 + Math.min(18, excess * 0.55)))
      const remainder = amount - flow
      next.set(index, (next.get(index) ?? 0) + remainder)
      if (flow <= 0) continue
      if (index + columns >= columns * rows) lip[index % columns] += flow
      else next.set(index + columns, (next.get(index + columns) ?? 0) + flow)
      if (flow > 0.006) flowing = true
    }
    contents = next
    return flowing
  }

  return {
    put, advance, lip,
    clear() { contents.clear(); lip.fill(0) },
    take(point: Point): number {
      if (point.x < 0 || point.x >= width || point.y < 0 || point.y >= height) return 0
      const index = Math.floor(point.y / FLOW_CELL) * columns + Math.floor(point.x / FLOW_CELL)
      const amount = contents.get(index) ?? 0
      contents.delete(index)
      return amount
    },
    each(visit: (x: number, y: number, mass: number, below: number) => void) {
      for (const [index, amount] of contents) {
        visit((index % columns + 0.5) * FLOW_CELL, (Math.floor(index / columns) + 0.5) * FLOW_CELL,
          amount, contents.get(index + columns) ?? 0)
      }
    },
  }
}
