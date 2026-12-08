import { translate, isEnglish } from '../../app/translate'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { BoardCountdown } from '../../components/BoardCountdown'
import { getCountdownPhase } from '../../components/countdown'
import signalSparkUrl from '../../components/assets/signal-spark.png'
import type { CellPosition, ColorId, ColorLinksBoard, LocatedTile, MatchGroup } from './types'
import '../../components/pixel-clear-effect.css'

export const COLOR_META = {
  coral: { label: '珊瑚', symbol: '●', value: '#df715f' },
  amber: { label: '琥珀', symbol: '◆', value: '#d9a62e' },
  teal: { label: '松綠', symbol: '≋', value: '#327b77' },
  blue: { label: '湖藍', symbol: '＋', value: '#4a76a8' },
  plum: { label: '梅紫', symbol: '✦', value: '#8b668e' },
} as const satisfies Record<ColorId, { label: string; symbol: string; value: string }>

export type ColorLinksEffect = {
  id: number
  origin: CellPosition
  matches: MatchGroup[]
  points: number
}

export type ColorLinkTrace = { origin: CellPosition; targets: readonly LocatedTile[] }

type ColorLinksBoardProps = {
  board: ColorLinksBoard
  disabled?: boolean
  invalidTrace?: ColorLinkTrace | null
  suggestedMove?: Pick<ColorLinksEffect, 'origin' | 'matches'> | null
  effect?: ColorLinksEffect | null
  reducedMotion?: boolean
  countdownSeconds?: number
  onSelect?: (position: CellPosition) => void
}

function sameCell(left: CellPosition | null | undefined, right: CellPosition): boolean {
  return left?.row === right.row && left.column === right.column
}

function boardPosition(position: CellPosition, rows: number, columns: number, portrait: boolean) {
  const x = ((position.column + 0.5) / columns) * 100
  const y = ((position.row + 0.5) / rows) * 100
  return portrait ? { x: y, y: x } : { x, y }
}

function usePortraitLayout(): boolean {
  const query = '(max-width: 560px) and (orientation: portrait)'
  const readMatches = () => typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia(query).matches
  const [isPortrait, setIsPortrait] = useState(readMatches)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const media = window.matchMedia(query)
    const update = () => setIsPortrait(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  return isPortrait
}

function EffectLayer({ effect, rows, columns, portrait, reducedMotion }: {
  effect: ColorLinksEffect
  rows: number
  columns: number
  portrait: boolean
  reducedMotion: boolean
}) {
  const positionToPercentages = (position: CellPosition) => boardPosition(position, rows, columns, portrait)
  const origin = positionToPercentages(effect.origin)
  const originX = origin.x
  const originY = origin.y
  return (
    <div
      className={`color-effect-layer${reducedMotion ? ' is-reduced' : ''}`}
      data-effect-id={effect.id}
      data-testid="color-effect-layer"
      style={{ '--origin-x': `${originX}%`, '--origin-y': `${originY}%`, pointerEvents: 'none' } as CSSProperties}
      aria-hidden="true"
    >
      <span className="color-effect-core" />
      {effect.matches.flatMap((match) => {
        const meta = COLOR_META[match.color]
        return match.tiles.map((tile) => {
          const target = positionToPercentages(tile)
          const targetX = target.x
          const targetY = target.y
          const deltaX = targetX - originX
          const deltaY = targetY - originY
          const length = Math.hypot(deltaX, deltaY)
          const angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI)
          const style = {
            '--effect-color': meta.value,
            '--target-x': `${targetX}%`,
            '--target-y': `${targetY}%`,
            '--line-length': `${length}%`,
            '--line-angle': `${angle}deg`,
          } as CSSProperties
          return (
            <span key={`${match.color}-${tile.direction}`} className="color-effect-target" style={style}>
              <i className="color-link-line" />
              {reducedMotion
                ? <i className="color-target-pulse" />
                : <i className="pixel-clear-effect color-clear-spark" />}
            </span>
          )
        })
      })}
      <strong className="color-score-pop">+{effect.points}</strong>
    </div>
  )
}

