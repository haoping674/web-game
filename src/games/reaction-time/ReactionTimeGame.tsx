import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArcadeResultDialog } from '../../components/ArcadeResultDialog'
import { useGameActivity } from '../../hooks/useGameActivity'
import { usePageVisibilityPause } from '../../hooks/usePageVisibilityPause'
import { reactionShareResult } from '../../share/arcadeResults'
import type { ArcadeShareResult } from '../../share/types'
import { LeaderboardDialog } from '../../shared/leaderboard/LeaderboardDialog'
import { LeaderboardPanel } from '../../shared/leaderboard/LeaderboardPanel'
import { readAppStorage, recordReactionResult } from '../../shared/storage/appStorage'
import '../second-sense/second-sense.css'
import './reaction-time.css'

type Round =
  | { phase: 'idle' | 'waiting' | 'early' | 'cancelled' }
  | { phase: 'signal'; signalAt: number }
  | { phase: 'result'; summary: ArcadeShareResult; submissionKey: string }

type Props = { onProgressChange: () => void; platformSettingsOpen: boolean }

const BUTTON_TEXT = {
  idle: '開始挑戰', waiting: '等待…', signal: '按！', early: '再挑戰一次', cancelled: '再挑戰一次', result: '再挑戰一次',
}

function isActive(round: Round): boolean {
  return round.phase === 'waiting' || round.phase === 'signal'
}

