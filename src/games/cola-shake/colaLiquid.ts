import * as T from 'three'
import { colaMixProgress } from './colaPhysics'

export const MOUTH = 0.256
export const INITIAL_FILL = 0.183
export const bottleProfile = [
  [0, .003], [.026, .001], [.032, .004], [.034, .012], [.035, .024],
  [.033, .035], [.035, .047], [.035, .06], [.033, .074], [.032, .096],
  [.033, .115], [.035, .129], [.036, .154], [.036, .173], [.034, .184],
  [.0295, .197], [.022, .213], [.015, .228], [.014, .238], [.015, .241],
  [.014, MOUTH], [.0115, MOUTH], [.0115, .24],
]

const BASE = .0055
const CEILING = MOUTH - .0002
const TAU = Math.PI * 2
const SEGMENTS = 48
const WALL_RINGS = 16
const SURFACE_RINGS = 6
export const COLA_BUBBLES = { full: 320, reduced: 160 } as const

function profileRadius(y: number): number {
  for (let index = 3; index < 21; index++) {
    const [nextRadius, nextY] = bottleProfile[index]
    if (y > nextY) continue
    const [radius, startY] = bottleProfile[index - 1]
    return T.MathUtils.lerp(radius, nextRadius, T.MathUtils.clamp((y - startY) / (nextY - startY), 0, 1)) - .00115
  }
  return .0115
}

const RADIUS_STEPS = 512
const radii = Float32Array.from({ length: RADIUS_STEPS + 1 }, (_, i) =>
  profileRadius(BASE + (CEILING - BASE) * i / RADIUS_STEPS))

export function insideRadius(y: number): number {
  const step = T.MathUtils.clamp((y - BASE) / (CEILING - BASE) * RADIUS_STEPS, 0, RADIUS_STEPS)
  const first = Math.min(RADIUS_STEPS - 1, Math.floor(step))
  return T.MathUtils.lerp(radii[first], radii[first + 1], step - first)
}

type Surface = { height: number; slopeX: number; slopeZ: number; ripple: number }

export function surfaceY(surface: Surface, x: number, z: number): number {
  const radial = Math.min(1, (x * x + z * z) / .00118)
  return T.MathUtils.clamp(surface.height + surface.slopeX * x + surface.slopeZ * z
    + surface.ripple * (radial - .5) + .00115 * radial ** 4, BASE, CEILING)
}

export function wallHeight(surface: Surface, cosine: number, sine: number): number {
  let low = BASE
  let high = CEILING
  for (let i = 0; i < 13; i++) {
    const height = (low + high) / 2
    const radius = insideRadius(height)
    if (height < surfaceY(surface, cosine * radius, sine * radius)) low = height
    else high = height
  }
  return (high + low) / 2
}

// Integrate short vertical columns inside the bottle to keep the amount of
// liquid stable as the surface tilts into the narrower shoulder.
const columns: { x: number; z: number; spans: [number, number][] }[] = []
for (let z = -.033; z <= .033; z += .004) {
  for (let x = -.033; x <= .033; x += .004) {
    const radial = Math.hypot(x, z)
    const spans: [number, number][] = []
    let bottom: number | undefined
    for (let y = BASE; y < CEILING; y += .003) {
      if (radial < insideRadius(y + .0015)) {
        bottom ??= y
      } else if (bottom !== undefined) {
        spans.push([bottom, y])
        bottom = undefined
      }
    }
    if (bottom !== undefined) spans.push([bottom, CEILING])
    if (spans.length) columns.push({ x, z, spans })
  }
}

export function liquidVolume(surface: Surface): number {
  let volume = 0
  for (const { x, z, spans } of columns) {
    const top = surfaceY(surface, x, z)
    for (const [bottom, ceiling] of spans) volume += Math.max(0, Math.min(top, ceiling) - bottom)
  }
  return volume
}

export function balanceSurface(fill: number, slopeX: number, slopeZ: number, ripple: number): Surface {
  const surface = { height: fill, slopeX, slopeZ, ripple }
  if (Math.abs(slopeX) + Math.abs(slopeZ) + Math.abs(ripple) < .00001) return surface
  const wanted = liquidVolume({ height: fill, slopeX: 0, slopeZ: 0, ripple: 0 })
  fitVolume(surface, wanted, fill - .046, fill + .046)
  return surface
}

function fitVolume(surface: Surface, wanted: number, low: number, high: number): void {
  for (let i = 0; i < 10; i++) {
    surface.height = (low + high) / 2
    if (liquidVolume(surface) < wanted) low = surface.height
    else high = surface.height
  }
  surface.height = (low + high) / 2
}

