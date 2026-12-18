import { InfoLinks } from './InfoPage'
import { useState } from 'react'
import { LibraryCard, LibraryFilters, LibraryIntro } from './Library'
import { AppHeader } from '../shared/components/AppHeader'
import type { AppStorage } from '../shared/storage/appStorage'
import { getGameDefinition } from './gameRegistry'
import { ENGLISH_GAMES, ENGLISH_GAME_IDS, SITE_NAMES } from './locale'
import { toAppUrl } from './router'
import './home.css'

const CATEGORIES = { lengthSense: 'Trust your senses', secondSense: 'Trust your senses', shapeSense: 'Trust your senses', fruitSum: 'Brain teasers', colorLinks: 'Brain teasers', slideTen: 'Brain teasers' } as const
const SUMMARIES = {
  lengthSense: 'Drag the line to match the target length by eye.',
  secondSense: 'Start the clock and stop it at 1, 3 or 5 seconds by feel.',
  shapeSense: 'Draw a shape freehand to see how close you get.',
  fruitSum: 'Box in fruit that adds up to 10.',
  slideTen: 'Slide fruit into a line that adds up to 10.',
  colorLinks: 'Tap empty spaces to connect matching colors in 30 seconds.',
} as const
const FILTERS = ['All games', 'Trust your senses', 'Brain teasers'] as const

export function EnglishHomePage({ data, onSettings }: {
  data: AppStorage
  onSettings: () => void
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('All games')
  const games = ENGLISH_GAME_IDS.filter(id => filter === 'All games' || CATEGORIES[id] === filter)
  return <main className={`platform-shell home-shell arcade-home${data.globalSettings.reducedMotion || data.globalSettings.effectIntensity !== 'full' ? ' home-reduced-motion' : ''}`}>
    <a className="home-skip-link" href="#game-library-title">Skip to games</a>
    <AppHeader onSettings={onSettings} />
    <LibraryIntro english />
    <section id="game-library" className="library-toolbar" aria-label="Pick a game">
      <LibraryFilters label="Game categories" options={FILTERS} selected={filter} onSelect={setFilter} total={ENGLISH_GAME_IDS.length} />
    </section>
    <section className="library-grid" aria-label="Games available in English">
      {games.map((id, index) => {
        const game = getGameDefinition(id)
        const copy = ENGLISH_GAMES[id]
        const label = id === 'secondSense' || id === 'lengthSense' ? 'Best accuracy score' : id === 'colorLinks' ? 'Most tiles cleared at timeout' : 'Local high score'
        return <LibraryCard key={id} game={game} index={index} name={copy.name} description={SUMMARIES[id]}
          href={toAppUrl(`/en${game.route}`)} category={CATEGORIES[id]}
          record={<>{label} <strong>{data.games[id].highScore}</strong></>} />
      })}
    </section>
    <footer className="platform-footer"><span>{SITE_NAMES.en}</span>
        <InfoLinks locale="en" base={import.meta.env.BASE_URL} />
        <span>Progress saved on this device</span></footer>
  </main>
}