export default function ReactionTimeGame({ onProgressChange, platformSettingsOpen }: Props) {
  const [round, setRound] = useState<Round>({ phase: 'idle' })
  const [dialog, setDialog] = useState<'result' | 'leaderboard' | null>(null)
  const [progress, setProgress] = useState(() => readAppStorage().games.reactionTime)
  const currentRound = useRef(round)
  const timeout = useRef<number | undefined>(undefined)
  const frame = useRef<number | undefined>(undefined)
  const pointerPressedAt = useRef<number | undefined>(undefined)
  const button = useRef<HTMLButtonElement>(null)
  const active = isActive(round)
  useGameActivity(active)

  const showRound = useCallback((next: Round) => {
    currentRound.current = next
    setRound(next)
  }, [])

  const clearCue = useCallback(() => {
    window.clearTimeout(timeout.current)
    if (frame.current !== undefined) window.cancelAnimationFrame(frame.current)
    timeout.current = undefined
    frame.current = undefined
  }, [])

  const cancelRound = useCallback(() => {
    if (!isActive(currentRound.current)) return
    clearCue()
    pointerPressedAt.current = undefined
    showRound({ phase: 'cancelled' })
  }, [clearCue, showRound])

  usePageVisibilityPause({ isPlaying: active, onPause: cancelRound })
  useEffect(() => clearCue, [clearCue])

  const activate = useCallback((pressedAt: number) => {
    if (platformSettingsOpen || document.visibilityState === 'hidden') return
    const current = currentRound.current
    if (!isActive(current)) {
      showRound({ phase: 'waiting' })
      timeout.current = window.setTimeout(() => {
        frame.current = window.requestAnimationFrame(() => {
          if (document.visibilityState === 'hidden') {
            cancelRound()
            return
          }
          // Commit the signal in the same frame as the timing reference.
          flushSync(() => showRound({ phase: 'signal', signalAt: performance.now() }))
        })
      }, 1_500 + Math.random() * 3_000)
      return
    }

    clearCue()
    if (current.phase !== 'signal' || pressedAt < current.signalAt) {
      showRound({ phase: 'early' })
      return
    }

    const elapsedMs = Math.round(pressedAt - current.signalAt)
    const saved = recordReactionResult(elapsedMs)
    const summary = reactionShareResult(elapsedMs, saved.progress.reactionBestMs ?? elapsedMs, saved.newBest)
    const submissionKey = `reaction-time:${summary.playedAt.getTime()}:${crypto.randomUUID?.() ?? pressedAt}`
    showRound({ phase: 'result', summary, submissionKey })
    setProgress(saved.progress)
    setDialog('result')
    onProgressChange()
  }, [cancelRound, clearCue, onProgressChange, platformSettingsOpen, showRound])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (dialog || platformSettingsOpen || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
      if (event.key === 'Escape') {
        cancelRound()
        return
      }
      const target = event.target instanceof Element ? event.target : null
      const control = target?.closest('button, a, input, select, textarea, [contenteditable], [role="dialog"]')
      const onGameButton = control === button.current
      if (event.code !== 'Space' && !(event.key === 'Enter' && onGameButton)) return
      if (control && !onGameButton) return
      event.preventDefault()
      if (!event.repeat) activate(event.timeStamp)
    }

    window.addEventListener('keydown', handleKey)
    window.addEventListener('orchard-arcade:settings-open', cancelRound)
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('orchard-arcade:settings-open', cancelRound)
    }
  }, [activate, cancelRound, dialog, platformSettingsOpen])

  const best = progress.reactionBestMs

  return (
    <section className="second-sense reaction-time" aria-labelledby="reaction-title">
      <header className="sense-heading">
        <div><h1 id="reaction-title">反應力挑戰</h1><p>看到「按！」就立刻點擊、觸碰或按空白鍵。</p></div>
      </header>
      <div className="sense-layout">
        <div className="sense-play reaction-panel" data-phase={round.phase}>
          <button
            ref={button}
            type="button"
            className="reaction-button"
            onPointerDown={(event) => {
              if (event.isPrimary && event.button === 0) pointerPressedAt.current = event.timeStamp
            }}
            onPointerCancel={() => { pointerPressedAt.current = undefined }}
            onClick={(event) => {
              const pressedAt = event.detail > 0 ? pointerPressedAt.current ?? event.timeStamp : event.timeStamp
              pointerPressedAt.current = undefined
              activate(pressedAt)
            }}
          >{BUTTON_TEXT[round.phase]}</button>
          <div className="reaction-status" role="status" aria-atomic="true">
            {round.phase === 'result' ? <>
              <span>{round.summary.newBest ? '個人新紀錄' : '本局反應時間'}</span>
              <strong>{round.summary.value} <small>{round.summary.unit}</small></strong>
            </> : round.phase === 'early' ? <><strong>太早了</strong><span>等「按！」亮起再出手。</span></>
              : round.phase === 'cancelled' ? <strong>這局已取消</strong>
              : round.phase === 'signal' ? <span className="reaction-sr-only">按！</span>
              : round.phase === 'waiting' ? <span>等訊號出現</span>
              : <span>每局測一次反應時間</span>}
          </div>
        </div>
        <section className="sense-record reaction-record" aria-labelledby="reaction-record-title">
          <h2 id="reaction-record-title">個人最快反應</h2>
          <strong className="sense-best-number">{best ?? '—'}<small>ms</small></strong>
          <p>毫秒數越低越快</p>
          <div className="sense-record-list"><div><span>有效挑戰</span><strong>{progress.gamesPlayed} 次</strong></div></div>
          <small>紀錄自動儲存於本機</small>
          <div className="reaction-record-actions">
            <button type="button" className="quiet-button" onClick={() => { cancelRound(); setDialog('leaderboard') }}>查看線上排行榜</button>
            {round.phase === 'result' && <button type="button" className="text-button" onClick={() => setDialog('result')}>查看本局結算</button>}
          </div>
        </section>
      </div>
      {dialog === 'result' && round.phase === 'result' && <ArcadeResultDialog
        result={round.summary}
        onClose={() => setDialog(null)}
        onReplay={() => { setDialog(null); activate(performance.now()) }}
      >
        <LeaderboardPanel board="reaction-time" score={round.summary.score} resultKey={round.submissionKey} />
      </ArcadeResultDialog>}
      {dialog === 'leaderboard' && <LeaderboardDialog initialBoard="reaction-time" onClose={() => setDialog(null)} />}
    </section>
  )
}