export function ColorLinksBoard({
  board,
  disabled = false,
  invalidTrace = null,
  suggestedMove = null,
  effect = null,
  reducedMotion = false,
  countdownSeconds,
  onSelect,
}: ColorLinksBoardProps) {
  const countdownPhase = countdownSeconds === undefined ? undefined : getCountdownPhase(countdownSeconds, !disabled)
  const rows = board.length
  const columns = board[0]?.length ?? 0
  const portrait = usePortraitLayout()
  const lastPointerType = useRef('')
  const touch = useRef<{ pointerId: number; cell: HTMLButtonElement | null } | null>(null)

  // Hit-test touch coordinates directly, including the transposed portrait layout.
  const cellAtPointer = (event: PointerEvent<HTMLDivElement>) => {
    const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('.color-cell')
    return cell && event.currentTarget.contains(cell) ? cell : null
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    lastPointerType.current = event.pointerType
    if (event.pointerType !== 'touch') return
    touch.current = event.isPrimary
      ? { pointerId: event.pointerId, cell: cellAtPointer(event) }
      : null
  }

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch') return
    const started = touch.current
    touch.current = null
    if (disabled || !started || started.pointerId !== event.pointerId) return
    const cell = cellAtPointer(event)
    if (!cell || cell !== started.cell || cell.disabled) return
    onSelect?.({ row: Number(cell.dataset.row), column: Number(cell.dataset.column) })
  }

  const boardSize = `${columns} × ${rows}`
  const guide = invalidTrace ?? (suggestedMove && { origin: suggestedMove.origin, targets: suggestedMove.matches.flatMap(({ tiles }) => tiles) })
  const guideOrigin = guide && boardPosition(guide.origin, rows, columns, portrait)
  return (
    <div
      className="color-board-frame"
      data-countdown-phase={countdownPhase}
      data-board-size={boardSize}
      data-layout={portrait ? 'portrait' : 'landscape'}
      style={{ '--color-columns': columns, '--color-rows': rows } as CSSProperties}
    >
      {!reducedMotion ? <link rel="preload" href={signalSparkUrl} as="image" media="(prefers-reduced-motion: no-preference)" /> : null}
      {countdownSeconds !== undefined && countdownPhase !== undefined ? <BoardCountdown seconds={countdownSeconds} phase={countdownPhase} animated={!reducedMotion} /> : null}
      <div
        className={`color-links-board${portrait ? ' is-portrait' : ''}`}
        role="grid"
        aria-label={translate("Color Links 色彩棋盤")}
        aria-rowcount={rows}
        aria-colcount={columns}
        onPointerDownCapture={handlePointerDown}
        onPointerMoveCapture={(event) => {
          if (touch.current?.pointerId === event.pointerId && cellAtPointer(event) !== touch.current.cell) {
            touch.current = null
          }
        }}
        onPointerUpCapture={handlePointerUp}
        onPointerCancelCapture={() => { touch.current = null }}
        style={{ '--color-columns': columns, '--color-rows': rows } as CSSProperties}
      >
        {board.map((row, rowIndex) => (
          <div
            key={rowIndex}
            className="color-board-row"
            role="row"
            aria-rowindex={rowIndex + 1}
            style={portrait ? { '--color-row-index': rowIndex + 1 } as CSSProperties : undefined}
          >
            {row.map((cell, column) => {
              const position = { row: rowIndex, column }
              const meta = cell === null ? null : COLOR_META[cell]
              const isGuideCell = cell === null && sameCell(guide?.origin, position)
              const isOpeningCell = isGuideCell && !invalidTrace
              const isInvalid = isGuideCell && invalidTrace !== null
              const isGuideTarget = guide?.targets.some((tile) => sameCell(tile, position))
              const label = isEnglish()
                ? `Row ${rowIndex + 1}, column ${column + 1}, ${meta ? translate(meta.label) + ' tile' : 'empty'}`
                : `第 ${rowIndex + 1} 列第 ${column + 1} 欄，${meta ? `${meta.label}色塊` : '空格'}`
              return (
                <button
                  key={`${rowIndex}-${column}`}
                  type="button"
                  role="gridcell"
                  aria-colindex={column + 1}
                  data-row={rowIndex}
                  data-column={column}
                  aria-label={label}
                  aria-description={isOpeningCell ? translate('建議走法') : undefined}
                  className={`color-cell ${cell === null ? 'is-color-empty' : `is-color-tile color-${cell}`}${isInvalid ? ' is-invalid-link' : ''}${isOpeningCell ? ' is-opening-cell' : ''}${isGuideTarget ? invalidTrace ? ' is-invalid-target' : ' is-opening-match' : ''}`}
                  disabled={disabled || cell !== null}
                  onClick={(event) => {
                    // Touch submits on pointerup; keep keyboard/AT and mouse clicks.
                    if (event.detail === 0 || lastPointerType.current !== 'touch') onSelect?.(position)
                  }}
                >
                  {meta ? <span aria-hidden="true">{meta.symbol}</span> : isGuideCell ? <span aria-hidden="true">{isInvalid ? '×' : '⊙'}</span> : <span className="empty-cell-dot" aria-hidden="true" />}
                </button>
              )
            })}
          </div>
        ))}
        {guide && guideOrigin ? (
          <div className={`color-guide-lines ${invalidTrace ? 'color-invalid-links' : 'color-opening-links'}`} aria-hidden="true">
            {guide.targets.map((tile) => {
              const end = boardPosition(tile, rows, columns, portrait)
              return <i key={tile.direction} style={{
                left: `${Math.min(guideOrigin.x, end.x)}%`,
                top: `${Math.min(guideOrigin.y, end.y)}%`,
                width: `${Math.abs(guideOrigin.x - end.x)}%`,
                height: `${Math.abs(guideOrigin.y - end.y)}%`,
              }} />
            })}
          </div>
        ) : null}
      </div>
      {effect ? (
        <EffectLayer
          key={effect.id}
          effect={effect}
          rows={rows}
          columns={columns}
          portrait={portrait}
          reducedMotion={reducedMotion}
        />
      ) : null}
    </div>
  )
}