const BODY_AREA = liquidVolume({ height: .125, slopeX: 0, slopeZ: 0, ripple: 0 })
  - liquidVolume({ height: .105, slopeX: 0, slopeZ: 0, ripple: 0 })
const CEILING_VOLUME = liquidVolume({ height: CEILING, slopeX: 0, slopeZ: 0, ripple: 0 })

export function layerFoam(surface: Surface, foamDepth: number) {
  const liquid = liquidVolume(surface)
  const head = { ...surface }
  const desired = liquid + Math.max(0, foamDepth) * (BODY_AREA / .020)
  const overflow = Math.max(0, desired - CEILING_VOLUME) / (BODY_AREA / .020)
  fitVolume(head, Math.min(CEILING_VOLUME, desired), surface.height, CEILING + .058)
  return { head, overflow }
}

function geometry(vertexCount: number, indices: number[]) {
  const mesh = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(vertexCount * 3), 3)
  const uv = new T.BufferAttribute(new Float32Array(vertexCount * 2), 2)
  points.setUsage(T.DynamicDrawUsage)
  uv.setUsage(T.DynamicDrawUsage)
  mesh.setAttribute('position', points)
  mesh.setAttribute('uv', uv)
  mesh.setIndex(indices)
  return { mesh, points, uv }
}

function createBottleMesh(sideMaterial: T.Material, topMaterial: T.Material, renderOrder: number, closeBase: boolean) {
  const walls: number[] = []
  const top: number[] = []
  for (let angle = 0; angle < SEGMENTS; angle++) {
    const next = (angle + 1) % SEGMENTS
    if (closeBase) walls.push(SEGMENTS * WALL_RINGS, angle, next)
    top.push(0, 1 + next, 1 + angle)
    for (let ring = 0; ring < WALL_RINGS - 1; ring++) {
      const base = ring * SEGMENTS
      walls.push(base + angle, base + angle + SEGMENTS, base + next,
        base + next, base + angle + SEGMENTS, base + next + SEGMENTS)
    }
    for (let ring = 0; ring < SURFACE_RINGS - 1; ring++) {
      const base = 1 + ring * SEGMENTS
      top.push(base + angle, base + next, base + angle + SEGMENTS,
        base + next, base + next + SEGMENTS, base + angle + SEGMENTS)
    }
  }
  const side = geometry(WALL_RINGS * SEGMENTS + Number(closeBase), walls)
  const surface = geometry(1 + SURFACE_RINGS * SEGMENTS, top)
  const drink = new T.Mesh(side.mesh, sideMaterial)
  const lid = new T.Mesh(surface.mesh, topMaterial)
  drink.frustumCulled = lid.frustumCulled = false
  drink.renderOrder = renderOrder
  lid.renderOrder = renderOrder + 1
  const group = new T.Group()
  group.add(drink, lid)
  const angles = Array.from({ length: SEGMENTS }, (_, i) => {
    const angle = i / SEGMENTS * TAU
    return [Math.cos(angle), Math.sin(angle)]
  })

  function update(model: Surface, floor?: Surface) {
    if (closeBase) side.points.setXYZ(SEGMENTS * WALL_RINGS, 0, BASE, 0)
    surface.points.setXYZ(0, 0, surfaceY(model, 0, 0), 0)
    for (let i = 0; i < SEGMENTS; i++) {
      const [cosine, sine] = angles[i]
      const topY = wallHeight(model, cosine, sine)
      const bottomY = floor ? wallHeight(floor, cosine, sine) - .00016 : BASE
      const wall = insideRadius(topY)
      for (let ring = 0; ring < WALL_RINGS; ring++) {
        const height = T.MathUtils.lerp(bottomY, topY, ring / (WALL_RINGS - 1))
        const r = insideRadius(height)
        const vertex = ring * SEGMENTS + i
        side.points.setXYZ(vertex, r * cosine, height, r * sine)
        if (floor) side.uv.setXY(vertex, i / SEGMENTS * 4, height * 31)
      }
      for (let ring = 0; ring < SURFACE_RINGS; ring++) {
        const radius = wall * (ring + 1) / SURFACE_RINGS
        const x = radius * cosine
        const z = radius * sine
        const height = ring === SURFACE_RINGS - 1 ? topY : surfaceY(model, x, z)
        const vertex = 1 + ring * SEGMENTS + i
        surface.points.setXYZ(vertex, x, height, z)
        if (floor) surface.uv.setXY(vertex, x * 36, z * 36)
      }
    }
    side.points.needsUpdate = surface.points.needsUpdate = true
    if (floor) side.uv.needsUpdate = surface.uv.needsUpdate = true
    side.mesh.computeVertexNormals()
    surface.mesh.computeVertexNormals()
  }

  return { group, update }
}

