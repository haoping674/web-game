import { SceneResetButton } from '../../shared/components/SceneResetButton'
import { useEffect, useRef, useState } from 'react'
import { useGameActivity } from '../../hooks/useGameActivity'
import type { GlobalSettings } from '../../shared/storage/appStorage'
import { createWindowAudio } from './windowAudio'
import { clamp, stoppedStroke, type Point } from './windowPhysics'
import { createWindowScene, SWEEPS } from './windowScene'
import './window-wipe.css'

type Controls = {
  spray: () => void
  sweep: () => void
  syncSettings: () => void
}

const garden = `${import.meta.env.BASE_URL}window-wipe/courtyard.webp`

export default function WindowWipeGame({ globalSettings, platformSettingsOpen }: {
  globalSettings: GlobalSettings
  platformSettingsOpen: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const controls = useRef<Controls>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [holding, setHolding] = useState(false)
  const [message, setMessage] = useState('')
  const config = useRef({ globalSettings, platformSettingsOpen })
  useGameActivity(holding)

  useEffect(() => {
    config.current = { globalSettings, platformSettingsOpen }
    controls.current?.syncSettings()
  }, [globalSettings, platformSettingsOpen])

  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    const backdrop = new Image()
    let cleanup: (() => void) | undefined
    backdrop.onload = () => {
      try {
        cleanup = setup(surface, backdrop, () => config.current, controls, setHolding)
        setLoaded(true)
      } catch {
        setFailed(true)
      }
    }
    backdrop.onerror = () => setFailed(true)
    backdrop.src = garden
    return () => {
      backdrop.onload = null
      backdrop.onerror = null
      cleanup?.()
    }
  }, [attempt])

  function spray(): void {
    controls.current?.spray()
    setMessage('已重新塗上清潔液。')
  }

  function sweep(): void {
    controls.current?.sweep()
    setMessage(previous => previous === '已刮出一條清楚的窗景。' ? '又刮乾淨一條。' : '已刮出一條清楚的窗景。')
  }

  return (
    <section className="window-game" aria-labelledby="window-title">
      <header className="window-heading">
        <div><p className="eyebrow">解解壓</p><h1 id="window-title">把玻璃刮乾淨</h1></div>
      </header>
      <p className="window-instructions" id="window-help">拖曳刮刀，或輕點玻璃往下刮一條。</p>
      <div className="window-frame">
        <div className="window-pane" data-holding={holding}>
          <canvas ref={canvas} role="button" tabIndex={loaded ? 0 : -1} aria-label="刮玻璃"
            aria-disabled={!loaded} aria-describedby="window-help window-keys"
            onClick={event => { if (loaded && !platformSettingsOpen && event.detail === 0) sweep() }}
            onKeyDown={event => {
              if (!loaded || platformSettingsOpen) return
              if (event.key === ' ') event.preventDefault()
              if (event.key === 'Enter' && !event.repeat) sweep()
            }}
            onKeyUp={event => {
              if (loaded && !platformSettingsOpen && event.key === ' ') sweep()
            }} />
          <span className="window-status" id="window-keys">按空白鍵或 Enter 從左到右逐條刮。</span>
          {!loaded && (
            <div className="window-loading" role="status">
              <p>{failed ? '窗景載入失敗，可點畫面右上角的重新開始圖示。' : '正在載入窗景…'}</p>
            </div>
          )}
          <SceneResetButton disabled={!loaded && !failed} onClick={() => {
            if (failed) {
              setFailed(false)
              setAttempt(value => value + 1)
            } else spray()
          }} />
        </div>
      </div>
      <div className="window-status" role="status">{message}</div>
    </section>
  )
}

