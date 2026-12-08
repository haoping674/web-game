import { translate } from '../app/translate'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getComboConfig, getComboWindowMs } from '../game/comboConfig'
import { createComboClearEffect, resolveEffectLevel, type ComboClearEffect } from '../game/comboEffects'
import { getNextGameWakeDelay } from '../game/comboTimer'
import { getComboRating, getComboTier, getComboTitle, isComboMilestone, type ComboRating } from '../game/comboTier'
import { AUTO_HINT_DELAY_MS, HINT_DURATION_MS, TARGET_SUM } from '../game/constants'
import type { GameAction } from '../game/gameReducer'
import { PLAYABLE_MODE_DETAILS } from '../game/modes'
import { getRectangleCells } from '../game/selectionCalculator'
import { playComboBreakSound, playComboSound, playInvalidSound, stopComboAudio, triggerHaptic } from '../game/soundManager'
import type { GameSettings, GameState, GridRect } from '../game/types'
import type { FruitParticleOrigin } from '../game/fruitParticles'
import { findAllValidMoves } from '../game/boardAnalyzer'
import { selectHintMove } from '../game/validMoveFinder'
import type { NetworkNotice } from '../hooks/useNetworkStatus'
import { GameBoard } from './GameBoard'
import { ComboIndicator } from './ComboIndicator'
import { NetworkStatusToast } from './NetworkStatusToast'
import { PausedBoardPlaceholder } from './PausedBoardPlaceholder'
import { Timer } from './Timer'
import { getCountdownPhase } from './countdown'

type GameScreenProps = {
  game: GameState
  dispatch: React.Dispatch<GameAction>
  settings: GameSettings
  tutorialOpen: boolean
  onPause: () => void
  onRestart: () => void
  onOpenSettings: () => void
  networkNotice: NetworkNotice
  showMobileGestureHint?: boolean
  onMobileGestureHintShown?: () => void
}

function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setReduced(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reduced
}