function makeFoamMaterial() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 256
  const ctx = tile.getContext('2d')!
  ctx.fillStyle = '#975a32da'
  ctx.fillRect(0, 0, 256, 256)
  let state = 76463
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (const pitch of [18, 10, 5]) {
    const cells = Math.floor(256 / pitch)
    for (let row = 0; row < cells; row++) for (let column = 0; column < cells; column++) {
      const x = (column + random()) * 256 / cells
      const y = (row + random()) * 256 / cells
      const r = pitch * (.29 + random() * .42)
      const wet = random()
      for (const offsetY of [-256, 0, 256]) for (const offsetX of [-256, 0, 256]) {
        if (x + offsetX < -r || x + offsetX > 256 + r || y + offsetY < -r || y + offsetY > 256 + r) continue
        const cx = x + offsetX
        const cy = y + offsetY
        const cell = ctx.createRadialGradient(cx + r * .18, cy + r * .20, r * .17, cx, cy, r)
        cell.addColorStop(0, wet < .24 ? '#663718d4' : '#bf8758b0')
        cell.addColorStop(.60, '#b67a49b3')
        cell.addColorStop(.82, '#edc695e0')
        cell.addColorStop(1, '#deb17e00')
        ctx.fillStyle = cell
        ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r)
        if (wet < .42) {
          ctx.globalCompositeOperation = 'destination-out'
          const pore = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * .54)
          pore.addColorStop(0, '#0009')
          pore.addColorStop(1, '#0000')
          ctx.fillStyle = pore
          ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r)
          ctx.globalCompositeOperation = 'source-over'
        }
      }
    }
  }
  const map = new T.CanvasTexture(tile)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return new T.MeshPhysicalMaterial({
    color: 0xeac396, map, roughness: .57, clearcoat: .19, envMapIntensity: .36,
    transparent: true, opacity: 0, alphaTest: .055, depthWrite: false, side: T.DoubleSide,
  })
}

function bubbleTexture(): T.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const glass = ctx.createRadialGradient(32, 32, 16, 32, 32, 31)
  glass.addColorStop(0, '#35140420')
  glass.addColorStop(.59, '#4b210c30')
  glass.addColorStop(.83, '#f5b46a68')
  glass.addColorStop(.92, '#ffe4b974')
  glass.addColorStop(1, '#ffe4b900')
  ctx.fillStyle = glass
  ctx.fillRect(0, 0, 64, 64)
  ctx.beginPath()
  ctx.arc(31, 31, 22, 3.73, 4.48)
  ctx.strokeStyle = '#fff4dbec'
  ctx.lineWidth = 3.4
  ctx.lineCap = 'round'
  ctx.stroke()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

type Bubble = { x: number; y: number; z: number; vx: number; vy: number; vz: number; radius: number }
type LiquidFrame = {
  fill: number; slopeX: number; slopeZ: number; ripple: number;
  flowX: number; flowZ: number; up: T.Vector3; face: T.Quaternion;
  dt: number; foam: number; foamDepth: number; aeration: number; gasRelease: number;
  shaking: boolean; shakeTime: number; maxBubbles: number;
}

export function bottleBubbleBudget(shakeTime: number, maxBubbles: number) {
  const mixed = colaMixProgress(shakeTime)
  const limit = Math.round(maxBubbles * T.MathUtils.lerp(.23, 1, mixed))
  return { mixed, limit }
}

export function growBubble(radius: number, dt: number, aeration: number, gasRelease: number): number {
  // Approximate diffusion-limited growth through the rate of change of radius squared.
  const growth = .00000024 + aeration * .0000025 + gasRelease * .00000044
  return Math.min(.0022, Math.sqrt(radius * radius + 2 * growth * dt))
}

