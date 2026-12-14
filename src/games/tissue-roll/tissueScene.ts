import {
  ACESFilmicToneMapping, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color,
  DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, MirroredRepeatWrapping, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry,
  PMREMGenerator, Points, PointsMaterial, Raycaster, RepeatWrapping, Scene, Sphere, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { adaptiveResolution } from '../../shared/immersive/adaptiveResolution'
import { COLUMNS, FLOOR, PaperPhysics, SHEET_ROWS, type PaperRow } from './paperPhysics'
import { BOX_DEPTH, BOX_HEIGHT, BOX_LENGTH, REAR_WALL } from './tissueDimensions'
import { deskTexture, wallTexture } from './roomTextures'
import { stripIndices } from './paperTopology'
import { createTissueBox, type TissueBrand } from './tissueBox'

const PAPER_COLOR = '#eef5ff'
const WALL = '#919b8b'
const MAP_SIZE = 512

function contactShadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = 48
  const context = canvas.getContext('2d')!
  const pixels = context.createImageData(canvas.width, canvas.height)
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const u = Math.max(0, Math.abs((x + 0.5) / canvas.width - 0.5) * 2 - 0.79)
    const v = Math.max(0, Math.abs((y + 0.5) / canvas.height - 0.5) * 2 - 0.68)
    const falloff = Math.max(0, 1 - Math.hypot(u / 0.20, v / 0.31))
    const index = 4 * (y * canvas.width + x)
    pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = 255
    pixels.data[index + 3] = Math.round(255 * falloff * falloff)
  }
  context.putImageData(pixels, 0, 0)
  return new CanvasTexture(canvas)
}

function tissueTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = MAP_SIZE
  const context = canvas.getContext('2d')!
  const pixels = context.createImageData(MAP_SIZE, MAP_SIZE)
  let seed = 623
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < pixels.data.length; i += 4) {
    const value = 156 + random() * 32
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
    pixels.data[i + 3] = 255
  }
  context.putImageData(pixels, 0, 0)
  for (let i = 0; i < 7000; i++) {
    const x = random() * MAP_SIZE
    const y = random() * MAP_SIZE
    const angle = random() * Math.PI
    const span = 2 + random() * 10
    context.strokeStyle = random() > 0.5 ? 'rgba(255,255,255,.42)' : 'rgba(49,49,49,.31)'
    context.lineWidth = 0.55 + random() * 0.88
    context.beginPath()
    context.moveTo(x, y)
    context.quadraticCurveTo(x + 2, y + random() * 4, x + Math.cos(angle) * span, y + Math.sin(angle) * span)
    context.stroke()
  }
  function press(x: number, y: number, size: number) {
    context.fillStyle = '#343434'
    context.beginPath()
    context.arc(x, y, size, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#f9f9f9'
    context.beginPath()
    context.arc(x - 1.2, y - 1.2, size * 0.76, 0, Math.PI * 2)
    context.fill()
  }
  // Two crimped edges and staggered rosettes pressed into the plies.
  for (let i = 10; i < MAP_SIZE - 9; i += 8) {
    for (const edge of [10, 18, MAP_SIZE - 18, MAP_SIZE - 10]) {
      press(i, edge, 2.4)
      if (i > 18 && i < MAP_SIZE - 18) press(edge, i, 2.4)
    }
  }
  for (let y = 64; y <= 448; y += 96) {
    for (let x = 76 + (y % 192 === 64 ? 0 : 59); x < 457; x += 120) {
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2
        const r = 23 + 6 * Math.cos(a * 4)
        press(x + Math.cos(a) * r, y + Math.sin(a) * r, 2.75)
      }
      press(x, y, 3.4)
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  return texture
}

function paperMaterial(map: CanvasTexture): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({
    color: PAPER_COLOR, roughness: 0.97, bumpMap: map, bumpScale: 0.026,
    side: DoubleSide, transparent: true, forceSinglePass: true,
    sheen: 0.17, sheenColor: new Color('#dce8f5'), sheenRoughness: 0.92,
  })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 tissueUV = vBumpMapUv;
      float pressed = texture2D(bumpMap, tissueUV).r;
      diffuseColor.rgb *= 0.17 + 1.12 * pressed;
    `)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        float backlight = smoothstep(0.06, 0.85, -dot(normal, directionalLights[0].direction));
        float rim = pow(1.0 - abs(dot(normal, geometryViewDir)), 2.3);
        float crease = clamp(length(fwidth(normal)) * 0.48, 0.0, 0.14);
        outgoingLight *= 1.0 - crease;
        outgoingLight += diffuseColor.rgb * vec3(1.00, 0.94, 0.85)
          * (0.11 * backlight + 0.06 * backlight * rim) * (0.62 + 0.52 * pressed);
        diffuseColor.a = clamp(0.92 + 0.06 * rim + 0.16 * (pressed - 0.6) - 0.04 * backlight, 0.84, 0.99);
      #endif
      #include <opaque_fragment>
    `)
  }
  return material
}

