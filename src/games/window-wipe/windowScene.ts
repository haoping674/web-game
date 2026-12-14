import { adaptiveResolution } from '../../shared/immersive/adaptiveResolution'
import { bakeGlass, beadSprite, drawWater, layer, WIDTH } from './glassSurface'
import { drawTool, makeSqueegee } from './squeegee'
import {
  bladeEnd, bladeLiquid, bladeTips, clamp, cleaningFilm, FLOW_CELL, glassRunoff, slideBlade, stoppedStroke, turnBlade,
  type Blade, type Point, type StrokeSound,
} from './windowPhysics'

const HALF_BLADE = 74
export const SWEEPS = 6
type StrokeFeedback = StrokeSound & { edge: boolean }

function wipeQuad(ctx: CanvasRenderingContext2D, previous: Blade, blade: Blade): void {
  const a = bladeEnd(previous, -1)
  const b = bladeEnd(previous, 1)
  const c = bladeEnd(blade, 1)
  const d = bladeEnd(blade, -1)
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.lineTo(c.x, c.y)
  ctx.lineTo(d.x, d.y)
  ctx.closePath()
}

export function createWindowScene(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const visible = canvas.getContext('2d', { alpha: false })
  if (!visible) throw new Error('Canvas 2D unavailable')
  const dry = layer()
  const wet = layer()
  const coated = layer()
  const bead = beadSprite()
  const tool = makeSqueegee(HALF_BLADE)
  let height = 0
  let deviceWidth = 0
  let resolution = adaptiveResolution(1)
  let film = cleaningFilm(WIDTH, 1)
  let blade: Blade = { x: 0, y: 0, angle: 0, half: HALF_BLADE }
  let driver: Point = { x: 0, y: 0 }
  let flex: Point = { x: 0, y: 0 }
  let sliding = false
  const liquid = bladeLiquid()
  const tips = bladeTips()
  let runoff = glassRunoff(WIDTH, 1)
  let draining = false
  let active = false
  let front = 1
  let motion = true
  let speed = 0
  let edge = false
  let lastInput = 0
  let wetFade = 1
  let resting: Point | undefined

  function park(): void {
    resting = undefined
    blade = { x: WIDTH * 0.71, y: Math.min(height * 0.69, height - 124), angle: -0.24, half: HALF_BLADE }
  }

  function reset(): void {
    coated.ctx.globalCompositeOperation = 'copy'
    coated.ctx.drawImage(wet.canvas, 0, 0, WIDTH, height)
    film.wet()
    runoff.clear()
    liquid.clear()
    tips.clear()
    draining = false
    wetFade = motion ? 0.38 : 1
    active = false
    flex = { x: 0, y: 0 }
    sliding = false
    front = 1
    speed = 0
    edge = false
    park()
  }

  function resize(cssWidth: number, cssHeight: number): void {
    if (!cssWidth || !cssHeight) return
    const nextHeight = Math.round(WIDTH * cssHeight / cssWidth)
    const limit = Math.min(2, window.devicePixelRatio || 1, 1600 / cssWidth, 1600 / cssHeight)
    const width = Math.ceil(clamp(cssWidth * limit, 600, 1440))
    const pixels = Math.ceil(nextHeight * width / WIDTH)
    if (height !== nextHeight || dry.canvas.width !== width) {
      const oldHeight = height
      const oldFilm = film
      const oldRunoff = runoff
      // Keep only the previous alpha when the garden's crop changes.
      const old = oldHeight ? layer(width, pixels) : undefined
      old?.ctx.drawImage(coated.canvas, 0, 0, width, pixels)
      height = nextHeight
      film = cleaningFilm(WIDTH, height)
      runoff = glassRunoff(WIDTH, height)
      for (const target of [dry, wet, coated]) {
        target.canvas.width = width
        target.canvas.height = pixels
        target.ctx.setTransform(width / WIDTH, 0, 0, pixels / height, 0, 0)
      }
      bakeGlass(dry, wet, image, height, bead)
      if (old) {
        blade.y *= height / oldHeight
        if (!active) setRestingPosition()
        film.copyFrom(oldFilm)
        runoff.lip.set(oldRunoff.lip)
        oldRunoff.each((x, y, amount) => runoff.put({ x, y: y * height / oldHeight }, amount))
        draining = true
        coated.ctx.drawImage(old.canvas, 0, 0, WIDTH, height)
        coated.ctx.globalCompositeOperation = 'source-in'
      } else park()
      coated.ctx.drawImage(wet.canvas, 0, 0, WIDTH, height)
    }
    deviceWidth = cssWidth
    resolution = adaptiveResolution(limit)
    resizeVisible()
  }

  function resizeVisible(): void {
    const ratio = Math.max(0.35, deviceWidth * resolution.scale / WIDTH)
    canvas.width = Math.round(WIDTH * ratio)
    canvas.height = Math.round(height * ratio)
  }

  function deposit(point: Point, amount: number): void {
    runoff.put(point, amount)
    draining = true
  }

  function spill(side: number, amount: number): void {
    // Keep the outlets beyond the pickup cells. Otherwise a straight pass
    // recycles its own spill and dry strokes sound as wet as the first one.
    tips.feed(side, amount, bladeEnd({ ...blade, half: blade.half + FLOW_CELL * Math.SQRT2 }, side), deposit)
  }

  function start(point: Point, timestamp: number, vertical = false): void {
    active = true
    resting = undefined
    if (vertical) blade.angle = 0
    wetFade = 1
    blade.x = point.x
    blade.y = point.y
    driver = point
    flex = { x: 0, y: 0 }
    sliding = false
    lastInput = timestamp
    speed = 0
    edge = false
  }

  function move(point: Point, timestamp: number): StrokeFeedback {
    const x = clamp(point.x, -8, WIDTH + 8)
    const y = clamp(point.y, -8, height + 8)
    const dx = x - driver.x
    const dy = y - driver.y
    const distance = Math.hypot(dx, dy)
    if (distance < 0.05) return { ...stoppedStroke, edge: false }
    const elapsed = clamp((timestamp - lastInput) / 1000, 0.001, 0.12)
    speed = speed * 0.23 + clamp(distance / elapsed, 0, 2100) * 0.77
    lastInput = timestamp
    const from = driver
    driver = { x, y }
    const steps = Math.ceil(distance / 1.9)
    const stepDistance = distance / steps
    const direction = { x: dx / distance, y: dy / distance }
    let removed = 0
    let travel = 0
    let wetTravel = 0
    let work = 0
    let release = 0
    const { ctx } = coated
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    function collect(position: number, skimmed: number, px: number, py: number) {
      const coating = skimmed * 0.052
      const drop = runoff.takeAt(px, py)
      liquid.collect(position, coating + drop)
      removed += coating + Math.min(0.08, drop)
    }
    for (let i = 1; i <= steps; i++) {
      const target = {
        ...blade,
        x: from.x + dx * i / steps,
        y: from.y + dy * i / steps,
        angle: turnBlade(blade.angle, dx, dy, stepDistance),
      }
      // Read ahead of the lip so freshly wiped cells cannot inflate drag.
      const probe = film.probe({ ...target, x: blade.x + direction.x * 4.2, y: blade.y + direction.y * 4.2 }, runoff.sample)
      const contact = slideBlade({ ...blade, sliding }, target, direction, speed, probe.wetness, probe.coverage)
      sliding = contact.sliding
      work += contact.work
      release = Math.max(release, contact.release)
      flex = { x: target.x - contact.x, y: target.y - contact.y }
      const next = { ...target, x: contact.x, y: contact.y }
      const contactTravel = Math.hypot(next.x - blade.x, next.y - blade.y)
        + Math.abs(next.angle - blade.angle) * blade.half / 2
      if (contactTravel < 0.005) continue
      travel += contactTravel
      wetTravel += probe.wetness * contactTravel
      film.takeLiquid(next, collect, contactTravel)
      const normalTravel = -Math.sin(next.angle) * dx + Math.cos(next.angle) * dy
      if (Math.abs(normalTravel) > distance * 0.18) front = normalTravel > 0 ? -1 : 1
      wipeQuad(ctx, blade, next)
      blade = next
      // Shear is integrated by distance. Gravity runs once per frame, even
      // when a stationary finger is holding a tilted, loaded blade.
      liquid.advance(contactTravel / 650, 0, clamp(speed / 650, 0, 1.9), spill)
    }
    if (travel) {
      ctx.lineWidth = 5
      ctx.globalAlpha = 0.21
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.fill()
      ctx.lineWidth = 1.25
      ctx.stroke()
    }
    const first = bladeEnd(blade, -1)
    const last = bladeEnd(blade, 1)
    const touchesFrame = [first, last].some(end => end.x < 2 || end.x > WIDTH - 2 || end.y < 2 || end.y > height - 2)
    const bumped = touchesFrame && !edge
    edge = touchesFrame
    return {
      speed: travel / elapsed,
      wetness: travel ? wetTravel / travel : 0,
      water: travel ? clamp(removed / (travel * 0.45), 0, 1) : 0,
      friction: clamp(work / (distance * 4.4), 0, 1),
      slip: clamp(release / 12, 0, 1),
      edge: bumped,
    }
  }

  function end(): void {
    if (active) {
      liquid.release((side, amount) => deposit(bladeEnd(blade, side), amount))
      tips.pools.forEach((amount, i) => deposit(bladeEnd(blade, i === 0 ? -1 : 1), amount))
      tips.clear()
    }
    active = false
    sliding = false
    speed = 0
    setRestingPosition()
  }

  // Lift clear of the sill. Only the tool moves back into view, never the wipe.
  function setRestingPosition(): void {
    const sin = Math.sin(blade.angle)
    const cos = Math.cos(blade.angle)
    const w = Math.abs(cos) * HALF_BLADE + 10
    const h = Math.abs(sin) * HALF_BLADE + 10
    resting = {
      x: clamp(blade.x, Math.max(w, sin * 104 + 12), WIDTH - Math.max(w, -sin * 104 + 12)),
      y: clamp(blade.y, Math.max(h, -cos * 104 + 12), height - Math.max(h, cos * 104 + 12)),
    }
  }

  function tick(dt: number, now: number): boolean {
    if (draining || (active && now - lastInput < 90)) {
      if (resolution.observe(dt)) resizeVisible()
    }
    const seconds = Math.min(dt, 0.05)
    wetFade = Math.min(1, wetFade + seconds * 2.8)
    if (!active) {
      const recoil = motion ? Math.exp(-seconds * 27) : 0
      flex = { x: flex.x * recoil, y: flex.y * recoil }
      if (resting) {
        blade.x += (resting.x - blade.x) * (1 - recoil)
        blade.y += (resting.y - blade.y) * (1 - recoil)
        if (Math.hypot(resting.x - blade.x, resting.y - blade.y) < 0.1) resting = undefined
      }
    }
    // With reduced motion, keep beads wipeable at their contact points but
    // don't animate falling water or run an idle loop when the hand stops.
    if (!motion) return false
    const flowing = active && liquid.volume() > 0.12 &&
      (seconds === 0 || liquid.advance(seconds, Math.sin(blade.angle), 0, spill))
    if (seconds > 0 && draining) draining = runoff.advance(seconds)
    return draining || flowing || !!resting || wetFade < 1 || (!active && Math.hypot(flex.x, flex.y) > 0.05)
  }

  function draw(): void {
    if (!visible || !height) return
    visible.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / height, 0, 0)
    visible.drawImage(dry.canvas, 0, 0, WIDTH, height)
    visible.globalAlpha = wetFade
    visible.drawImage(coated.canvas, 0, 0, WIDTH, height)
    visible.globalAlpha = 1
    visible.lineCap = 'round'
    drawWater(visible, runoff, height, bead)
    drawTool(visible, tool, blade, liquid.profile, active, front, flex)
    tips.pools.forEach((amount, i) => {
      if (amount <= 0) return
      const side = i === 0 ? -1 : 1
      const point = bladeEnd({ ...blade, half: blade.half + 3 }, side)
      const r = Math.sqrt(amount) * 3.6
      visible.drawImage(bead, point.x - r, point.y - r, 2 * r, 2.3 * r)
    })
  }

  return {
    resize, reset, start, move, end, tick, draw,
    get clarity() { return film.clarity },
    drainSound() { return runoff.drainSound() },
    point(x: number, y: number, bounds: DOMRect): Point {
      return { x: WIDTH * (x - bounds.left) / bounds.width, y: height * (y - bounds.top) / bounds.height }
    },
    sweepPoint(row: number, progress: number): Point {
      return { x: HALF_BLADE + row * (WIDTH - 2 * HALF_BLADE) / (SWEEPS - 1), y: -5 + (height + 12) * progress }
    },
    setMotion(enabled: boolean): void {
      motion = enabled
      if (!enabled) wetFade = 1
    },
  }
}
