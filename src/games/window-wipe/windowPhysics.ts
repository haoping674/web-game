export type Point = { x: number; y: number }
export type Blade = Point & { angle: number; half: number }
export type BladeContact = Point & { sliding: boolean }
export type StrokeSound = { speed: number; wetness: number; friction: number; slip: number; water: number }
export const stoppedStroke: StrokeSound = { speed: 0, wetness: 0, friction: 0, slip: 0, water: 0 }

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

// The rubber lip is an elastic slider. Force and stiffness share the scene's
// units, so their ratio is the maximum deflection before the lip starts sliding.
export function slideBlade(previous: BladeContact, driver: Point, movement: Point, speed: number, wetness: number, coverage = 1) {
  const dx = driver.x - previous.x
  const dy = driver.y - previous.y
  const trialStretch = Math.hypot(dx, dy)
  const filmDepth = clamp(wetness, 0, 1)
  const dry = 1 - filmDepth
  const staticStretch = (0.8 + 5.6 * dry ** 2) * coverage
  const kineticStretch = Math.min(staticStretch * 0.91,
    (0.42 + dry * (2.7 + 1.35 * Math.exp(-speed / 95)) + filmDepth * speed * 0.00065) * coverage)
  const loading = dx * movement.x + dy * movement.y > 0
  const continuing = previous.sliding && loading

  if (trialStretch <= (continuing ? kineticStretch : staticStretch)) {
    return { x: previous.x, y: previous.y, sliding: continuing, work: 0, release: 0 }
  }

  const ratio = kineticStretch / trialStretch
  const distance = trialStretch - kineticStretch
  return {
    x: driver.x - dx * ratio,
    y: driver.y - dy * ratio,
    sliding: true,
    work: kineticStretch * distance,
    release: continuing ? 0 : Math.max(0, staticStretch ** 2 - kineticStretch ** 2) / 2,
  }
}

export function cleaningFilm(width: number, height: number) {
  const cell = 4
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const film = new Float32Array(columns * rows)
  let removed = 0

  function wet(): void {
    film.fill(1)
    removed = 0
  }

  function takeLiquid(blade: Blade, collect?: (position: number, amount: number, x: number, y: number) => void, travel = cell): number {
    const count = Math.ceil(blade.half * 2 / cell)
    const remaining = 0.18 ** (travel / cell)
    let collected = 0
    const spanX = Math.cos(blade.angle) * blade.half
    const spanY = Math.sin(blade.angle) * blade.half
    for (let step = 0; step <= count; step++) {
      const side = 2 * step / count - 1
      const x = blade.x + spanX * side
      const y = blade.y + spanY * side
      if (x < 0 || x >= width || y < 0 || y >= height) continue
      const index = Math.floor(y / cell) * columns + Math.floor(x / cell)
      const available = film[index]
      collected += available
      film[index] = available * remaining
      const amount = available - film[index]
      removed += amount
      collect?.(step / count, amount, x, y)
    }
    return collected / (count + 1)
  }

  function copyFrom(previous: ReturnType<typeof cleaningFilm>): void {
    removed = 0
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const thickness = previous.sample(x / columns, y / rows)
        film[y * columns + x] = thickness
        removed += 1 - thickness
      }
    }
  }

  function sample(x: number, y: number): number {
    return film[clamp(Math.floor(y * rows), 0, rows - 1) * columns + clamp(Math.floor(x * columns), 0, columns - 1)]
  }

  function probe(blade: Blade, runoff: (point: Point) => number) {
    let wetness = 0
    let count = 0
    const samples = 11
    for (let i = 0; i < samples; i++) {
      const point = bladeEnd(blade, 2 * i / (samples - 1) - 1)
      if (point.x < 0 || point.x >= width || point.y < 0 || point.y >= height) continue
      const filmIndex = Math.floor(point.y / cell) * columns + Math.floor(point.x / cell)
      wetness += Math.max(film[filmIndex], clamp(runoff(point) * 0.23, 0, 1))
      count++
    }
    return { wetness: count ? wetness / count : 0, coverage: count / samples }
  }

  wet()
  return { wet, takeLiquid, copyFrom, sample, probe, get clarity() { return removed / film.length } }
}

const CHANNELS = 15

export function bladeLiquid() {
  const level = new Float64Array(CHANNELS)

  const current = new Float64Array(CHANNELS)

  function collect(position: number, amount: number): void {
    level[Math.min(CHANNELS - 1, Math.floor(position * CHANNELS))] += amount
  }

  function advance(dt: number, slope: number, pressure: number, spill: (side: number, amount: number) => void): boolean {
    current.set(level)
    let flowing = false
    for (let i = 0; i < CHANNELS; i++) {
      const outward = (2 * i / (CHANNELS - 1) - 1) * (2.2 + pressure * 12)
      const gravity = slope * 5.8
      const drive = outward + gravity
      // A flat blade divides the central ridge between both outlets.
      if (i === (CHANNELS - 1) / 2 && Math.abs(slope) < 0.01) {
        const split = Math.max(0, current[i] - 0.075) * Math.min(0.45, dt * (2 + pressure * 6))
        if (split > 0.0001) flowing = true
        level[i] -= split * 2
        level[i - 1] += split
        level[i + 1] += split
        continue
      }
      const next = i + Math.sign(drive)
      const movable = Math.max(0, current[i] - 0.075)
      const out = movable * Math.min(0.7, Math.abs(drive) * dt)
      if (out <= 0) continue
      if (out > 0.0001) flowing = true
      level[i] -= out
      if (next < 0 || next >= CHANNELS) spill(Math.sign(drive), out)
      else level[next] += out
    }
    return flowing
  }

  function release(deposit: (side: number, amount: number) => void): void {
    // When contact breaks, surface tension gathers the ridge into a few
    // pools. Place each one at its own centre of mass, not at a grid point.
    let volume = 0
    let moment = 0
    for (let i = 0; i < CHANNELS; i++) {
      volume += level[i]
      moment += level[i] * (2 * i / (CHANNELS - 1) - 1)
      if (i === CHANNELS - 1 || (level[i] < level[i + 1] && level[i] <= level[i - 1]) || i % 4 === 2) {
        if (volume > 0) deposit(moment / volume, volume)
        volume = moment = 0
      }
    }
    level.fill(0)
  }

  return {
    collect, advance, release,
    profile: level as Readonly<Float64Array>,
    clear() { level.fill(0) },
    volume() {
      return level.reduce((total, value) => total + value, 0)
    },
  }
}

