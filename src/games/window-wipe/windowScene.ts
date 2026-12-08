import { adaptiveResolution } from '../../shared/immersive/adaptiveResolution'
import { bladeEnd, bladeLiquid, clamp, glassRunoff, turnBlade, cleaningFilm, type Blade, type Point } from './windowPhysics'

const WIDTH = 720
const HALF_BLADE = 60
const FILM_SCALE = 1.35
type Layer = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }
export type StrokeFeedback = { speed: number; wetness: number; edge: boolean }

function layer(): Layer {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D unavailable')
  return { canvas, ctx }
}

function sizeLayer(target: Layer, height: number): void {
  target.canvas.width = Math.ceil(WIDTH * FILM_SCALE)
  target.canvas.height = Math.ceil(height * FILM_SCALE)
  target.ctx.setTransform(FILM_SCALE, 0, 0, FILM_SCALE, 0, 0)
}

function randomSequence(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function makeBubble(): HTMLCanvasElement {
  const { canvas, ctx } = layer()
  canvas.width = canvas.height = 64
  ctx.ellipse(31, 31, 25, 28, 0, 0, Math.PI * 2)
  const water = ctx.createRadialGradient(23, 23, 0, 32, 29, 34)
  water.addColorStop(0, '#f6fff350')
  water.addColorStop(0.53, '#c6e1cb27')
  water.addColorStop(0.83, '#90a79f3d')
  water.addColorStop(1, '#dcefe195')
  ctx.fillStyle = water
  ctx.fill()
  ctx.lineWidth = 1.2
  ctx.strokeStyle = '#d6e8d07c'
  ctx.stroke()
  ctx.beginPath()
  ctx.ellipse(29, 30, 20, 22, 0, 1.1, 2.6)
  ctx.strokeStyle = '#dceacaa3'
  ctx.lineWidth = 2.5
  ctx.stroke()
  const shine = ctx.createRadialGradient(19, 15, 0, 21, 17, 11)
  shine.addColorStop(0, '#fffefaef')
  shine.addColorStop(0.27, '#fbfff9a6')
  shine.addColorStop(1, '#dcebdd00')
  ctx.fillStyle = shine
  ctx.fillRect(8, 5, 25, 24)
  return canvas
}

function cover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, height: number): void {
  const scale = Math.max(WIDTH / image.naturalWidth, height / image.naturalHeight)
  const width = image.naturalWidth * scale
  const scaledHeight = image.naturalHeight * scale
  ctx.drawImage(image, (WIDTH - width) / 2, (height - scaledHeight) / 2, width, scaledHeight)
}

function wipeQuad(ctx: CanvasRenderingContext2D, previous: Blade, blade: Blade, alpha: number): void {
  const a = bladeEnd(previous, -1)
  const b = bladeEnd(previous, 1)
  const c = bladeEnd(blade, 1)
  const d = bladeEnd(blade, -1)
  ctx.globalAlpha = alpha
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.lineTo(c.x, c.y)
  ctx.lineTo(d.x, d.y)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
}

