import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { translate } from '../../app/translate'
import { useGameActivity } from '../../hooks/useGameActivity'
import { recordShapeResult, type GameProgress } from '../../shared/storage/appStorage'
import { distance, scoreShape, SHAPES, type ShapeId, type ShapeResult, type Point } from './model'
import '../second-sense/second-sense.css'
import './shape-sense.css'

const WIDTH = 720
const HEIGHT = 540
const MAX_POINTS = 4096
const STROKE_COLOR = '#52664f'
const REFERENCE_COLOR = '#a54e2e'

type Stroke = { pointerId: number; bounds: DOMRect; points: Point[] }
type Round =
  | { phase: 'ready' | 'drawing' | 'incomplete' | 'cancelled' }
  | { phase: 'result'; result: ShapeResult; newBest: boolean }

function pointOnBoard(event: { clientX: number; clientY: number }, bounds: DOMRect): Point {
  return {
    x: (event.clientX - bounds.left) * WIDTH / bounds.width,
    y: (event.clientY - bounds.top) * HEIGHT / bounds.height,
  }
}

function drawSegment(canvas: HTMLCanvasElement, from: Point, to: Point) {
  const context = canvas.getContext('2d')
  if (!context) return
  context.strokeStyle = STROKE_COLOR
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.lineWidth = 5
  context.beginPath()
  context.moveTo(from.x, from.y)
  context.lineTo(to.x, to.y)
  context.stroke()
}

function clearBoard(canvas: HTMLCanvasElement | null) {
  canvas?.getContext('2d')?.clearRect(0, 0, WIDTH, HEIGHT)
}

