import { CanvasTexture, SRGBColorSpace } from 'three'

// Baked daylight and the soft shadow of leaves. The room takes the same two
// draw calls at rest and during a pull, with no extra lights or shadow maps.
export function wallTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 320
  const g = canvas.getContext('2d')!
  const light = g.createLinearGradient(94, 58, 519, 205)
  light.addColorStop(0, '#c5c8af')
  light.addColorStop(0.44, '#a3afa1')
  light.addColorStop(1, '#677e75')
  g.fillStyle = light
  g.fillRect(0, 0, canvas.width, canvas.height)

  const shadow = document.createElement('canvas')
  shadow.width = canvas.width
  shadow.height = canvas.height
  const s = shadow.getContext('2d')!
  s.fillStyle = '#fff5ca55'
  s.transform(1, 0.09, -0.54, 1, 120, -10)
  for (let x = 35; x < 420; x += 94) s.fillRect(x, -80, 80, 290)
  s.resetTransform()
  s.lineCap = 'round'
  for (const [x, y, length, slope] of [[134, 252, 198, 0.27], [87, 232, 206, 0.62], [504, 230, 123, -0.64]]) {
    s.strokeStyle = '#233e385c'
    s.lineWidth = 4
    s.beginPath()
    s.moveTo(x, y)
    s.quadraticCurveTo(x + length * slope * 0.16, y - length * 0.68, x + slope * length, y - length)
    s.stroke()
    for (let i = 0; i < 13; i++) {
      const t = (i + 1) / 14
      const side = i % 2 ? 1 : -1
      const size = 19 + 11 * Math.sin(i * 1.4 + x)
      const angle = -side * (0.32 + 0.41 * Math.cos(i * 2.6)) - 0.12
      const cx = x + slope * length * (0.32 * t + 0.68 * t * t) + side * size * Math.cos(angle)
      const cy = y - length * (1.36 * t - 0.36 * t * t) + side * size * Math.sin(angle)
      s.fillStyle = '#203b3475'
      s.beginPath()
      s.ellipse(cx, cy, size, size * 0.42, angle, 0, Math.PI * 2)
      s.fill()
    }
  }
  if ('filter' in g) {
    g.filter = 'blur(8px)'
    g.drawImage(shadow, 0, 0)
    g.filter = 'none'
  }
  const bounce = g.createLinearGradient(0, 142, 0, 194)
  bounce.addColorStop(0, '#60422500')
  bounce.addColorStop(1, '#53362580')
  g.fillStyle = bounce
  g.fillRect(0, 0, canvas.width, canvas.height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function deskTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 384
  const context = canvas.getContext('2d')!
  const pixels = context.createImageData(canvas.width, canvas.height)
  // Vary the grain along the board, with a little curl around knots.
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4
      const noise = Math.sin(x * 199.31 + y * 28.71) * 1.8
      const knot = Math.exp(-(((x - 193) / 48) ** 2 + ((y - 139) / 14) ** 2))
      const wavy = 2.6 * Math.sin(x * 0.019 + y * 0.041) + 1.6 * Math.sin(x * 0.013 + y * 0.14)
      const line = y + wavy + knot * 10 + 0.006 * x
      const grain = Math.sin(line * 0.87) ** 9 * 4.2 + Math.sin(line * 0.25) * 2.4
      const wide = Math.sin(line * 0.072) * 4.3 + Math.sin(line * 0.018) * 5
      const value = 166 + wide + grain + noise - 6 * knot
      pixels.data[i] = value + 28
      pixels.data[i + 1] = value - 4
      pixels.data[i + 2] = value - 33
      pixels.data[i + 3] = 255
    }
  }
  context.putImageData(pixels, 0, 0)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