function drawTool(ctx: CanvasRenderingContext2D, blade: Blade, load: number, ends: readonly [number, number], active: boolean, front: number): void {
  ctx.save()
  ctx.translate(blade.x, blade.y)
  ctx.rotate(blade.angle)
  ctx.shadowColor = '#10221895'
  ctx.shadowBlur = active ? 7 : 13
  ctx.shadowOffsetY = active ? 2 : 5
  const handle = ctx.createLinearGradient(-12, 0, 16, 0)
  handle.addColorStop(0, '#133c33')
  handle.addColorStop(0.3, '#426c5e')
  handle.addColorStop(0.58, '#25554a')
  handle.addColorStop(1, '#112d29')
  ctx.fillStyle = handle
  ctx.beginPath()
  ctx.roundRect(-10, 6, 20, 72, [4, 4, 9, 9])
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.strokeStyle = '#aad0b64a'
  ctx.lineWidth = 1
  for (let y = 38; y < 64; y += 4) {
    ctx.beginPath()
    ctx.moveTo(-5, y)
    ctx.lineTo(4, y)
    ctx.stroke()
  }
  ctx.fillStyle = '#233e38'
  ctx.beginPath()
  ctx.roundRect(-15, 4, 30, 17, 6)
  ctx.fill()
  ctx.fillStyle = '#aebdb4'
  ctx.beginPath()
  ctx.arc(0, 13, 2.4, 0, Math.PI * 2)
  ctx.fill()
  const rail = ctx.createLinearGradient(0, -4, 0, 10)
  rail.addColorStop(0, '#e1e7d5')
  rail.addColorStop(0.24, '#9daea4')
  rail.addColorStop(0.58, '#52655f')
  rail.addColorStop(0.72, '#b0bdb5')
  rail.addColorStop(1, '#4a5854')
  ctx.fillStyle = rail
  ctx.beginPath()
  ctx.roundRect(-blade.half - 1, -4, (blade.half + 1) * 2, 13, 2.5)
  ctx.fill()
  ctx.fillStyle = '#1c2826'
  ctx.beginPath()
  ctx.moveTo(-blade.half, -5)
  ctx.quadraticCurveTo(0, -8 - load * 2, blade.half, -5)
  ctx.lineTo(blade.half, 0)
  ctx.lineTo(-blade.half, 0)
  ctx.fill()
  if (load > 0.06) {
    ctx.save()
    ctx.scale(1, front)
    const left = Math.min(7, ends[0] * 1.3)
    const right = Math.min(7, ends[1] * 1.3)
    const rim = ctx.createLinearGradient(0, -14, 0, -4)
    rim.addColorStop(0, '#fcfff41a')
    rim.addColorStop(0.52, '#edf9e7cc')
    rim.addColorStop(1, '#a5c9b880')
    ctx.fillStyle = rim
    ctx.beginPath()
    ctx.moveTo(-blade.half - 2, -5)
    ctx.bezierCurveTo(-blade.half - 4, -8 - left, -blade.half + 11, -7 - left, -blade.half + 18, -7)
    ctx.quadraticCurveTo(0, -8 - load * 2, blade.half - 14, -7)
    ctx.bezierCurveTo(blade.half - 6, -8 - right, blade.half + 5, -7 - right, blade.half + 2, -5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
}

export function createWindowScene(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const visible = canvas.getContext('2d', { alpha: false })
  if (!visible) throw new Error('Canvas 2D unavailable')
  const dry = layer()
  const wet = layer()
  const mask = layer()
  const coated = layer()
  const sprite = makeBubble()
  let height = 0
  let ratio = 1
  let deviceWidth = 0
  let resolution = adaptiveResolution(1)
  let film = cleaningFilm(WIDTH, 1)
  let blade: Blade = { x: 0, y: 0, angle: 0, half: HALF_BLADE }
  const liquid = bladeLiquid()
  let runoff = glassRunoff(WIDTH, 1)
  let draining = false
  let layerDirty = true
  let active = false
  let front = 1
  let motion = true
  let load = 0
  let speed = 0
  let edge = false
  let lastInput = 0
  let wetCount = 0
  let wetFade = 1

  function bakeGlass(): void {
    const { ctx } = wet
    cover(dry.ctx, image, height)
    ctx.save()
    ctx.filter = 'blur(3.8px) saturate(0.84)'
    // Overscan the filtered image so the edges of the glass remain opaque.
    ctx.translate(-12, -12)
    ctx.scale((WIDTH + 24) / WIDTH, (height + 24) / height)
    cover(ctx, image, height)
    ctx.restore()
    const haze = ctx.createLinearGradient(0, 0, WIDTH, height)
    haze.addColorStop(0, '#e8f1df85')
    haze.addColorStop(0.45, '#c2d6c066')
    haze.addColorStop(1, '#8dada773')
    ctx.fillStyle = haze
    ctx.fillRect(0, 0, WIDTH, height)

    const rng = randomSequence(26419 + wetCount)
    for (let i = 0; i < height / 6; i++) {
      const x = rng() * WIDTH
      const y = rng() * height
      const length = 6 + rng() ** 1.7 * 48
      const glint = ctx.createLinearGradient(0, y, 0, y + length)
      glint.addColorStop(0, '#e5f9ec00')
      glint.addColorStop(0.8, '#e5f9ec32')
      glint.addColorStop(1, '#4b665a31')
      ctx.strokeStyle = glint
      ctx.lineWidth = 0.45 + rng() * 1.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.quadraticCurveTo(x + rng() * 3.7 - 2, y + length * 0.63, x + rng() * 3.5 - 1.5, y + length)
      ctx.stroke()
    }
    for (let i = 0; i < height * 1.65; i++) {
      const x = rng() * WIDTH
      const y = rng() * height
      const radius = 0.45 + rng() ** 4.8 * 3.5
      const tall = 0.84 + rng() * 0.68
      ctx.globalAlpha = 0.42 + rng() * 0.55
      ctx.drawImage(sprite, x - radius, y - radius * tall, radius * 2, radius * 2 * tall)
    }
    ctx.globalAlpha = 1
  }

  function rebuildMask(oldMask: HTMLCanvasElement | undefined): void {
    mask.ctx.fillStyle = '#000'
    if (oldMask) mask.ctx.drawImage(oldMask, 0, 0, WIDTH, height)
    else mask.ctx.fillRect(0, 0, WIDTH, height)
    layerDirty = true
  }

  function reset(): void {
    wetCount++
    bakeGlass()
    mask.ctx.clearRect(0, 0, WIDTH, height)
    rebuildMask(undefined)
    film.wet()
    runoff.clear()
    liquid.clear()
    draining = false
    wetFade = motion ? 0.38 : 1
    active = false
    front = 1
    load = 0
    speed = 0
    edge = false
    blade = { x: WIDTH * 0.73, y: height * 0.76, angle: -0.22, half: HALF_BLADE }
  }

  function resize(cssWidth: number, cssHeight: number): void {
    if (!cssWidth || !cssHeight) return
    const nextHeight = Math.round(WIDTH * cssHeight / cssWidth)
    if (height !== nextHeight) {
      let previousMask: HTMLCanvasElement | undefined
      if (height) {
        const snapshot = layer()
        snapshot.canvas.width = mask.canvas.width
        snapshot.canvas.height = mask.canvas.height
        snapshot.ctx.drawImage(mask.canvas, 0, 0)
        previousMask = snapshot.canvas
        blade.y *= nextHeight / height
        liquid.clear()
      }
      const previousFilm = film
      height = nextHeight
      film = cleaningFilm(WIDTH, height)
      const previousRunoff = runoff
      runoff = glassRunoff(WIDTH, height)
      if (previousMask) previousRunoff.each((x, y, mass) => runoff.put({ x, y: y * height / (previousMask.height / FILM_SCALE) }, mass))
      if (previousMask) film.copyFrom(previousFilm)
      for (const target of [dry, wet, mask, coated]) sizeLayer(target, height)
      bakeGlass()
      rebuildMask(previousMask)
      if (!previousMask) blade = { x: WIDTH * 0.73, y: height * 0.76, angle: -0.22, half: HALF_BLADE }
    }
    if (deviceWidth !== cssWidth) {
      deviceWidth = cssWidth
      resolution = adaptiveResolution(Math.min(1.75, window.devicePixelRatio || 1, 1600 / cssWidth))
    }
    resizeVisible()
  }

  function resizeVisible(): void {
    ratio = Math.max(0.35, deviceWidth * resolution.scale / WIDTH)
    canvas.width = Math.round(WIDTH * ratio)
    canvas.height = Math.round(height * ratio)
  }

  function deposit(at: Blade, side: number, amount: number): void {
    runoff.put(bladeEnd({ ...at, half: at.half + 2.4 }, side), amount)
    draining = true
  }

  function start(point: Point, timestamp: number): void {
    active = true
    wetFade = 1
    blade.x = point.x
    blade.y = point.y
    lastInput = timestamp
    speed = 0
    load = 0
    edge = false
  }

  function move(point: Point, timestamp: number): StrokeFeedback {
    const x = clamp(point.x, -8, WIDTH + 8)
    const y = clamp(point.y, -8, height + 8)
    const dx = x - blade.x
    const dy = y - blade.y
    const distance = Math.hypot(dx, dy)
    if (distance < 0.45) return { speed, wetness: load, edge: false }
    const elapsed = clamp((timestamp - lastInput) / 1000, 0.006, 0.12)
    speed = speed * 0.23 + clamp(distance / elapsed, 0, 2100) * 0.77
    lastInput = timestamp
    const from = blade
    const steps = Math.ceil(distance / 3.4)
    let removed = 0
    mask.ctx.save()
    mask.ctx.globalCompositeOperation = 'destination-out'
    mask.ctx.lineWidth = 1.3
    mask.ctx.lineJoin = 'round'
    for (let i = 1; i <= steps; i++) {
      const next = {
        ...blade,
        x: from.x + dx * i / steps,
        y: from.y + dy * i / steps,
        angle: turnBlade(blade.angle, dx, dy, distance / steps),
      }
      const liquidOnBlade = film.takeLiquid(next, (position, skimmed) => {
        const at = bladeEnd(next, position * 2 - 1)
        liquid.collect(position, skimmed * (distance / steps) * 0.033 + runoff.take(at))
      })
      const normalTravel = -Math.sin(next.angle) * dx + Math.cos(next.angle) * dy
      if (Math.abs(normalTravel) > distance * 0.18) front = normalTravel > 0 ? -1 : 1
      removed += liquidOnBlade
      // The ribbing on the rubber leaves two finer tracks outside the main pass.
      if (liquidOnBlade > 0.12) {
        wipeQuad(mask.ctx, { ...blade, half: blade.half + 2.3 }, { ...next, half: next.half + 2.3 }, 0.20)
      }
      const gripLoss = clamp((speed - 470) / 270, 0, 4)
      wipeQuad(mask.ctx, { ...blade, half: blade.half - gripLoss }, { ...next, half: next.half - gripLoss }, 1)
      liquid.advance((distance / steps) / 650, 0, clamp(speed / 650, 0.15, 1.9),
        (side, amount) => deposit(next, side, amount))
      blade = next
    }
    mask.ctx.restore()
    layerDirty = true
    const first = bladeEnd(blade, -1)
    const last = bladeEnd(blade, 1)
    const touchesFrame = [first, last].some(end => end.x < 2 || end.x > WIDTH - 2 || end.y < 2 || end.y > height - 2)
    const bumped = touchesFrame && !edge
    edge = touchesFrame
    load = load * 0.44 + removed / steps * 0.56
    return { speed, wetness: load, edge: bumped }
  }

  function end(): void {
    if (active) liquid.release((side, amount) => deposit(blade, side, amount))
    active = false
    speed = 0
  }

  function tick(dt: number, now: number): boolean {
    if (draining || (active && now - lastInput < 90)) {
      if (resolution.observe(dt)) resizeVisible()
    }
    const seconds = Math.min(dt, 0.038)
    wetFade = Math.min(1, wetFade + seconds * 2.8)
    load *= Math.exp(-seconds * 4.2)
    if (active && liquid.volume() > 0.12) {
      const pushing = Math.max(0, 1 - (now - lastInput) / 100) * clamp(speed / 1100, 0, 1.2)
      liquid.advance(seconds, Math.sin(blade.angle), pushing, (side, amount) => deposit(blade, side, amount))
    }
    if (seconds > 0 && draining) draining = runoff.advance(seconds)
    return draining || load > 0.016 || wetFade < 1
  }

  function draw(): void {
    if (!visible || !height) return
    if (layerDirty) {
      coated.ctx.globalCompositeOperation = 'copy'
      coated.ctx.drawImage(wet.canvas, 0, 0, WIDTH, height)
      coated.ctx.globalCompositeOperation = 'destination-in'
      coated.ctx.drawImage(mask.canvas, 0, 0, WIDTH, height)
      layerDirty = false
    }
    visible.setTransform(ratio, 0, 0, ratio, 0, 0)
    visible.drawImage(dry.canvas, 0, 0, WIDTH, height)
    visible.globalAlpha = wetFade
    visible.drawImage(coated.canvas, 0, 0, WIDTH, height)
    visible.globalAlpha = 1
    visible.lineCap = 'round'
    runoff.each((x, y, amount, below) => {
      const thickness = Math.min(7, Math.sqrt(amount) * 2.5)
      visible.lineWidth = thickness
      visible.strokeStyle = `rgba(207,232,212,${clamp(0.16 + amount * 0.08, 0, 0.8)})`
      visible.beginPath()
      visible.moveTo(x, y - 2.3)
      visible.lineTo(x, y + (below > 0 ? 4.2 : 1.4))
      visible.stroke()
      if (amount > 0.65) {
        visible.lineWidth = Math.min(1.3, thickness * 0.3)
        visible.strokeStyle = '#fcfff3ae'
        visible.beginPath()
        visible.moveTo(x - thickness * 0.25, y - 1.9)
        visible.lineTo(x - thickness * 0.25, y + 2.9)
        visible.stroke()
      }
    })
    const channelWidth = WIDTH / runoff.lip.length
    for (let i = 0; i < runoff.lip.length; i++) {
      if (runoff.lip[i] <= 0) continue
      visible.globalAlpha = Math.min(0.8, runoff.lip[i] * 0.22)
      visible.fillStyle = '#d2ecd7'
      visible.fillRect(i * channelWidth, height - 2.5, channelWidth, 1.8)
    }
    visible.globalAlpha = 1
    drawTool(visible, blade, Math.max(load, Math.min(1, liquid.volume() / 6)),
      [liquid.height(-1), liquid.height(1)], active, front)
  }

  return {
    resize, reset, start, move, end, tick, draw,
    point(x: number, y: number, bounds: DOMRect): Point {
      return { x: WIDTH * (x - bounds.left) / bounds.width, y: height * (y - bounds.top) / bounds.height }
    },
    automaticSweep(row: number, time: number): number {
      const x = HALF_BLADE + row * HALF_BLADE * 1.75
      start({ x, y: 2 }, time)
      let wetness = 0
      const steps = Math.ceil(height / 18)
      for (let i = 1; i <= steps; i++) wetness += move({ x, y: height * i / steps }, time + i * 32).wetness
      end()
      return wetness / steps
    },
    setMotion(enabled: boolean): void {
      motion = enabled
      if (!enabled) {
        wetFade = 1
      }
    },
  }
}
