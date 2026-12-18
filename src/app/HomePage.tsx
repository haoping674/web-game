import { InfoLinks } from './InfoPage'
import { useState } from 'react'
import { LeaderboardDialog } from '../shared/leaderboard/LeaderboardDialog'
import { GAME_REGISTRY, type GameDefinition } from './gameRegistry'
import type { AppStorage } from '../shared/storage/appStorage'
import { AppHeader } from '../shared/components/AppHeader'
import { SITE_NAMES } from './locale'
import { LibraryCard, LibraryFilters, LibraryIntro } from './Library'
import './home.css'

const GAME_CATEGORIES = { reactionTime: '憑感覺', shapeSense: '憑感覺', lengthSense: '憑感覺', secondSense: '憑感覺', fruitSum: '動動腦', colorLinks: '動動腦', slideTen: '動動腦', sproutIsland: '慢慢養', ashbound: '去冒險', tissueRoll: '解解壓', colaShake: '解解壓', windowWipe: '解解壓' } as const
const SUMMARIES: Partial<Record<GameDefinition['id'], string>> = {
  windowWipe: '拖動刮刀，讓雨後的小院一點一點清晰起來。',
  reactionTime: '看到「按！」就點下去，看看自己有多快。',
  colaShake: '用力搖一搖，打開瓶蓋看可樂噴多遠。',
  tissueRoll: '慢慢抽、用力甩，還能撕下一角或揉成紙球。',
  shapeSense: '徒手畫圓或多邊形，看看和標準圖形差多少。',
}
const FILTERS = ['全部遊戲', '憑感覺', '動動腦', '慢慢養', '去冒險', '解解壓'] as const
type HomePageProps = {
  data: AppStorage
  onNavigate: (route: string) => void
  onSettings: () => void
}

function formatBestTime(seconds: number | undefined): string {
  if (seconds === undefined) return '--:--'
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

function GameCard({ game, index, highScore, bestTimeSeconds, reactionBestMs, paperSheets, onOpen }: {
  game: GameDefinition
  index: number
  highScore: number
  bestTimeSeconds?: number
  reactionBestMs?: number
  paperSheets?: number
  onOpen: () => void
}) {
  const isFruit = game.id === 'fruitSum' || game.id === 'slideTen'
  const isSprout = game.id === 'sproutIsland'
  const isAshbound = game.id === 'ashbound'
  const isTiming = game.id === 'secondSense'
  const isReaction = game.id === 'reactionTime'
  const isShape = game.id === 'shapeSense'
  const isLength = game.id === 'lengthSense'
  const isTissue = game.id === 'tissueRoll'
  const isCola = game.id === 'colaShake'
  const isWindow = game.id === 'windowWipe'
  const recordLabel = isTissue ? '累積抽出' : isShape ? '本機最高分' : isTiming || isLength ? '本機最高精準分' : isAshbound ? '最深探索紀錄' : isSprout ? '最高精靈等級' : isFruit
    ? '本機最高分'
    : '最快清空 · 時限最高'
  const recordValue = isTissue ? `${paperSheets ?? 0} 張` : isShape ? `${highScore.toFixed(2)} / 100` : isTiming || isLength ? `${highScore} / 1000` : isAshbound ? `地下 ${highScore} 層` : isSprout ? `Lv. ${highScore || 1}` : isFruit
    ? highScore
    : `${formatBestTime(bestTimeSeconds)} · ${highScore} 格`
  return (
    <LibraryCard game={game} name={game.name} description={SUMMARIES[game.id] ?? game.description} index={index}
      category={GAME_CATEGORIES[game.id]} onOpen={onOpen}
      record={!isWindow && !isCola && <>
        {isReaction ? '本機最快反應' : recordLabel}
        <strong>{isReaction ? (reactionBestMs === undefined ? '—' : `${reactionBestMs} ms`) : recordValue}</strong>
      </>}
    />
  )
}

export function HomePage({ data, onNavigate, onSettings }: HomePageProps) {
  const [leaderboardOpen, setLeaderboardOpen] = useState(false)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('全部遊戲')
  const games = GAME_REGISTRY.filter((game) => filter === '全部遊戲' || GAME_CATEGORIES[game.id] === filter)

  return (
    <main className={`platform-shell home-shell arcade-home${data.globalSettings.reducedMotion || data.globalSettings.effectIntensity !== 'full' ? ' home-reduced-motion' : ''}`}>
      <a className="home-skip-link" href="#game-library-title">跳到遊戲列表</a>
      <AppHeader onSettings={onSettings} />
      <LibraryIntro />
      <section id="game-library" className="library-toolbar" aria-label="挑選遊戲">
        <LibraryFilters label="遊戲分類" options={FILTERS} selected={filter} onSelect={setFilter} total={GAME_REGISTRY.length} />
        <button type="button" className="home-leaderboard-button" onClick={() => setLeaderboardOpen(true)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v6m-5 0h10"/></svg>
          線上排行榜
        </button>
      </section>
      <section className="library-grid" aria-label="選擇遊戲">
        {games.map((game, index) => {
          const progress = game.id === 'windowWipe' ? undefined : data.games[game.id]
          return (
            <GameCard
              key={game.id}
              index={index}
              game={game}
              highScore={progress?.highScore ?? 0}
              bestTimeSeconds={progress?.bestTimeSeconds}
              reactionBestMs={progress?.reactionBestMs}
              paperSheets={progress?.paperSheets}
              onOpen={() => onNavigate(game.route)}
            />
          )
        })}
      </section>
      <aside className="home-closing-note"><span aria-hidden="true">✳</span><p>不用很厲害，也能玩得很開心。<small>每一局，都是留給自己的小休息。</small></p><a href="#game-library">再選一款 <span aria-hidden="true">↑</span></a></aside>
      <footer className="platform-footer">
        <span>{SITE_NAMES['zh-Hant']}</span>
        <InfoLinks locale="zh-Hant" base={import.meta.env.BASE_URL} />
        <span>遊戲進度儲存在本機 · 自選登錄線上前 10 名</span>
      </footer>
      {leaderboardOpen ? <LeaderboardDialog onClose={() => setLeaderboardOpen(false)} /> : null}
    </main>
  )
}
