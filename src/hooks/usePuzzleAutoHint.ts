import { useEffect, useState } from 'react'
import { AUTO_HINT_DELAY_MS, HINT_DURATION_MS } from '../game/constants'

export function usePuzzleAutoHint(playing: boolean, successfulMoves: number) {
  const [round, setRound] = useState(0)
  const [hint, setHint] = useState<{ round: number; successfulMoves: number } | null>(null)

  useEffect(() => {
    setHint(null)
    if (!playing) return

    let hideTimer: number | undefined
    // Failed attempts, clock ticks and incoming fruit do not postpone assistance.
    const hintTimer = window.setInterval(() => {
      if (document.hidden) return
      setHint({ round, successfulMoves })
      window.clearTimeout(hideTimer)
      hideTimer = window.setTimeout(() => setHint(null), HINT_DURATION_MS)
    }, AUTO_HINT_DELAY_MS)

    return () => {
      window.clearInterval(hintTimer)
      window.clearTimeout(hideTimer)
    }
  }, [playing, round, successfulMoves])

  return {
    autoHint: playing && hint?.round === round && hint.successfulMoves === successfulMoves,
    resetAutoHint: () => setRound((current) => current + 1),
  }
}
