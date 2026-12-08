import { SceneResetButton } from '../../shared/components/SceneResetButton'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useGameActivity } from '../../hooks/useGameActivity'
import { fixedClock } from '../../shared/immersive/fixedClock'
import { type GlobalSettings } from '../../shared/storage/appStorage'
import { makeColaAudio } from './colaAudio'
import { ColaRound, SEAL_BREAK, type Phase } from './colaPhysics'
import { makeColaScene } from './colaScene'
import './colaShake.css'

type MotionMode = 'off' | 'pending' | 'active' | 'unavailable'
type Reading = { moving: boolean; lid: number; distance: number; phase: Phase }
type Grip = { id: number; startX: number; startY: number; moved: boolean; height: number; maxX: number; offsetX: number; offsetY: number }
const INITIAL: Reading = { moving: false, lid: 0, distance: 0, phase: 'shake' }
type Props = {
  globalSettings: GlobalSettings
  platformSettingsOpen: boolean
}

export default function ColaShakeGame({ globalSettings, platformSettingsOpen }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const capTarget = useRef<HTMLButtonElement>(null)
  const capPress = useRef<{ id: number; x: number; y: number } | null>(null)
  const round = useRef(new ColaRound())
  const audio = useRef<ReturnType<typeof makeColaAudio> | null>(null)
  const gesture = useRef<Grip | null>(null)
  const stageVisible = useRef(true)
  const [motion, setMotion] = useState<MotionMode>('off')
  const [touchDevice] = useState(() => window.matchMedia('(any-pointer: coarse)').matches)
  const [reading, setReading] = useState(INITIAL)
  const [sceneError, setSceneError] = useState(false)
  const [sceneVersion, setSceneVersion] = useState(0)
  const pause = platformSettingsOpen
  const live = useRef({ pause, globalSettings })
  useEffect(() => { live.current = { pause, globalSettings } }, [pause, globalSettings])
  useGameActivity(reading.phase !== 'result' && (reading.moving || reading.phase !== 'shake'))

  useEffect(() => {
    const sound = makeColaAudio()
    audio.current = sound
    return () => { sound.dispose(); audio.current = null }
  }, [])

  useEffect(() => {
    audio.current?.setEnabled(globalSettings.soundEnabled)
  }, [globalSettings.soundEnabled])

  useEffect(() => {
    if (!canvas.current) return
    const surface = canvas.current
    let scene: ReturnType<typeof makeColaScene>
    try { scene = makeColaScene(surface) } catch { setSceneError(true); return }
    let frame = 0
    let previous = 0
    let lastPublish = 0
    let oldRound = round.current
    let publish: Reading = INITIAL
    let contextLost = false
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const clock = fixedClock(dt => {
      const current = round.current
      const oldPhase = current.phase
      const oldOpening = current.opening
      const oldHits = current.impacts
      current.step(dt)
      if (current.wallImpact && (current.phase === 'shake' || current.opening < SEAL_BREAK)) {
        audio.current?.wallImpact(current.wallImpact.strength, current.agitation, current.wallImpact.side)
      }
      if (oldOpening === 0 && current.opening > 0) audio.current?.play('thread', .56)
      if (oldOpening < .66 && current.opening >= .66) audio.current?.play('thread', .38, 1.17)
      if (oldOpening < SEAL_BREAK && current.opening >= SEAL_BREAK) audio.current?.play('hiss', .32 + current.launchCharge * .48)
      if (oldPhase === 'opening' && current.phase === 'spray') {
        audio.current?.play('burst', .48 + current.launchCharge * .45, .94 + current.launchCharge * .07)
        audio.current?.play('spray', .23 + current.launchCharge * .59, .94, .22)
      }
      if (current.impacts !== oldHits && (oldHits === 0 || current.impacts % 11 === 0)) {
        audio.current?.play('splash', oldHits === 0 ? .63 : .32, 1 + current.lastImpact % .16, .45)
      }

    })
    const tick = (now: number) => {
      frame = 0
      if (contextLost || document.hidden || !stageVisible.current) return
      const dt = previous ? (now - previous) / 1000 : 0
      previous = now
      const current = round.current
      if (oldRound !== current) { clock.reset(); oldRound = current }
      const state = live.current
      if (!state.pause) clock.advance(dt)
      if (current.phase !== publish.phase || current.distance !== publish.distance || now - lastPublish > 75) {
        const next = {
          moving: current.moving, lid: Math.round(current.opening * 100),
          phase: current.phase, distance: current.distance,
        }
        if (next.moving !== publish.moving || next.lid !== publish.lid || next.phase !== publish.phase || next.distance !== publish.distance) {
          setReading(next)
          publish = next
        }
        lastPublish = now
      }
      scene.draw(current, Math.min(dt, .05), state.globalSettings.reducedMotion || preference.matches, state.globalSettings.effectIntensity)
      if (capTarget.current && current.phase === 'shake') {
        const { x, y } = scene.capCenter
        const position = `${x}px ${y}px`
        if (capTarget.current.style.translate !== position) capTarget.current.style.translate = position
      }
      frame = requestAnimationFrame(tick)
    }
    const syncLoop = () => {
      if (document.hidden || !stageVisible.current || contextLost) {
        cancelAnimationFrame(frame)
        frame = 0
        previous = 0
        releaseGrip()
        audio.current?.stop()
      } else if (!frame) frame = requestAnimationFrame(tick)
    }
    const intersection = new IntersectionObserver(([entry]) => { stageVisible.current = entry.isIntersecting; syncLoop() })
    intersection.observe(surface)
    const loseContext = (event: Event) => { event.preventDefault(); contextLost = true; syncLoop(); setSceneError(true) }
    document.addEventListener('visibilitychange', syncLoop)
    surface.addEventListener('webglcontextlost', loseContext)
    syncLoop()
    return () => {
      intersection.disconnect()
      document.removeEventListener('visibilitychange', syncLoop)
      surface.removeEventListener('webglcontextlost', loseContext)
      cancelAnimationFrame(frame)
      scene.dispose()
    }
  }, [sceneVersion])

  useEffect(() => {
    if (!pause) return
    releaseGrip()
    audio.current?.stop()
  }, [pause])

  useEffect(() => {
    if (motion !== 'pending' && motion !== 'active') return
    let gravity: number[] | undefined
    let lastLive = 0
    const timeout = window.setTimeout(() => {
      if (!lastLive && motion === 'pending') setMotion('unavailable')
    }, 2100)
    const receive = (event: DeviceMotionEvent) => {
      const source = event.acceleration
      const raw = event.accelerationIncludingGravity
      const canUse = source && [source.x, source.y, source.z].every(value => typeof value === 'number' && Number.isFinite(value))
      const hasRaw = raw && [raw.x, raw.y, raw.z].every(value => typeof value === 'number' && Number.isFinite(value))
      if (!canUse && !hasRaw) return
      const now = performance.now()
      lastLive = now
      if (motion === 'pending') setMotion('active')
      if (gesture.current || live.current.pause || document.hidden || !stageVisible.current || round.current.phase !== 'shake') return
      let vector = [source?.x ?? 0, source?.y ?? 0, source?.z ?? 0]
      if (!canUse && raw) {
        const sample = [raw.x ?? 0, raw.y ?? 0, raw.z ?? 0]
        gravity ??= [...sample]
        vector = sample.map((value, index) => {
          const baseline = gravity![index]
          gravity![index] = baseline * .92 + value * .08
          return value - baseline
        })
      }
      const [x, y, z] = vector
      round.current.sensorMotion(x, y, z)
    }
    window.addEventListener('devicemotion', receive)
    return () => { clearTimeout(timeout); window.removeEventListener('devicemotion', receive) }
  }, [motion])

  async function enableMotion(): Promise<void> {
    audio.current?.unlock()
    if (motion !== 'off') return
    const provider = window.DeviceMotionEvent as (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }) | undefined
    if (!provider || !window.isSecureContext) { setMotion('unavailable'); return }
    try {
      if (provider.requestPermission && await provider.requestPermission() !== 'granted') { setMotion('unavailable'); return }
      setMotion('pending')
    } catch { setMotion('unavailable') }
  }

  function dragStart(event: PointerEvent<HTMLCanvasElement>): void {
    if (event.button !== 0 || !event.isPrimary || round.current.phase !== 'shake' || pause) return
    audio.current?.unlock()
    const { clientWidth, clientHeight } = event.currentTarget
    if (!clientHeight) return
    const { pose } = round.current
    gesture.current = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY,
      moved: false, height: clientHeight,
      maxX: Math.min(.69, Math.max(.1, clientWidth / clientHeight / 2 - .18)),
      offsetX: pose.x, offsetY: pose.y,
    }
    round.current.grab()
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function dragMove(event: PointerEvent<HTMLCanvasElement>): void {
    const grip = gesture.current
    if (!grip || grip.id !== event.pointerId || round.current.phase !== 'shake') return
    const x = grip.offsetX + (event.clientX - grip.startX) / grip.height
    const y = grip.offsetY - (event.clientY - grip.startY) / grip.height
    round.current.moveGrip(Math.max(-grip.maxX, Math.min(grip.maxX, x)), Math.max(-.13, Math.min(.105, y)))
    if (Math.hypot(event.clientX - grip.startX, event.clientY - grip.startY) >= 8) grip.moved = true
  }

  function releaseGrip(pointerId?: number): void {
    const grip = gesture.current
    if (!grip || (pointerId !== undefined && pointerId !== grip.id)) return
    gesture.current = null
    round.current.release()
    if (canvas.current?.hasPointerCapture(grip.id)) canvas.current.releasePointerCapture(grip.id)
  }

  function endDrag(event: PointerEvent<HTMLCanvasElement>): void {
    const grip = gesture.current
    if (!grip || event.pointerId !== grip.id) return
    const tapped = Math.hypot(event.clientX - grip.startX, event.clientY - grip.startY) < 8
      && !grip.moved
    releaseGrip(event.pointerId)
    if (!tapped || round.current.phase !== 'shake') return
    if (touchDevice && motion === 'off' && event.pointerType === 'touch') void enableMotion()
    round.current.tapShake()
  }

  function beginOpen(): void {
    if (live.current.pause || sceneError || round.current.phase !== 'shake') return
    audio.current?.unlock()
    releaseGrip()
    round.current.beginOpening()
  }

  function reset(): void {
    audio.current?.stop()
    releaseGrip()
    round.current = new ColaRound()
    setReading(INITIAL)
  }

  const active = reading.phase === 'shake'
  const hint = reading.phase === 'opening'
    ? reading.lid >= SEAL_BREAK * 100 ? '瓶口正在洩氣。' : '瓶蓋正在鬆開。'
    : reading.phase === 'spray' ? '液滴落地後會顯示距離。'
      : reading.phase === 'result' ? '想再玩就點右上角重新開始。'
        : motion === 'active' ? '握住手機搖晃，準備好就點瓶蓋。'
          : touchDevice && motion === 'off' ? '拖曳瓶身，或輕點瓶身啟用實體搖晃。準備好就點瓶蓋。'
            : '拖曳瓶身搖晃，準備好就點瓶蓋。'

  return (
    <section className="cola-game" aria-labelledby="cola-title">
      <header className="cola-header">
        <div><p className="eyebrow">解解壓</p><h1 id="cola-title">可樂噴多遠</h1></div>
      </header>
      <div className="cola-stage" data-phase={reading.phase}>
        <canvas key={sceneVersion} ref={canvas} tabIndex={active && !sceneError ? 0 : -1} aria-label="可樂瓶，空白鍵搖晃"
          onKeyDown={event => {
            if (event.key !== ' ' || !active || pause) return
            event.preventDefault()
            audio.current?.unlock()
            round.current.tapShake()
          }} onPointerDown={dragStart} onPointerMove={dragMove}
          onPointerUp={endDrag} onPointerCancel={event => releaseGrip(event.pointerId)}
          onLostPointerCapture={event => releaseGrip(event.pointerId)} />
        {(reading.distance > 0 || reading.phase === 'result') && <div className="cola-readout"><span>這次噴了</span><strong>{reading.distance} <small>cm</small></strong></div>}
        {active && !sceneError && <button ref={capTarget} type="button" className="cola-cap-target" aria-label="打開瓶蓋"
          onPointerDown={event => {
            if (event.button !== 0 || !event.isPrimary) return
            capPress.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerUp={event => {
            const press = capPress.current
            if (press?.id !== event.pointerId) return
            capPress.current = null
            if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 14) beginOpen()
          }}
          onLostPointerCapture={() => { capPress.current = null }}
          onClick={event => { if (event.detail === 0) beginOpen() }} />}
        {sceneError && <div className="cola-scene-error" role="status">3D 畫面暫時無法顯示，可點畫面右上角的重新開始圖示。</div>}
        <SceneResetButton onClick={() => {
          reset()
          if (sceneError) {
            setSceneError(false)
            setSceneVersion(version => version + 1)
          }
        }} />
      </div>
      <div className="cola-console">
        <div className="cola-feedback">
          <p aria-live="polite">{hint}</p>
        </div>
        {motion === 'unavailable' && active && <p className="cola-motion-note" role="status">目前收不到動作感測資料。可以直接拖曳瓶身或點按搖晃。</p>}
      </div>
      <div className="cola-footer">
        <a href={`${import.meta.env.BASE_URL}cola-shake/credits.md`}>音效來源</a>
      </div>
    </section>
  )
}
