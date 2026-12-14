import { layer } from './glassSurface'
import { clamp, type Blade, type Point } from './windowPhysics'

// Render the rigid, brushed steel and moulded grip once at 2x. Keep the
// deforming rubber and liquid separate from the handle's transform.
export function makeSqueegee(half: number) {
  const { canvas, ctx } = layer((half + 6) * 4, 248)
  ctx.scale(2, 2)
  ctx.translate(half + 6, 11)
  function panel(x: number, y: number, w: number, h: number, radius: number, colors: string[], vertical = false) {
    const paint = ctx.createLinearGradient(x, y, x + (vertical ? 0 : w), y + (vertical ? h : 0))
    colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color))
    ctx.fillStyle = paint
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, radius)
    ctx.fill()
  }

  const steel = ['#34433f', '#d0d9d0', '#fbfff9', '#acbab4', '#738681', '#475e59', '#b9c3b9', '#344441']
  const green = ['#071d1c', '#29574e', '#538575', '#38695d', '#215246', '#123b36', '#062823', '#0f3730']
  const brass = ['#593d23', '#f7dc97', '#c89249', '#f7e2b5', '#98612c']
  panel(-13, 25, 26, 81, 11, green)
  panel(-10, 40, 20, 57, 8, ['#183932', '#396354', '#153f35', '#092823'])
  for (let y = 45; y < 94; y += 4) panel(-8, y, 16, 2.4, 1, ['#628576', '#315448', '#092722'], true)
  panel(-3.7, 98, 7.4, 5.8, 3, ['#031613', '#618976'], true)
  panel(-13, 27, 26, 6, 1.8, brass)
  panel(-14, 8, 28, 19, 3, steel)
  panel(-21, 2, 42, 19, 6, green)
  panel(-half, -5, half * 2, 15, 2, steel, true)
  panel(-half, 0, half * 2, 2, 0.3, ['#899b91', '#ffffff', '#d3ddd5', '#8c9c92', '#d1d6c8'])
  for (const side of [-1, 1]) {
    panel(side * (half - 1) - 2, -5, 4, 16, 1.5, ['#475450', '#0a201b', '#24322d'], true)
    panel(side * 12 - 2, 2, 4, 4, 2, ['#fffde0', '#3e534a'], true)
  }
  panel(-6, 9, 12, 11, 6, ['#0a2720', '#749387'], true)
  panel(-4.2, 10, 8.4, 8.4, 4, brass)
  panel(-2.7, 13.4, 5.4, 1.3, 0.6, ['#553819', '#654822'])
  return canvas
}

export function drawTool(
  ctx: CanvasRenderingContext2D, tool: HTMLCanvasElement, blade: Blade,
  profile: Readonly<Float64Array>, active: boolean, front: number, flex: Point,
) {
  const half = blade.half
  const along = flex.x * Math.cos(blade.angle) + flex.y * Math.sin(blade.angle)
  const across = -flex.x * Math.sin(blade.angle) + flex.y * Math.cos(blade.angle)
  ctx.save()
  ctx.translate(blade.x, blade.y)
  ctx.rotate(blade.angle)
  ctx.save()
  ctx.translate(along, across)
  ctx.shadowColor = active ? '#061910ab' : '#071b12ba'
  ctx.shadowBlur = active ? 3 : 8
  ctx.shadowOffsetY = active ? 2 : 6
  ctx.drawImage(tool, -half - 6, -11, tool.width / 2, tool.height / 2)
  ctx.restore()

  // The steel follows the hand while the flexible contact edge resists it.
  const bow = clamp(across * 0.85, -4, 4)
  ctx.fillStyle = '#111d1c'
  ctx.beginPath()
  ctx.moveTo(-half - 2 + along, across - 3)
  ctx.lineTo(-half - 2, -9)
  ctx.quadraticCurveTo(0, -10 - bow, half + 2, -9)
  ctx.lineTo(half + 2 + along, across - 3)
  ctx.fill()
  ctx.strokeStyle = '#61756d'
  ctx.lineWidth = 0.85
  ctx.beginPath()
  ctx.moveTo(-half, -7)
  ctx.quadraticCurveTo(0, -8 - bow, half, -7)
  ctx.stroke()

  if (active) {
    // Use all channels so the meniscus thickens precisely where water
    // collects, including at the lower end of a tilted blade.
    ctx.scale(1, front)
    const rim = ctx.createLinearGradient(0, -23, 0, -8)
    rim.addColorStop(0, '#dbf9ee55')
    rim.addColorStop(0.56, '#f6fff6d9')
    rim.addColorStop(1, '#81bebe99')
    ctx.fillStyle = rim
    ctx.strokeStyle = '#f6fff7db'
    ctx.lineWidth = 1.15
    ctx.beginPath()
    ctx.moveTo(-half - 2, -8)
    const step = half * 2 / (profile.length - 1)
    for (let i = 0; i < profile.length; i++) {
      const x = -half + i * step
      const depth = Math.min(15, Math.sqrt(profile[i]) * 4.1)
      ctx.quadraticCurveTo(x - step * 0.35, -8 - depth, x, -8 - depth)
    }
    ctx.lineTo(half + 2, -8)
    ctx.fill()
    ctx.stroke()
  }
  ctx.restore()
}