export function GameScreen({ game, dispatch, settings, tutorialOpen, onPause, onRestart, onOpenSettings, networkNotice, showMobileGestureHint = false, onMobileGestureHintShown }: GameScreenProps) {
  const [message, setMessage] = useState(translate('拖曳框選水果，讓總和剛好是 10。'))
  const [hint, setHint] = useState<GridRect | null>(null)
  const [clearEffect, setClearEffect] = useState<ComboClearEffect | null>(null)
  const [comboEvaluation, setComboEvaluation] = useState<ComboRating | null>(null)
  const [gestureHintVisible, setGestureHintVisible] = useState(false)
  const effectId = useRef(0)
  const evaluationTimer = useRef<number | null>(null)
  const previousCombo = useRef(game.combo)
  const gestureHintHandled = useRef(false)
  const autoReshuffleState = useRef<string | null>(null)
  const paused = game.status === 'paused'
  const interactive = game.status === 'playing' && !tutorialOpen
  const modeDetails = PLAYABLE_MODE_DETAILS[game.mode]
  const comboModeConfig = getComboConfig(game.mode)
  const prefersReducedMotion = usePrefersReducedMotion()
  const effectLevel = resolveEffectLevel(settings, prefersReducedMotion)
  const validMove = useMemo(() => {
    if (game.status !== 'playing') return null
    const moves = findAllValidMoves(game.board)
    return (moves.find(({ fruitCount, area }) => fruitCount === 2 && area === 2) ?? moves[0])?.rect ?? null
  }, [game.board, game.status])
  const openingHint = interactive && game.successfulMoves === 0 ? validMove : null
  const remainingFruit = useMemo(() => game.board.flat().filter((value) => value !== null).length, [game.board])

  useEffect(() => {
    if (previousCombo.current > 0 && game.combo === 0 && game.status === 'playing') {
      playComboBreakSound(settings.soundEnabled, settings.volume)
      setClearEffect(null)
    }
    previousCombo.current = game.combo
    if (game.status !== 'playing') stopComboAudio()
  }, [game.combo, game.status, settings.soundEnabled, settings.volume])

  useEffect(() => () => stopComboAudio(), [])

  useEffect(() => () => {
    if (evaluationTimer.current !== null) window.clearTimeout(evaluationTimer.current)
  }, [])

  useEffect(() => {
    if (!interactive) return undefined
    const now = Date.now()
    const delay = getNextGameWakeDelay(game.nextTickAt, game.comboDeadline, now)
    if (delay === null) return undefined
    const timer = window.setTimeout(() => dispatch({ type: 'tick', now: Date.now() }), delay)
    return () => window.clearTimeout(timer)
  }, [dispatch, game.comboDeadline, game.nextTickAt, interactive])

  useEffect(() => {
    if (!interactive) setHint(null)
  }, [interactive])

  useEffect(() => {
    if (game.successfulMoves === 0) {
      setClearEffect(null)
      if (evaluationTimer.current !== null) {
        window.clearTimeout(evaluationTimer.current)
        evaluationTimer.current = null
      }
      setComboEvaluation(null)
    }
  }, [game.successfulMoves])

  useEffect(() => {
    if (game.combo === 0 || game.status !== 'playing') {
      if (evaluationTimer.current !== null) {
        window.clearTimeout(evaluationTimer.current)
        evaluationTimer.current = null
      }
      setComboEvaluation(null)
    }
  }, [game.combo, game.status])

  useEffect(() => {
    if (!interactive || !showMobileGestureHint || gestureHintHandled.current) return undefined
    const isCoarsePointer = window.matchMedia('(hover: none) and (pointer: coarse), (any-pointer: coarse)').matches
    if (!isCoarsePointer) return undefined
    gestureHintHandled.current = true
    setGestureHintVisible(true)
    onMobileGestureHintShown?.()
    return undefined
  }, [interactive, onMobileGestureHintShown, showMobileGestureHint])

  useEffect(() => {
    if (!gestureHintVisible) return undefined
    const timer = window.setTimeout(() => setGestureHintVisible(false), 5_200)
    return () => window.clearTimeout(timer)
  }, [gestureHintVisible])

  useEffect(() => {
    if (!hint || !interactive) return undefined
    const timer = window.setTimeout(() => setHint(null), HINT_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [hint, interactive])

  useEffect(() => {
    setHint(null)
    if (!interactive || !validMove) return undefined
    // Only board changes or pausing reset the timer; invalid moves and
    // ordinary countdown ticks must not postpone automatic assistance.
    const timer = window.setInterval(() => {
      if (document.hidden) return
      setHint(openingHint ?? selectHintMove(game.board))
      dispatch({ type: 'use-hint' })
      setMessage(translate('一段時間沒有成功消除，試著框選發亮的區域。'))
    }, AUTO_HINT_DELAY_MS)
    return () => window.clearInterval(timer)
  }, [dispatch, game.board, interactive, openingHint, validMove])

  useEffect(() => {
    const reshuffleState = `${game.successfulMoves}:${game.systemReshuffles}`
    if (!interactive || validMove || remainingFruit < 2 || autoReshuffleState.current === reshuffleState) return
    autoReshuffleState.current = `${game.successfulMoves}:${game.systemReshuffles + 1}`
    setHint(null)
    setMessage(translate('棋盤已無可行組合，系統正在免費自動重排。'))
    dispatch({ type: 'reshuffle' })
  }, [dispatch, game.board, game.successfulMoves, game.systemReshuffles, interactive, remainingFruit, validMove])

  const handleSelection = (rect: GridRect, sum: number, fruits: readonly FruitParticleOrigin[] = []) => {
    if (!interactive) return
    const success = sum === TARGET_SUM
    if (success) {
      const now = Date.now()
      const combo = game.comboDeadline !== null && now <= game.comboDeadline ? game.combo + 1 : 1
      const tier = getComboTier(combo)
      const previousDuration = getComboWindowMs(game.mode, Math.max(1, game.combo))
      const remainingRatio = game.comboDeadline === null ? 0 : Math.max(0, game.comboDeadline - now) / previousDuration
      const rating = getComboRating({ combo, remainingRatio, validSuccess: true })
      const clearedCells = getRectangleCells(rect).filter(({ row, column }) => game.board[row]?.[column] !== null)
      const points = clearedCells.length
      effectId.current += 1
      setClearEffect(createComboClearEffect(effectId.current, rect, clearedCells, combo, points, comboModeConfig, tier, rating, isComboMilestone(combo), { fruits, combo, tier, milestone: isComboMilestone(combo) }))
      if (evaluationTimer.current !== null) window.clearTimeout(evaluationTimer.current)
      setComboEvaluation(rating)
      evaluationTimer.current = window.setTimeout(() => {
        evaluationTimer.current = null
        setComboEvaluation(null)
      }, 560)
      playComboSound({ enabled: settings.soundEnabled, volume: settings.volume, combo, lowStimulus: settings.lowStimulus })
      triggerHaptic(settings.hapticsEnabled, combo, settings.lowStimulus)
      const title = getComboTitle(combo)
      setMessage(title ? `${title}！Combo ${combo}，節奏持續累積。` : `成功消除！Combo ${combo}，繼續保持節奏。`)
      dispatch({ type: 'select', rect, now })
      return
    } else {
      playInvalidSound(settings.soundEnabled, settings.volume)
      setMessage(sum > TARGET_SUM ? `總和 ${sum}，超過 ${sum - TARGET_SUM}；Combo 倒數仍在繼續。` : `總和 ${sum}，還差 ${TARGET_SUM - sum}；再試一次。`)
    }
    dispatch({ type: 'select', rect, now: Date.now() })
  }


  return (
    <section className="play-screen" inert={paused} aria-hidden={paused}>
      <header className="play-topbar">
        <div className="play-identity"><h1 className="brand-lockup game-play-title"><span className="brand-mark" aria-hidden="true">✦</span><span>Orchard Ten</span></h1><span className={`mode-chip mode-${game.mode}`}>{translate(modeDetails.label)} · {translate(modeDetails.englishLabel)}</span></div>
        <div><button type="button" className="text-button compact" disabled={paused} onClick={onOpenSettings}>{translate("設定")}</button><button type="button" className="text-button compact" disabled={paused} onClick={onRestart}>{translate("重新開始")}</button></div>
      </header>
      <section className="hud" aria-label={translate("遊戲資訊")}>
        <div><span>{translate("分數")}</span><strong>{String(game.score).padStart(3, '0')}</strong></div>
        <ComboIndicator combo={game.combo} bestCombo={game.bestCombo} comboDeadline={game.comboDeadline} status={game.status} mode={game.mode} evaluation={comboEvaluation} />
        <div className="timer"><span>{translate("時間")}</span><Timer seconds={game.secondsLeft} phase={getCountdownPhase(game.secondsLeft, interactive)} /></div>
        <button type="button" className="icon-button" aria-label={translate("暫停遊戲")} disabled={!interactive} onClick={onPause}>Ⅱ</button>
      </section>
      {game.status === 'playing' ? <>
        <div className="board-actions"><p>{openingHint ? translate('先拖曳框住標示的水果，湊成 10。') : <>{translate('連續 ')}{AUTO_HINT_DELAY_MS / 1_000}{translate(' 秒未成功消除，自動提示')}</>}</p><span>{translate(validMove ? translate('找到可行組合') : remainingFruit >= 2 ? translate('偵測到無解，正在自動重排') : translate('剩餘水果不足以組成矩形'))}</span></div>
        <NetworkStatusToast notice={networkNotice} inline />
        {gestureHintVisible ? <p className="mobile-gesture-hint" role="status">{translate("棋盤內單指框選，雙指可移動畫面。")}</p> : null}
        <GameBoard board={game.board} onSelectionEnd={handleSelection} disabled={!interactive} hint={hint} openingHint={openingHint} clearEffect={clearEffect} effectLevel={effectLevel} countdownSeconds={game.secondsLeft} />
        <p className="selection-status" aria-live="polite">{translate(message)}</p>
        {settings.showSelectionHelp && <p className="shortcut-tip">{translate("拖曳可框選；鍵盤可用方向鍵移動，按 Enter 設定矩形兩端。")}</p>}
      </> : paused ? <>
        <NetworkStatusToast notice={networkNotice} inline />
        <PausedBoardPlaceholder />
      </> : <GameBoard board={game.board} disabled effectLevel={effectLevel} />}
    </section>
  )
}
