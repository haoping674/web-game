import { clamp, FLOW_CELL, type glassRunoff } from './windowPhysics'

export const WIDTH = 720
export type Layer = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }

export function layer(width = 1, height = 1): Layer {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D unavailable')
  return { canvas, ctx }
}

function randomSequence(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// A dark contact edge, bright lower caustic and reflected sky stay in the
// same light direction even when the moving drop stretches under gravity.
export function beadSprite(foam = false): HTMLCanvasElement {
  const { canvas, ctx } = layer(64, 64)
  const rim = ctx.createRadialGradient(31, 29, 2, 32, 32, 30)
  rim.addColorStop(0, foam ? '#ffffff18' : '#1b483d14')
  rim.addColorStop(0.68, foam ? '#dafff735' : '#2a514864')
  rim.addColorStop(0.85, foam ? '#edfffb97' : '#0a271f9c')
  rim.addColorStop(0.92, foam ? '#faffffbb' : '#e2fff290')
  rim.addColorStop(1, '#b8d1ce00')
  ctx.fillStyle = rim
  ctx.fillRect(0, 0, 64, 64)
  const light = ctx.createRadialGradient(36, 49, 1, 36, 49, 22)
  light.addColorStop(0, '#ffffede6')
  light.addColorStop(0.48, '#f3ffdba3')
  light.addColorStop(1, '#d7fff700')
  ctx.beginPath()
  ctx.arc(32, 32, 26, 0, Math.PI * 2)
  ctx.fillStyle = light
  ctx.fill()
  ctx.strokeStyle = '#f9ffffee'
  ctx.lineWidth = foam ? 3 : 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(33, 34, 21, 3.78, 4.46)
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(39, 13, 2, 0, Math.PI * 2)
  ctx.fill()
  return canvas
}

// Bake the two optical surfaces on resize only. Smaller intermediate images
// give a soft, consistent defocus without relying on canvas.filter on Safari.
export function bakeGlass(dry: Layer, wet: Layer, image: HTMLImageElement, height: number, bead: HTMLCanvasElement) {
  const scale = Math.max(WIDTH / image.naturalWidth, height / image.naturalHeight)
  const w = image.naturalWidth * scale
  const h = image.naturalHeight * scale
  dry.ctx.drawImage(image, (WIDTH - w) / 2, (height - h) / 2, w, h)
  const { ctx } = wet
  const blur = layer(68, Math.max(1, Math.round(height * 68 / WIDTH)))
  blur.ctx.imageSmoothingQuality = 'high'
  blur.ctx.drawImage(dry.canvas, 0, 0, blur.canvas.width, blur.canvas.height)
  ctx.drawImage(blur.canvas, 0, 0, WIDTH, height)
  const haze = ctx.createLinearGradient(0, 0, WIDTH * 0.8, height)
  haze.addColorStop(0, '#f5fff1a1')
  haze.addColorStop(0.42, '#cfebe48a')
  haze.addColorStop(0.74, '#abd1c96e')
  haze.addColorStop(1, '#97c2c281')
  ctx.fillStyle = haze
  ctx.fillRect(0, 0, WIDTH, height)
  const rng = randomSequence(26419)
  const foam = beadSprite(true)
  // Overlapping fan-shaped patches left by the spray, dense at the edges.
  for (let i = 0; i < height / 35; i++) {
    const x = rng() * WIDTH
    const y = rng() * height
    const r = 50 + rng() * 125
    const ring = ctx.createRadialGradient(x, y, 0, x, y, r)
    ring.addColorStop(0, '#efffff00')
    ring.addColorStop(0.68, '#e1fff612')
    ring.addColorStop(0.88, '#ffffff29')
    ring.addColorStop(1, '#f0fffa00')
    ctx.fillStyle = ring
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    const start = rng() * 2 * Math.PI
    for (let j = 0; j < 74; j++) {
      const angle = start + rng() * 2.8
      const radius = r * (0.88 + (rng() - 0.5) * 0.32)
      const size = 1.4 + rng() ** 3 * 7
      ctx.drawImage(foam, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, size, size)
    }
  }
  for (let i = 0; i < height * 1.32; i++) {
    const x = rng() * WIDTH
    const y = rng() * height
    const r = 0.7 + rng() ** 6 * 7.5
    const ry = r * (0.86 + rng() * 0.52)
    if (r > 5 && rng() < 0.43) {
      const length = r * (2 + rng() * 14)
      const streak = ctx.createLinearGradient(0, y - length, 0, y)
      streak.addColorStop(0, '#d2eceb00')
      streak.addColorStop(0.8, '#47665e36')
      streak.addColorStop(1, '#f6fffe60')
      ctx.lineWidth = r * 0.68
      ctx.strokeStyle = streak
      ctx.beginPath()
      ctx.moveTo(x + rng() * 5 - 2.5, y - length)
      ctx.quadraticCurveTo(x + rng() * 5 - 2.5, y - length * 0.5, x, y)
      ctx.stroke()
    }
    if (r > 5.8) {
      // The thickest drops act as tiny convex lenses. Sample a wider,
      // inverted patch of the actual courtyard behind each one.
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(-1, -1)
      ctx.beginPath()
      ctx.ellipse(0, 0, r * 0.81, ry * 0.81, 0, 0, Math.PI * 2)
      ctx.clip()
      ctx.globalAlpha = 0.66
      ctx.drawImage(blur.canvas, (x - r * 7) / WIDTH * blur.canvas.width,
        (y - ry * 7) / height * blur.canvas.height, r * 14 / WIDTH * blur.canvas.width,
        ry * 14 / height * blur.canvas.height, -r, -ry, r * 2, ry * 2)
      ctx.restore()
    }
    ctx.globalAlpha = 0.5 + rng() * 0.48
    ctx.drawImage(bead, x - r, y - ry, r * 2, ry * 2)
    ctx.globalAlpha = 1
  }
}

export function drawWater(ctx: CanvasRenderingContext2D, runoff: ReturnType<typeof glassRunoff>, height: number, bead: HTMLCanvasElement) {
  // Batch the fine, rewipable trails into one draw call.
  ctx.beginPath()
  runoff.each((x, y, mass, below, travel) => {
    if (mass < 0.15 || below > 0 || travel > 0) {
      const bend = Math.sin(x * 0.38 + y * 0.066) * 0.85
      ctx.moveTo(x + bend, y - (travel || 3))
      ctx.lineTo(x + (below ? bend : 0), y + (below ? 4 : 0.5))
    }
    if (mass < 0.15) return
    const r = Math.min(8.5, Math.sqrt(mass) * 2.8 + 0.75)
    const ry = r * (1 + (travel ? Math.min(0.62, mass * 0.085) : 0.08))
    ctx.drawImage(bead, x - r, y - ry, r * 2, ry * 2)
  })
  ctx.strokeStyle = '#e5fff640'
  ctx.lineWidth = 1.1
  ctx.stroke()
  ctx.beginPath()
  for (let i = 0; i < runoff.lip.length; i++) {
    const amount = runoff.lip[i]
    if (!amount) continue
    const x = i * FLOW_CELL
    const r = clamp(Math.sqrt(amount) * 1.15, 0.5, 5)
    ctx.moveTo(x, height)
    ctx.quadraticCurveTo(x + FLOW_CELL / 2, height - r * 2, x + FLOW_CELL, height)
  }
  ctx.fillStyle = '#d6f4ef9c'
  ctx.fill()
}