export default function ShapeSenseGame({ progress, onProgressChange, platformSettingsOpen = false }: {
  progress: GameProgress
  onProgressChange: () => void
  platformSettingsOpen?: boolean
}) {
  const board = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<Stroke | null>(null)
  const [round, setRound] = useState<Round>({ phase: 'ready' })
  const [shape, setShape] = useState<ShapeId>('circle')
  const [sessionBests, setSessionBests] = useState<Partial<Record<ShapeId, number>>>({})
  const persisted = progress.shapeBestScores?.[shape]
  const sessionBest = sessionBests[shape]
  const best = persisted === undefined ? sessionBest : Math.max(persisted, sessionBest ?? 0)
  useGameActivity(round.phase === 'drawing')

  const cancelDrawing = useCallback(() => {
    const current = stroke.current
    if (!current) return
    stroke.current = null
    const canvas = board.current
    if (canvas?.hasPointerCapture(current.pointerId)) canvas.releasePointerCapture(current.pointerId)
    clearBoard(canvas)
    setRound({ phase: 'cancelled' })
  }, [])

  useEffect(() => {
    if (platformSettingsOpen) cancelDrawing()
  }, [platformSettingsOpen, cancelDrawing])

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) cancelDrawing() }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) cancelDrawing()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', cancelDrawing)
    window.addEventListener('resize', cancelDrawing)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('orchard-arcade:settings-open', cancelDrawing)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', cancelDrawing)
      window.removeEventListener('resize', cancelDrawing)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('orchard-arcade:settings-open', cancelDrawing)
    }
  }, [cancelDrawing])

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || event.isPrimary === false || stroke.current || platformSettingsOpen) return
    const canvas = event.currentTarget
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    canvas.setPointerCapture(event.pointerId)
    clearBoard(canvas)
    stroke.current = { pointerId: event.pointerId, bounds, points: [pointOnBoard(event, bounds)] }
    setRound({ phase: 'drawing' })
  }

  function append(event: PointerEvent<HTMLCanvasElement>) {
    const current = stroke.current
    if (!current || current.pointerId !== event.pointerId) return
    const coalesced = event.nativeEvent.getCoalescedEvents?.()
    for (const sample of coalesced?.length ? coalesced : [event]) {
      const point = pointOnBoard(sample, current.bounds)
      if (point.x < 0 || point.x > WIDTH || point.y < 0 || point.y > HEIGHT || current.points.length >= MAX_POINTS) {
        cancelDrawing()
        return
      }
      const last = current.points[current.points.length - 1]
      if (distance(last, point) < 1.5) continue
      current.points.push(point)
      drawSegment(event.currentTarget, last, point)
    }
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (stroke.current?.pointerId !== event.pointerId) return
    append(event)
    const current = stroke.current
    if (!current) return
    stroke.current = null
    const result = scoreShape(current.points, shape)
    if (!result) {
      setRound({ phase: 'incomplete' })
      return
    }

    const context = event.currentTarget.getContext('2d')
    if (context) {
      context.save()
      context.strokeStyle = REFERENCE_COLOR
      context.lineWidth = 3
      context.setLineDash([12, 8])
      context.beginPath()
      if (Array.isArray(result.reference)) {
        const [first, ...rest] = result.reference
        context.moveTo(first.x, first.y)
        for (const vertex of rest) context.lineTo(vertex.x, vertex.y)
        context.closePath()
      } else {
        const { x, y, radius } = result.reference
        context.arc(x, y, radius, 0, 2 * Math.PI)
      }
      context.stroke()
      context.restore()
    }

    const saved = recordShapeResult(shape, result.score)
    setSessionBests((currentBests) => ({
      ...currentBests, [shape]: Math.max(best ?? 0, saved),
    }))
    setRound({ phase: 'result', result, newBest: result.score > (best ?? -1) && result.score >= saved })
    onProgressChange()
  }

  function reset() {
    clearBoard(board.current)
    setRound({ phase: 'ready' })
  }

  const outcome = round.phase === 'result' ? round : null
  const shapeLabel = translate(SHAPES.find(({ id }) => id === shape)!.label)

  return (
    <section className="second-sense shape-sense" aria-labelledby="shape-title">
      <header className="sense-heading">
        <div>
          <h1 id="shape-title">{translate('畫圖形挑戰')}</h1>
          <p className="shape-intro" id="shape-instructions">{translate('選一種圖形，用滑鼠或手指一筆畫完，放開就評分。')}</p>
        </div>
      </header>
      <div className="sense-targets shape-options" role="group" aria-label={translate('選擇圖形')}>
        {SHAPES.map(({ id, label, symbol }) => (
          <button key={id} type="button" aria-pressed={shape === id}
            disabled={round.phase === 'drawing' || platformSettingsOpen}
            onClick={() => {
              if (shape === id) return
              setShape(id)
              reset()
            }}>
            <span aria-hidden="true">{symbol}</span>{translate(label)}
          </button>
        ))}
      </div>
      <div className="sense-layout">
        <div className="sense-play shape-play">
          <div className="shape-stage">
            <canvas ref={board} className="shape-board" width={WIDTH} height={HEIGHT}
              aria-label={translate('畫圖區')} aria-describedby="shape-instructions"
              onPointerDown={start} onPointerMove={append} onPointerUp={finish}
              onPointerCancel={(event) => { if (event.pointerId === stroke.current?.pointerId) cancelDrawing() }}
              onLostPointerCapture={(event) => { if (event.pointerId === stroke.current?.pointerId) cancelDrawing() }}>
              {translate('此瀏覽器無法顯示畫圖區。')}
            </canvas>
          </div>
          <div className="sense-result shape-result">
            <div role="status">
              {outcome ? (
                <p className="shape-score">
                  <span className="shape-note">{translate('本次得分')}</span>
                  <span className="shape-score-value"><strong>{outcome.result.score.toFixed(2)}</strong> / 100</span>
                  {outcome.newBest ? <span className="shape-new-best">{translate('新紀錄')}</span> : null}
                </p>
              ) : (
                <p className="shape-note">{translate(round.phase === 'incomplete' ? '請沿著圖形的外框畫一整圈，並讓終點靠近起點。'
                  : round.phase === 'cancelled' ? '這筆已取消，請在畫圖區內再畫一次。' : '讓終點回到起點。')}</p>
              )}
            </div>
            <button type="button" className="shape-reset" onClick={reset}
              disabled={round.phase === 'ready' || round.phase === 'drawing' || platformSettingsOpen}>{translate('重畫')}</button>
            {outcome ? (
              <ul className="shape-legend">
                <li><span className="shape-legend-stroke" aria-hidden="true" />{translate('你的筆跡（實線）')}</li>
                <li><span className="shape-legend-reference" aria-hidden="true" />{translate('參考圖形（虛線）')}</li>
              </ul>
            ) : null}
          </div>
        </div>
        <aside className="sense-sidebar">
          <div className="sense-record">
            <h2>{translate('{shape}最高分').replace('{shape}', shapeLabel)}</h2>
            <strong className="sense-best-number">{best?.toFixed(2) ?? '—'}<small>/ 100</small></strong>
          </div>
        </aside>
      </div>
    </section>
  )
}