class PaperMesh {
  readonly mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>
  version = -1
  private readonly positions = new Float32BufferAttribute(new Float32Array(SHEET_ROWS * COLUMNS * 3), 3)
  private readonly uv = new Float32BufferAttribute(new Float32Array(SHEET_ROWS * COLUMNS * 2), 2)
  private readonly indices = new BufferAttribute(new Uint16Array((SHEET_ROWS - 1) * (COLUMNS - 1) * 6), 1)
  private topology = ''

  constructor(material: MeshPhysicalMaterial) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', this.positions)
    geometry.setAttribute('uv', this.uv)
    geometry.setIndex(this.indices)
    geometry.boundingSphere = new Sphere(new Vector3(0, 0, 0.7), 12)
    this.mesh = new Mesh(geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
  }

  update(rows: PaperRow[]) {
    if (!rows.length) {
      this.mesh.visible = false
      return
    }
    this.mesh.visible = true
    const tip = rows[rows.length - 1]
    const key = `${rows[0].id}:${rows.length}:${tip.start}:${tip.points.length}`
    const rebuild = key !== this.topology
    let index = 0
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r]
      for (let column = 0; column < row.points.length; column++) {
        const i = r * COLUMNS + column
        const p = row.points[column].position
        const col = column + (row.start ?? 0)
        const cutEdge = r === rows.length - 1 || r === 0
        const seam = (column === 0 && col !== 0) || (column === row.points.length - 1 && col !== COLUMNS - 1)
        const fiber = seam ? Math.sin(row.id * 2.2) * 0.028 : cutEdge ? Math.sin(col * 7.1 + row.id * 1.2) * 0.003 : 0
        this.positions.setXYZ(i, p.x, p.y + fiber, p.z)
        if (!rebuild) continue
        this.uv.setXY(i, col / (COLUMNS - 1), row.id / (SHEET_ROWS - 1))
      }
      if (rebuild && r + 1 < rows.length) {
        for (const vertex of stripIndices(row, rows[r + 1])) this.indices.array[index++] = r * COLUMNS + vertex
      }
    }
    if (rebuild) {
      this.topology = key
      this.indices.array.fill(0, index)
      this.uv.needsUpdate = this.indices.needsUpdate = true
      this.mesh.geometry.setDrawRange(0, index)
    }
    this.positions.needsUpdate = true
    this.mesh.geometry.computeVertexNormals()
  }
}

