import { SceneResetButton } from '../../shared/components/SceneResetButton'
import { useEffect, useRef, useState } from 'react'
import { useGameActivity } from '../../hooks/useGameActivity'
import type { GlobalSettings } from '../../shared/storage/appStorage'
import { createWindowAudio } from './windowAudio'
import { createWindowScene } from './windowScene'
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
      <p className="window-instructions">按住玻璃拖曳，引導清潔液沿刀口滑走。</p>
      <div className="window-frame">
        <div className="window-pane" data-holding={holding}>
          <canvas ref={canvas} tabIndex={loaded ? 0 : -1} aria-label="玻璃，按空白鍵刮一條"
            onKeyDown={event => {
              if (event.key !== ' ' || platformSettingsOpen) return
              event.preventDefault()
              sweep()
            }} />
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
  let visible = true

  function queueFrame(): void {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(render)
  }

  function render(now: number): void {
    frame = 0
    const keepGoing = scene.tick(previous ? (now - previous) / 1000 : 0, now)
    previous = now
    scene.draw()
    if (audibleUntil && now >= audibleUntil) {
      audibleUntil = 0
      audio.drag(0, 0, 0)
    }
    if (keepGoing || audibleUntil) queueFrame()
    else previous = 0
  }

  function release(event?: PointerEvent): void {
    if (pointer === undefined || (event && event.pointerId !== pointer)) return
    const released = pointer
    pointer = undefined
    if (surface.hasPointerCapture(released)) surface.releasePointerCapture(released)
    setHolding(false)
    scene.end()
    if (event?.type === 'pointerup' && event.pointerType !== 'mouse') audio.unlock()
    audio.drag(0, 0, 0)
    audibleUntil = 0
    queueFrame()
  }

  function syncSettings(): void {
    const { globalSettings: settings, platformSettingsOpen } = getConfig()
    scene.setMotion(!preference.matches && !settings.reducedMotion && settings.effectIntensity === 'full')
    audio.setEnabled(visible && !document.hidden && settings.soundEnabled && !platformSettingsOpen)
    if (platformSettingsOpen) release()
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
    bounds = surface.getBoundingClientRect()
    pointer = event.pointerId
    surface.setPointerCapture(pointer)
    setHolding(true)
    audio.unlock()
    audio.tap(0.12)
    scene.start(scene.point(event.clientX, event.clientY, bounds), event.timeStamp)
    queueFrame()
  }

  function move(event: PointerEvent): void {
    if (event.pointerId !== pointer) return
    const samples = event.getCoalescedEvents?.() ?? []
    for (const sample of samples.length ? samples : [event]) {
      const point = scene.point(sample.clientX, sample.clientY, bounds)
      const feedback = scene.move(point, sample.timeStamp)
      if (feedback.edge) audio.tap(Math.min(0.44, feedback.speed / 2200))
      audio.drag(feedback.speed * bounds.width / 720, feedback.wetness, 2 * (sample.clientX - bounds.left) / bounds.width - 1)
    }
    audibleUntil = performance.now() + 105
    queueFrame()
  }

  function changeVisibility(): void {
    if (document.hidden || !visible) {
      release()
      cancelAnimationFrame(frame)
      frame = 0
      previous = 0
      audibleUntil = 0
      audio.drag(0, 0, 0)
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
      release()
      audio.unlock()
      const wetness = scene.automaticSweep(automaticRow, performance.now())
      automaticRow = (automaticRow + 1) % 7
      audio.drag(245, wetness, 2 * automaticRow / 7 - 1)
      audibleUntil = performance.now() + 230
      queueFrame()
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