function setup(
  surface: HTMLCanvasElement,
  backdrop: HTMLImageElement,
  getConfig: () => { globalSettings: GlobalSettings; platformSettingsOpen: boolean },
  controls: { current: Controls | null },
  setHolding: (holding: boolean) => void,
): () => void {
  const scene = createWindowScene(surface, backdrop)
  const audio = createWindowAudio()
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
  let pointer: number | undefined
  let bounds = surface.getBoundingClientRect()
  let frame = 0
  let previous = 0
  let audibleUntil = 0
  let automaticRow = 0
  let automatic: { from: Point; to: Point; start: number } | undefined
  let tap: Point | undefined
  let motion = false
  let visible = true

  function queueFrame(): void {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(render)
  }

  function render(now: number): void {
    frame = 0
    if (automatic) {
      const { from, to, start } = automatic
      const t = motion ? clamp((now - start) / 490, 0, 1) : 1
      const contact = scene.move({ x: from.x, y: from.y + (to.y - from.y) * t * (2 - t) }, now)
      audio.drag({ ...contact, speed: contact.speed * bounds.width / 720 }, from.x / 360 - 1, scene.clarity)
      if (t >= 1) {
        automatic = undefined
        scene.end()
        audibleUntil = now + (motion ? 45 : 220)
      }
    }
    const keepGoing = scene.tick(previous ? (now - previous) / 1000 : 0, now)
    audio.drip(scene.drainSound())
    previous = now
    scene.draw()
    if (audibleUntil && now >= audibleUntil) {
      audibleUntil = 0
      audio.drag(stoppedStroke, 0)
    }
    if (keepGoing || audibleUntil || automatic) queueFrame()
    else previous = 0
  }

  function autoSweep(from: Point, to: Point): void {
    const start = performance.now()
    automatic = { from, to, start }
    scene.start(from, start, true)
    queueFrame()
  }

  function release(event?: PointerEvent): void {
    if (event && event.pointerId !== pointer) return
    if (automatic) {
      automatic = undefined
      scene.end()
    }
    const released = pointer
    pointer = undefined
    if (released !== undefined) {
      if (surface.hasPointerCapture(released)) surface.releasePointerCapture(released)
      setHolding(false)
      scene.end()
      if (event?.type === 'pointerup') {
        if (event.pointerType !== 'mouse') audio.unlock()
        if (tap) autoSweep(tap, { x: tap.x, y: scene.sweepPoint(0, 1).y })
      }
    }
    tap = undefined
    audio.drag(stoppedStroke, 0)
    audibleUntil = 0
    queueFrame()
  }

  function syncSettings(): void {
    const { globalSettings: settings, platformSettingsOpen } = getConfig()
    motion = !preference.matches && !settings.reducedMotion && settings.effectIntensity === 'full'
    scene.setMotion(motion)
    if (platformSettingsOpen) release()
    audio.setEnabled(visible && !document.hidden && settings.soundEnabled && !platformSettingsOpen)
    queueFrame()
  }

  function resize(): void {
    release()
    bounds = surface.getBoundingClientRect()
    scene.resize(bounds.width, bounds.height)
    queueFrame()
  }

  function down(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary || pointer !== undefined || getConfig().platformSettingsOpen) return
    if (automatic) release()
    bounds = surface.getBoundingClientRect()
    pointer = event.pointerId
    surface.setPointerCapture(pointer)
    setHolding(true)
    audio.unlock()
    audio.tap(0.12)
    tap = pointerPoint(event)
    scene.start(tap, event.timeStamp)
    queueFrame()
  }

  function pointerPoint(event: PointerEvent): Point {
    // Show the lip above the fingertip, easing the offset away at both edges.
    const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1)
    const lift = event.pointerType === 'touch' ? 27 * Math.min(1, y * 6, (1 - y) * 6) : 0
    return scene.point(event.clientX, event.clientY - lift, bounds)
  }

  function move(event: PointerEvent): void {
    if (event.pointerId !== pointer) return
    const samples = event.getCoalescedEvents?.() ?? []
    let contact = stoppedStroke
    let slip = 0
    for (const sample of samples.length ? samples : [event]) {
      const point = pointerPoint(sample)
      if (tap && Math.hypot(tap.x - point.x, tap.y - point.y) * bounds.width < 3 * 720) continue
      tap = undefined
      const feedback = scene.move(point, sample.timeStamp)
      if (feedback.edge) audio.tap(Math.min(0.44, feedback.speed / 2200))
      contact = feedback
      slip = Math.max(slip, feedback.slip)
    }
    audio.drag({ ...contact, slip, speed: contact.speed * bounds.width / 720 },
      2 * (event.clientX - bounds.left) / bounds.width - 1, scene.clarity)
    audibleUntil = performance.now() + 58
    queueFrame()
  }

  function changeVisibility(): void {
    if (document.hidden || !visible) {
      release()
      cancelAnimationFrame(frame)
      frame = 0
      previous = 0
      audibleUntil = 0
      audio.drag(stoppedStroke, 0)
    }
    syncSettings()
  }

  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(surface)
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    changeVisibility()
  })
  visibilityObserver.observe(surface)
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  surface.addEventListener('pointerdown', down, options)
  surface.addEventListener('pointermove', move, options)
  surface.addEventListener('pointerup', release, options)
  surface.addEventListener('pointercancel', release, options)
  surface.addEventListener('lostpointercapture', release, options)
  document.addEventListener('visibilitychange', changeVisibility, options)
  window.addEventListener('blur', () => release(), options)
  preference.addEventListener('change', syncSettings, options)
  controls.current = {
    syncSettings,
    spray() {
      release()
      automaticRow = 0
      scene.reset()
      audio.unlock()
      audio.tap(0.22, true)
      queueFrame()
    },
    sweep() {
      if (automatic) scene.move(automatic.to, performance.now())
      release()
      audio.unlock()
      autoSweep(scene.sweepPoint(automaticRow, 0), scene.sweepPoint(automaticRow, 1))
      automaticRow = (automaticRow + 1) % SWEEPS
    },
  }
  resize()
  syncSettings()
  return () => {
    controls.current = null
    resizeObserver.disconnect()
    visibilityObserver.disconnect()
    listeners.abort()
    cancelAnimationFrame(frame)
    audio.dispose()
  }
}
