import { toAppUrl } from './router'
import type { ReactNode } from 'react'
import type { GameDefinition } from './gameRegistry'
import { CHINESE_HOME_HEADING } from './seo'

export function LibraryIntro({ english = false }: { english?: boolean }) {
  const [title, accent] = english ? ['Take a little break. ', 'Pick a game.'] : CHINESE_HOME_HEADING
  return (
    <div className="library-intro">
      <div>
        <h1><span>{title}</span><em>{accent}</em></h1>
        <p>{english ? 'Free to play. No downloads or sign-up.' : '免下載、免登入，進度自動存在這台裝置。'}</p>
      </div>
      <svg aria-hidden="true" viewBox="0 0 232 102" fill="none">
        <ellipse cx="119" cy="94" rx="87" ry="5" fill="#dee5ce" />
        <g transform="rotate(-12 90 55)">
          <rect x="50" y="16" width="80" height="76" rx="24" fill="#aacb77"/>
          <rect x="50" y="11" width="80" height="75" rx="24" fill="#c9e29d"/>
          <path d="M71 41v8m29-8v8m-21 7q7 9 14 0" stroke="#274b34" strokeWidth="5" strokeLinecap="round"/>
          <path d="M60 56h8m35 0h8" stroke="#ed9872" strokeWidth="5" strokeLinecap="round"/>
        </g>
        <circle cx="150" cy="62" r="34" fill="#ec9154"/>
        <circle cx="150" cy="58" r="33" fill="#ffbd70"/>
        <path d="M148 27q-18-1-20-19 21 0 20 19m3 0q3-22 25-19-5 20-25 19" fill="#518357"/>
        <path d="M135 52v6m21-6 6 4-6 3m-16 6q6 8 12 0" stroke="#503a29" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M22 30q2 14 14 15-12 2-14 16-2-14-14-16 12-1 14-15M201 10q2 12 13 14-11 1-13 14-2-13-13-14 11-2 13-14" fill="#dba342"/>
        <path d="m196 61 12-6m-10 16 14 1M28 71l7 6" stroke="#709251" strokeWidth="4" strokeLinecap="round"/>
      </svg>
    </div>
  )
}

export function LibraryFilters<T extends string>({ label, options, selected, onSelect, total }: {
  label: string
  options: readonly T[]
  selected: T
  onSelect: (category: T) => void
  total: number
}) {
  return (
    <div className="home-filters" id="game-library-title" tabIndex={-1} role="group" aria-label={label}>
      {options.map((category, index) => (
        <button key={category} type="button" aria-pressed={selected === category} onClick={() => onSelect(category)}>
          {category}{index === 0 && <span aria-hidden="true">{total}</span>}
        </button>
      ))}
    </div>
  )
}

type LibraryCardProps = {
  game: GameDefinition
  name: string
  description: string
  category: string
  index: number
  record?: ReactNode
} & ({ href: string, onOpen?: never } | { onOpen: () => void, href?: never })

export function LibraryCard({ game, name, description, category, index, record, href, onOpen }: LibraryCardProps) {
  const slug = game.route.slice('/games/'.length)
  const preview = href && game.id === 'secondSense' ? 'en-second-sense' : slug
  return (
    <a className="library-card library-target" data-game={game.id} href={href ?? toAppUrl(game.route)}
      aria-label={href ? `Play ${name}` : `開始 ${name}`}
      onClick={event => {
        if (!onOpen || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        onOpen()
      }}>
      <img src={`${import.meta.env.BASE_URL}game-previews/${preview}.webp`} width="640" height="320"
        alt="" loading={index < 3 ? 'eager' : 'lazy'} fetchPriority={index === 0 ? 'high' : undefined} />
      <div className="library-copy">
        <span className="library-category">{category}</span>
        <h2>{name}</h2>
        <p>{description}</p>
        {record && <div className="library-record">{record}</div>}
        <span className="library-arrow" aria-hidden="true">↗</span>
      </div>
    </a>
  )
}