// Capillary pinning holds a bead at each end until its weight overcomes
// surface tension. A film sample is much smaller than a falling bead.
export function bladeTips() {
  const pools = [0, 0]
  const limits = [2.1, 3.3]
  function feed(side: number, amount: number, at: Point, deposit: (point: Point, amount: number) => void) {
    const i = side < 0 ? 0 : 1
    pools[i] += amount
    if (pools[i] >= limits[i]) {
      deposit(at, pools[i])
      pools[i] = 0
      // Small differences in adhesion along the glass vary the spacing.
      const patch = Math.sin(at.x * 0.39 + at.y * 0.73) * 0.5 + 0.5
      limits[i] = 0.65 + patch * 5.6
    }
  }
  return {
    feed,
    pools: pools as readonly number[],
    clear() {
      pools.fill(0)
      limits[0] = 2.1
      limits[1] = 3.3
    },
  }
}

export const FLOW_CELL = 6

export function glassRunoff(width: number, height: number) {
  const columns = Math.ceil(width / FLOW_CELL)
  const rows = Math.ceil(height / FLOW_CELL)
  const contents = new Float32Array(columns * rows)
  const offset = new Float32Array(contents.length)
  const centerX = new Float32Array(contents.length)
  const occupied = new Set<number>()
  const moving = new Set<number>()
  const lip = new Float64Array(columns)
  let landed = 0
  // Local variations in surface tension break a uniform rim into uneven beads.
  function threshold(index: number): number {
    return 1.05 + ((Math.imul(index, 2654435761) >>> 23) / 512) * 0.82
  }

  function add(index: number, amount: number, x: number, depth: number): void {
    const share = amount / (contents[index] + amount)
    centerX[index] += (x - centerX[index]) * share
    offset[index] += (depth - offset[index]) * share
    contents[index] += amount
    occupied.add(index)
    if (contents[index] >= threshold(index)) moving.add(index)
  }

  function put(point: Point, amount: number): void {
    if (amount <= 0) return
    const x = clamp(Math.floor(point.x / FLOW_CELL), 0, columns - 1)
    const row = clamp(Math.floor(point.y / FLOW_CELL), 0, rows - 1)
    if (point.y >= height) lip[x] += amount
    else add(row * columns + x, amount, clamp(point.x, 0, width - 0.01), Math.max(0, point.y - row * FLOW_CELL))
  }

  function advance(dt: number): boolean {
    // Lower drops move first, so a merge never moves the same water twice.
    // Only moving heads need integration. The thin trail remains wipeable.
    const steps = Math.ceil(dt / 0.024)
    for (let step = 0; step < steps && moving.size; step++) {
      for (const index of Array.from(moving).sort((a, b) => b - a)) {
        const amount = contents[index]
        const velocity = Math.min(240, 36 + 27 * (amount - threshold(index)))
        offset[index] += velocity * dt / steps
        if (offset[index] < FLOW_CELL && Math.floor(index / columns) * FLOW_CELL + offset[index] < height) continue
        const below = index + columns
        const residue = 0.045 + (index * 17 % 13) * 0.004
        if (below >= contents.length) {
          lip[index % columns] += amount - residue
          landed += amount - residue
        }
        else add(below, amount - residue, centerX[index], offset[index] - FLOW_CELL)
        contents[index] = residue
        offset[index] = FLOW_CELL / 2
        moving.delete(index)
      }
    }
    return moving.size > 0
  }

  function cellAt(x: number, y: number): number {
    if (x < 0 || x >= width || y < 0 || y >= height) return -1
    return Math.floor(y / FLOW_CELL) * columns + Math.floor(x / FLOW_CELL)
  }

  function takeAt(x: number, y: number): number {
    const index = cellAt(x, y)
    const amount = contents[index] ?? 0
    if (amount) {
      occupied.delete(index)
      moving.delete(index)
      contents[index] = offset[index] = 0
    }
    return amount
  }

  return {
    put, advance, lip, takeAt,
    drainSound() {
      const amount = landed
      landed = 0
      return amount
    },
    clear() {
      landed = 0
      contents.fill(0)
      offset.fill(0)
      occupied.clear()
      moving.clear()
      lip.fill(0)
    },
    sample(point: Point): number {
      return contents[cellAt(point.x, point.y)] ?? 0
    },
    take(point: Point): number {
      return takeAt(point.x, point.y)
    },
    each(visit: (x: number, y: number, mass: number, below: number, travel: number) => void) {
      for (const index of occupied) {
        visit(centerX[index], Math.floor(index / columns) * FLOW_CELL + offset[index],
          contents[index], contents[index + columns] ?? 0, moving.has(index) ? offset[index] : 0)
      }
    },
  }
}