export function makeColaLiquid() {
  const { group, update: drawLiquid } = createBottleMesh(
    new T.MeshPhysicalMaterial({
      color: 0x55220d, roughness: .25, clearcoat: .48, envMapIntensity: .46,
      transparent: true, opacity: .91, depthWrite: false,
    }),
    new T.MeshPhysicalMaterial({
      color: 0x331006, roughness: .36, clearcoat: .3, envMapIntensity: .42, side: T.DoubleSide,
      transparent: true, opacity: .94, depthWrite: false,
    }), 1, true)
  const foamMaterial = makeFoamMaterial()
  const head = createBottleMesh(foamMaterial, foamMaterial, 4, false)
  head.group.visible = false
  group.add(head.group)
  const bubbles = new T.InstancedMesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({
    map: bubbleTexture(), transparent: true, opacity: .83, depthWrite: false, toneMapped: false,
  }), COLA_BUBBLES.full)
  bubbles.frustumCulled = false
  bubbles.renderOrder = 3
  bubbles.count = 0
  group.add(bubbles)
  const dummy = new T.Object3D()
  const pool: Bubble[] = []
  let randomState = 51819
  let pending = 0
  let last: Surface | undefined
  let lastFill = 0
  let lastHead = -1
  let overflow = 0

  function random(): number {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 4294967296
  }

  function update(frame: LiquidFrame): void {
    const { fill, slopeX, slopeZ, ripple, flowX, flowZ, up, face, dt, foam, foamDepth,
      aeration, gasRelease, shaking, shakeTime, maxBubbles } = frame
    const { mixed, limit } = bottleBubbleBudget(shakeTime, maxBubbles)
    const changed = !last || Math.abs(lastFill - fill) > .0001
      || Math.abs(last.slopeX - slopeX) + Math.abs(last.slopeZ - slopeZ) > .002 || Math.abs(last.ripple - ripple) > .00012
    if (changed || !last) {
      last = balanceSurface(fill, slopeX, slopeZ, ripple)
      lastFill = fill
      drawLiquid(last)
    }
    const visibleHead = foamDepth > .00038
    head.group.visible = visibleHead
    if (visibleHead) {
      const density = Math.sqrt(T.MathUtils.smoothstep(foamDepth, .00038, .006))
      foamMaterial.opacity = density * .86
      foamMaterial.alphaTest = .043 + (1 - density) * .04
      if (changed || Math.abs(lastHead - foamDepth) > .00013) {
        const next = layerFoam(last, foamDepth)
        head.update(next.head, last)
        overflow = next.overflow
        lastHead = foamDepth
      }
    } else {
      overflow = 0
      lastHead = -1
    }
    if (!limit) pool.length = 0
    const fromMotion = shaking ? 14 + foam * 76 + aeration * (72 + 245 * mixed) : 0
    pending += limit ? (fromMotion + gasRelease * 24) * dt : 0
    while (pending >= 1 && pool.length < limit) {
      pending--
      const angle = random() * TAU
      // Continued mixing distributes entrained gas down into the liquid bulk.
      const depth = T.MathUtils.lerp(.24, .045, mixed)
      const y = fill * T.MathUtils.lerp(depth, .91, random())
      const inBulk = random() < mixed * .66
      const r = insideRadius(y) * (inBulk ? Math.sqrt(random()) * .92 : .76 + random() * .18)
      pool.push({ x: Math.cos(angle) * r, y, z: Math.sin(angle) * r,
        vx: 0, vy: .007, vz: 0, radius: .00050 + .0013 * random() ** 2.6 })
    }
    pending = Math.min(pending, 1)
    const follow = 1 - Math.exp(-dt * 9)
    let active = 0
    for (const bubble of pool) {
      if (active >= limit) break
      const rise = .013 + Math.sqrt(bubble.radius) * .92
      bubble.vx += (up.x * rise + flowX - bubble.vx) * follow
      bubble.vy += (up.y * rise - bubble.vy) * follow
      bubble.vz += (up.z * rise + flowZ - bubble.vz) * follow
      bubble.x += bubble.vx * dt
      bubble.y = Math.max(BASE + bubble.radius, bubble.y + bubble.vy * dt)
      bubble.z += bubble.vz * dt
      bubble.radius = growBubble(bubble.radius, dt, aeration, gasRelease)
      if (bubble.y + bubble.radius >= surfaceY(last, bubble.x, bubble.z)) continue
      const rim = insideRadius(bubble.y) - bubble.radius
      const r = Math.hypot(bubble.x, bubble.z)
      if (r > rim) {
        bubble.x *= rim / r
        bubble.z *= rim / r
      }
      pool[active] = bubble
      dummy.position.set(bubble.x, bubble.y, bubble.z)
      dummy.quaternion.copy(face)
      dummy.scale.set(bubble.radius, bubble.radius * 1.12, 1)
      dummy.updateMatrix()
      bubbles.setMatrixAt(active++, dummy.matrix)
    }
    pool.length = active
    bubbles.count = active
    bubbles.instanceMatrix.needsUpdate = true
  }

  return {
    group, update,
    get bubblesVisible() { return pool.length > 0 },
    get overflow() { return overflow },
    reset() {
      pool.length = 0
      bubbles.count = 0
      randomState = 51819
      pending = 0
      last = undefined
      lastHead = -1
      overflow = 0
      head.group.visible = false
    },
  }
}