export function createTissueScene(host: HTMLElement, physics: PaperPhysics, brand: TissueBrand, invalidate: () => void) {
  const scene = new Scene()
  scene.background = new Color(WALL)
  const renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.domElement.setAttribute('aria-hidden', 'true')
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  host.replaceChildren(renderer.domElement)
  const camera = new PerspectiveCamera(35, 1, 0.1, 40)
  const environment = new RoomEnvironment()
  const pmrem = new PMREMGenerator(renderer)
  const lighting = pmrem.fromScene(environment, 0.07)
  environment.dispose()
  pmrem.dispose()
  scene.environment = lighting.texture
  scene.environmentIntensity = 0.36
  scene.add(new AmbientLight(0xf3decc, 0.14), new HemisphereLight(0xfff2de, 0x4c554d, 0.44))
  const key = new DirectionalLight(0xffedd6, 2.18)
  key.position.set(-4.8, 6.3, 3.6)
  key.castShadow = true
  key.shadow.camera.left = -4
  key.shadow.camera.right = 4
  key.shadow.camera.top = 4
  key.shadow.camera.bottom = -4
  key.shadow.bias = -0.0002
  key.shadow.normalBias = 0.007
  key.shadow.radius = 2.35
  key.shadow.mapSize.set(512, 512)
  scene.add(key)

  const paint = wallTexture()
  // Extend both surfaces past the oblique left edge of a landscape handset.
  paint.wrapS = MirroredRepeatWrapping
  paint.repeat.x = 2.4
  paint.offset.x = -0.7
  const wall = new Mesh(new PlaneGeometry(48, 10), new MeshStandardMaterial({ map: paint, roughness: 0.94 }))
  wall.position.z = REAR_WALL
  wall.receiveShadow = true
  scene.add(wall)

  const oak = deskTexture()
  oak.wrapS = MirroredRepeatWrapping
  oak.repeat.x = 2
  oak.offset.x = -0.5
  const deskMaterial = new MeshStandardMaterial({ color: '#ddc6b2', map: oak, roughness: 0.76 })
  const shelf = new Mesh(new RoundedBoxGeometry(32, 0.19, 7.0, 3, 0.048), deskMaterial)
  shelf.position.set(0, FLOOR - 0.095, 0.86)
  shelf.receiveShadow = true
  scene.add(shelf)

  const contactTexture = contactShadowTexture()
  const contactMaterial = new MeshBasicMaterial({ color: '#33251c', map: contactTexture, transparent: true, depthWrite: false })
  const footprint = new PlaneGeometry(BOX_LENGTH + 0.20, BOX_DEPTH + 0.20).rotateX(-Math.PI / 2)
  const contactShadow = new Mesh(footprint, contactMaterial)
  scene.add(contactShadow)

  let packaging = createTissueBox(brand)
  const packages = new Map([[brand, packaging]])
  scene.add(packaging.root)
  const tissue = tissueTexture()
  const paper = paperMaterial(tissue)
  const sheet = new PaperMesh(paper)
  const following = new PaperMesh(paper)
  scene.add(sheet.mesh, following.mesh)
  const flakeGeometry = new BufferGeometry()
  const flakePositions = new Float32BufferAttribute(new Float32Array(48 * 3), 3)
  flakeGeometry.setAttribute('position', flakePositions)
  const flakeMaterial = new PointsMaterial({ color: '#e9dac2', size: 0.016, transparent: true, opacity: 0.7, depthWrite: false })
  const flakes = new Points(flakeGeometry, flakeMaterial)
  flakes.frustumCulled = false
  scene.add(flakes)
  const dust: { point: Vector3; velocity: Vector3; life: number }[] = []
  let lastDrawn: PaperRow[] | undefined
  const scraps = new Map<PaperRow[], PaperMesh>()
  let frozenRows = new Set<PaperRow[]>()
  const settledPile = new Mesh(new BufferGeometry(), paper)
  settledPile.castShadow = settledPile.receiveShadow = true
  settledPile.visible = false
  scene.add(settledPile)
  const ray = new Raycaster()
  const plane = new Plane()
  const screen = new Vector2()
  const facing = new Vector3()
  const dragTarget = new Vector3()
  const packGrip = new Vector3()
  const resolution = adaptiveResolution(Math.min(window.devicePixelRatio || 1, 1.25))

  function resize() {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h) return
    camera.aspect = w / h
    const distance = Math.max(5.13, 4.94 / Math.max(camera.aspect, 0.4))
    camera.position.set(distance * 0.29, distance * 0.51, distance * 0.88)
    camera.lookAt(0.01, 0.32, 0.12)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    physics.boxMotion.setBounds({
      x: Math.max(0.43, distance * camera.aspect * 0.30 - 1.09),
      lift: Math.min(2.0, distance * 0.29),
    })
    renderer.setPixelRatio(resolution.scale)
    renderer.setSize(w, h, false)
  }

  const observer = new ResizeObserver(() => { resize(); invalidate() })
  observer.observe(host)
  resize()

  function setRay(x: number, y: number) {
    const rect = host.getBoundingClientRect()
    screen.set((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1)
    ray.setFromCamera(screen, camera)
  }

  function grab(x: number, y: number, now: number, touch = false): 'paper' | 'loose-paper' | 'box' | null {
    setRay(x, y)
    let hit = ray.intersectObject(sheet.mesh)[0]
    let piece: (typeof physics.offcuts)[number] | undefined
    for (const offcut of physics.offcuts) {
      if (!ray.ray.intersectsBox(offcut.bounds)) continue
      const mesh = scraps.get(offcut.rows)?.mesh
      if (!mesh) continue
      const scrapHit = ray.intersectObject(mesh)[0]
      if (scrapHit && (!hit || scrapHit.distance < hit.distance)) {
        hit = scrapHit
        piece = offcut
      }
    }
    const cartonHit = ray.intersectObject(packaging.root, true)[0]
    // Give the exposed edge a finger-sized hit area in empty space. A loose
    // sheet or package in front still wins the ordinary depth test.
    if (!hit && !cartonHit && touch) {
      const rect = host.getBoundingClientRect()
      const row = physics.rows.at(-1)!
      let nearest = 18
      let column = -1
      for (const [i, point] of row.points.entries()) {
        const v = dragTarget.copy(point.position).project(camera)
        const distance = Math.hypot((v.x - screen.x) * rect.width, (v.y - screen.y) * rect.height) / 2
        if (distance < nearest) {
          column = i
          nearest = distance
        }
      }
      if (column >= 0) {
        camera.getWorldDirection(facing).negate()
        plane.setFromNormalAndCoplanarPoint(facing, row.points[column].position)
        const target = ray.ray.intersectPlane(plane, dragTarget)
        if (target && physics.grab(physics.rows.length - 1, column, target, undefined, now)) return 'paper'
      }
    }
    if (cartonHit && (!hit || cartonHit.distance < hit.distance)) {
      camera.getWorldDirection(facing).negate()
      plane.setFromNormalAndCoplanarPoint(facing, cartonHit.point)
      packaging.root.worldToLocal(packGrip.copy(cartonHit.point))
      physics.release()
      physics.boxMotion.grab(cartonHit.point, now)
      return 'box'
    }
    if (!hit?.face) return null
    const rows = piece?.rows ?? physics.rows
    let closest = Infinity
    let index = -1
    for (const candidate of [hit.face.a, hit.face.b, hit.face.c]) {
      const row = Math.floor(candidate / COLUMNS)
      if (!piece && row === 0) continue
      const distance = rows[row]?.points[candidate % COLUMNS].position.distanceToSquared(hit.point) ?? Infinity
      if (distance < closest) {
        closest = distance
        index = candidate
      }
    }
    if (index < 0 || !physics.grab(Math.floor(index / COLUMNS), index % COLUMNS, hit.point, piece, now)) return null
    camera.getWorldDirection(facing).negate()
    plane.setFromNormalAndCoplanarPoint(facing, hit.point)
    return piece ? 'loose-paper' : 'paper'
  }

  function move(x: number, y: number, now: number) {
    if (physics.grip?.piece && physics.grip.piece.rows.length < SHEET_ROWS) {
      const rect = host.getBoundingClientRect()
      x = Math.max(rect.left + 27, Math.min(rect.right - 27, x))
      y = Math.max(rect.top + 18, Math.min(rect.bottom - 18, y))
    }
    setRay(x, y)
    const target = ray.ray.intersectPlane(plane, dragTarget)
    if (!target) return
    if (physics.boxMotion.grabbed) physics.boxMotion.move(target, now)
    else physics.move(target, now)
  }

  function changeBrand(nextBrand: TissueBrand) {
    packaging.root.visible = false
    let next = packages.get(nextBrand)
    if (!next) {
      next = createTissueBox(nextBrand)
      packages.set(nextBrand, next)
      scene.add(next.root)
    }
    packaging = next
    packaging.root.visible = true
  }

  function render(delta: number, showDust = true) {
    if (resolution.observe(delta)) resize()
    sheet.update(physics.rows)
    following.update(physics.upcoming)
    const { box } = physics
    contactShadow.visible = box.lift < 0.36
    contactShadow.position.set(box.x, FLOOR + 0.0015, box.z)
    contactShadow.rotation.y = box.yaw
    contactMaterial.opacity = 0.31 * Math.max(0, 1 - box.lift / 0.36) ** 2
    packaging.root.position.set(box.x, FLOOR + box.lift, box.z)
    packaging.root.rotation.y = box.yaw
    packaging.root.scale.y = 1 - box.sag / BOX_HEIGHT
    packaging.flexFilm(physics.lipDeflection, physics.tension,
      physics.boxMotion.grabbed ? packGrip : null, physics.boxMotion.landing, box.sag)
    const scenePaper = [...physics.offcuts, ...physics.archived]
    const currentRows = new Set(scenePaper.map(entry => entry.rows))
    const nextFrozen = new Set<PaperRow[]>()
    let frozenDirty = false
    for (const [rows, scrap] of scraps) {
      if (!currentRows.has(rows)) {
        scene.remove(scrap.mesh)
        scrap.mesh.geometry.dispose()
        scraps.delete(rows)
      }
    }
    for (const { rows, version, awake } of scenePaper) {
      let scrap = scraps.get(rows)
      if (!scrap) {
        scrap = new PaperMesh(paper)
        scraps.set(rows, scrap)
      }
      if (version !== scrap.version) {
        scrap.update(rows)
        scrap.version = version
        if (!awake) frozenDirty = true
      }
      if (awake) {
        if (!scrap.mesh.parent) scene.add(scrap.mesh)
      } else {
        nextFrozen.add(rows)
        if (!frozenRows.has(rows)) frozenDirty = true
        if (scrap.mesh.parent) scene.remove(scrap.mesh)
      }
    }
    if (nextFrozen.size !== frozenRows.size || frozenDirty) {
      const geometries = Array.from(nextFrozen, rows => scraps.get(rows)!.mesh.geometry)
      const combined = geometries.length ? mergeGeometries(geometries) : null
      settledPile.geometry.dispose()
      settledPile.geometry = combined ?? new BufferGeometry()
      settledPile.visible = Boolean(combined)
    }
    frozenRows = nextFrozen
    const newest = physics.offcuts.at(-1)
    if (!newest) {
      lastDrawn = undefined
      dust.length = 0
    }
    if (newest && newest.rows !== lastDrawn) {
      lastDrawn = newest.rows
      if (showDust && newest.age < 0.15) {
        for (const { position } of newest.rows[0].points) {
          if (Math.random() < 0.26) continue
          dust.push({
            point: position.clone(),
            velocity: new Vector3((Math.random() - 0.5) * 0.95, Math.random() * 0.71, Math.random() * 0.48),
            life: 0.38 + Math.random() * 0.38,
          })
        }
      }
    }
    let flakeCount = 0
    for (let i = dust.length - 1; i >= 0; i--) {
      const fragment = dust[i]
      fragment.life -= Math.max(0, delta)
      fragment.velocity.y -= delta * 3.4
      fragment.point.addScaledVector(fragment.velocity, delta)
      if (!showDust || fragment.life <= 0 || fragment.point.y < FLOOR || flakeCount >= 48) {
        dust.splice(i, 1)
        continue
      }
      flakePositions.setXYZ(flakeCount++, fragment.point.x, fragment.point.y, fragment.point.z)
    }
    flakeGeometry.setDrawRange(0, flakeCount)
    flakePositions.needsUpdate = true
    renderer.render(scene, camera)
  }

  function dispose() {
    observer.disconnect()
    for (const { mesh } of scraps.values()) {
      if (!mesh.parent) mesh.geometry.dispose()
    }
    scraps.clear()
    scene.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose()
        if (Array.isArray(object.material)) {
          for (const material of new Set(object.material)) material.dispose()
        } else object.material.dispose()
      }
    })
    tissue.dispose()
    oak.dispose()
    paint.dispose()
    contactTexture.dispose()
    for (const artwork of packages.values()) artwork.maps.forEach((map) => map.dispose())
    flakeGeometry.dispose()
    flakeMaterial.dispose()
    lighting.dispose()
    key.shadow.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
  return { canvas: renderer.domElement, render, dispose, grab, move, changeBrand }
}
