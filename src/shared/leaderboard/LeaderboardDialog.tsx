import { useState } from 'react'
import { SITE_NAMES } from '../../app/locale'
import { OverlayDialog } from '../../components/OverlayDialog'
import { BOARDS, isBoardId } from './boards'
import type { BoardId } from './boards'
import { LeaderboardPanel } from './LeaderboardPanel'

export function LeaderboardDialog({ onClose, initialBoard = 'fruit-classic' }: { onClose: () => void; initialBoard?: BoardId }) {
  const [board, setBoard] = useState<BoardId>(initialBoard)
  return <OverlayDialog label="線上排行榜" onClose={onClose}>
    <p className="eyebrow">{SITE_NAMES['zh-Hant']} · TOP 10</p><h2>線上排行榜</h2>
    <label className="leaderboard-selector">選擇榜單<select value={board} onChange={event => { if (isBoardId(event.target.value)) setBoard(event.target.value) }}>{Object.entries(BOARDS).filter(([id]) => id !== 'cola-distance').map(([id, details]) => <option key={id} value={id}>{details.title}</option>)}</select></label>
    <LeaderboardPanel key={board} board={board} />
  </OverlayDialog>
}
