// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { AUTO_HINT_DELAY_MS, HINT_DURATION_MS } from '../game/constants'
import type { GameAction } from '../game/gameReducer'
import type { GameSettings, GameState } from '../game/types'
import { GameBoard } from './GameBoard'
import { GameScreen } from './GameScreen'

const settings: GameSettings = { soundEnabled: false, volume: 0.5, animationsEnabled: true, animationIntensity: 'full', lowStimulus: false, hapticsEnabled: false, showSelectionHelp: true }
const board = [[1, 9], [null, 2]]
const playingGame: GameState = { mode: 'classic', board, score: 12, clearedFruitCount: 12, secondsLeft: 42, nextTickAt: Date.now() + 1_000, status: 'playing', combo: 2, bestCombo: 3, comboDeadline: Date.now() + 2_000, successfulMoves: 1, invalidMoves: 0, hintsUsed: 0, systemReshuffles: 0 }

afterEach(() => { cleanup(); vi.useRealTimers() })

beforeAll(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { configurable: true, value: vi.fn(() => null) })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn().mockImplementation(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  })
})

function gameScreen(game: GameState, dispatch = vi.fn<(action: GameAction) => void>()) {
  return <GameScreen game={game} dispatch={dispatch} settings={settings} tutorialOpen={false} onPause={vi.fn()} onRestart={vi.fn()} onOpenSettings={vi.fn()} networkNotice={null} />
}

describe('paused board privacy', () => {
  it('removes every fruit, empty cell, hint, and board control from the paused DOM', () => {
    const paused = { ...playingGame, status: 'paused', nextTickAt: 650, comboDeadline: 1_650 } satisfies GameState
    const { container } = render(gameScreen(paused))
    expect(screen.queryByRole('grid')).toBeNull()
    expect(container.querySelector('.fruit-cell')).toBeNull()
    expect(container.querySelector('.is-empty')).toBeNull()
    expect(container.querySelector('.selection-overlay')).toBeNull()
    expect(container.querySelector('.paused-board')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /提示/ })).toBeNull()
    expect(container.querySelector('.play-screen')).toHaveAttribute('inert')
    expect(container.querySelector('.play-screen')).toHaveAttribute('aria-hidden', 'true')
    for (const control of container.querySelectorAll<HTMLButtonElement>('.play-topbar button, .icon-button')) {
      expect(control).toBeDisabled()
    }
  })

  it('restores the unchanged board only after play resumes', () => {
    const paused = { ...playingGame, status: 'paused', nextTickAt: 650, comboDeadline: 1_650 } satisfies GameState
    const { container, rerender } = render(gameScreen(paused))
    rerender(gameScreen(playingGame))
    expect(screen.getByRole('grid', { name: '水果數字棋盤' })).toBeInTheDocument()
    expect(container.querySelectorAll('.fruit-cell')).toHaveLength(4)
    expect(screen.getByText('9')).toBeInTheDocument()
  })
})

describe('selection cancellation', () => {
  it('uses fixed grid tracks so clearing an entire row cannot resize the board', () => {
    const fullBoard = Array.from({ length: 10 }, () => Array<number>(17).fill(1))
    const clearedRowBoard = fullBoard.map((row, index) => index === 4 ? row.map(() => null) : row)
    const { rerender, container } = render(<GameBoard board={fullBoard} />)
    const grid = within(container).getByRole('grid')

    expect(grid).toHaveStyle({
      gridTemplateColumns: 'repeat(17, minmax(0, 1fr))',
      gridTemplateRows: 'repeat(10, minmax(0, 1fr))',
    })

    rerender(<GameBoard board={clearedRowBoard} />)
    expect(grid).toHaveStyle({
      gridTemplateColumns: 'repeat(17, minmax(0, 1fr))',
      gridTemplateRows: 'repeat(10, minmax(0, 1fr))',
    })
  })

  it('supports a vertical single-touch selection', () => {
    const verticalBoard = Array.from({ length: 10 }, () => Array<null | number>(17).fill(null))
    verticalBoard[0]![0] = 4
    verticalBoard[1]![0] = 6
    const onSelectionEnd = vi.fn()
    const { container } = render(<GameBoard board={verticalBoard} onSelectionEnd={onSelectionEnd} />)
    const grid = within(container).getByRole('grid')
    vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 170, bottom: 100, width: 170, height: 100, toJSON: () => ({}) })
    fireEvent.pointerDown(grid, { pointerId: 3, pointerType: 'touch', clientX: 5, clientY: 5 })
    fireEvent.pointerMove(grid, { pointerId: 3, pointerType: 'touch', clientX: 5, clientY: 15 })
    fireEvent.pointerUp(grid, { pointerId: 3, pointerType: 'touch', clientX: 5, clientY: 15 })
    expect(onSelectionEnd).toHaveBeenCalledWith({ start: { row: 0, column: 0 }, end: { row: 1, column: 0 } }, 10)
  })

  it('does not submit a drag that is disabled before pointerup', () => {
    const onSelectionEnd = vi.fn()
    const { container, rerender } = render(<GameBoard board={board} onSelectionEnd={onSelectionEnd} />)
    const grid = within(container).getByRole('grid')
    vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, toJSON: () => ({}) })
    fireEvent.pointerDown(grid, { pointerId: 1, clientX: 10, clientY: 10 })
    rerender(<GameBoard board={board} onSelectionEnd={onSelectionEnd} disabled />)
    fireEvent.pointerUp(grid, { pointerId: 1, clientX: 190, clientY: 90 })
    expect(onSelectionEnd).not.toHaveBeenCalled()
  })

  it('treats pointer cancellation as cancellation, never as a completed move', () => {
    const onSelectionEnd = vi.fn()
    const { container } = render(<GameBoard board={board} onSelectionEnd={onSelectionEnd} />)
    const grid = within(container).getByRole('grid')
    vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, toJSON: () => ({}) })
    fireEvent.pointerDown(grid, { pointerId: 2, clientX: 10, clientY: 10 })
    fireEvent.pointerCancel(grid, { pointerId: 2 })
    expect(onSelectionEnd).not.toHaveBeenCalled()
  })

  it('cancels immediately on a second touch and resumes only after every touch leaves', () => {
    const onSelectionEnd = vi.fn()
    const { container } = render(<GameBoard board={board} onSelectionEnd={onSelectionEnd} />)
    const grid = within(container).getByRole('grid')
    vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, toJSON: () => ({}) })
    fireEvent.pointerDown(grid, { pointerId: 10, pointerType: 'touch', clientX: 5, clientY: 5 })
    expect(container.querySelector('.selection-overlay')).not.toBeNull()
    fireEvent.pointerDown(grid, { pointerId: 11, pointerType: 'touch', clientX: 15, clientY: 5 })
    expect(container.querySelector('.selection-overlay')).toBeNull()
    expect(grid).toHaveAttribute('data-multi-pointer-blocked', 'true')
    fireEvent.pointerUp(grid, { pointerId: 11, pointerType: 'touch', clientX: 15, clientY: 5 })
    fireEvent.pointerUp(grid, { pointerId: 10, pointerType: 'touch', clientX: 5, clientY: 5 })
    expect(onSelectionEnd).not.toHaveBeenCalled()
    expect(grid).not.toHaveAttribute('data-multi-pointer-blocked')
    fireEvent.pointerDown(grid, { pointerId: 12, pointerType: 'touch', clientX: 5, clientY: 5 })
    fireEvent.pointerUp(grid, { pointerId: 12, pointerType: 'touch', clientX: 15, clientY: 5 })
    expect(onSelectionEnd).toHaveBeenCalledWith({ start: { row: 0, column: 0 }, end: { row: 0, column: 1 } }, 10)
  })

  it('submits the last in-board selection when the captured pointer ends outside the board', () => {
    const onSelectionEnd = vi.fn()
    const { container } = render(<GameBoard board={board} onSelectionEnd={onSelectionEnd} />)
    const grid = within(container).getByRole('grid')
    vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, toJSON: () => ({}) })
    fireEvent.pointerDown(grid, { pointerId: 20, pointerType: 'touch', clientX: 5, clientY: 5 })
    fireEvent.pointerMove(grid, { pointerId: 20, pointerType: 'touch', clientX: 15, clientY: 5 })
    fireEvent.pointerMove(grid, { pointerId: 20, pointerType: 'touch', clientX: 260, clientY: 5 })
    fireEvent.pointerUp(grid, { pointerId: 20, pointerType: 'touch', clientX: 260, clientY: 5 })
    expect(onSelectionEnd).toHaveBeenCalledWith({ start: { row: 0, column: 0 }, end: { row: 0, column: 1 } }, 10)
    expect(container.querySelector('.selection-overlay')).toBeNull()
  })
})

describe('successful-clear effects', () => {
  it('creates exactly one fruit explosion for an exact-ten keyboard selection', async () => {
    const dispatch = vi.fn<(action: GameAction) => void>()
    const { container } = render(gameScreen(playingGame, dispatch))
    const grid = within(container).getByRole('grid')

    fireEvent.keyDown(grid, { key: 'Enter' })
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    fireEvent.keyDown(grid, { key: 'Enter' })

    await waitFor(() => expect(container.querySelectorAll('.combo-burst')).toHaveLength(1))
    expect(container.querySelector('.fruit-particle-canvas')).toBeInTheDocument()
    expect(container.querySelectorAll('.fruit-particle')).toHaveLength(0)
    expect(container.querySelector('.particle-layer')).toHaveAttribute('data-active-bursts', '1')
    expect(container.querySelector('.combo-evaluation')).toHaveTextContent('Juicy')
    expect(container.querySelector('.combo-evaluation')).toHaveClass('is-visible')
    expect(container.querySelector('.rating-pop')).toBeNull()
    expect(dispatch.mock.calls.filter(([action]) => action.type === 'select')).toHaveLength(1)
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'select', rect: { start: { row: 0, column: 0 }, end: { row: 0, column: 1 } } }))
  })

  it('does not create an explosion for an invalid keyboard selection', async () => {
    const dispatch = vi.fn<(action: GameAction) => void>()
    const { container } = render(gameScreen(playingGame, dispatch))
    const grid = within(container).getByRole('grid')

    fireEvent.keyDown(grid, { key: 'Enter' })
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    fireEvent.keyDown(grid, { key: 'Enter' })

    await Promise.resolve()
    expect(container.querySelector('.combo-burst')).toBeNull()
    expect(container.querySelector('.particle-layer')).toBeNull()
    expect(dispatch).toHaveBeenCalledOnce()
  })
})

describe('automatic no-move recovery', () => {
  it('dispatches one free system reshuffle and hides the manual reshuffle control', async () => {
    const dispatch = vi.fn<(action: GameAction) => void>()
    render(gameScreen({ ...playingGame, board: [[4, 4]] }, dispatch))
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'reshuffle' }))
    expect(dispatch.mock.calls.filter(([action]) => action.type === 'reshuffle')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /免費重排|無法重排/ })).toBeNull()
    expect(screen.getByText('偵測到無解，正在自動重排')).toBeInTheDocument()
  })

  it('does not repeat a no-move reshuffle when random values cannot create a move', async () => {
    const dispatch = vi.fn<(action: GameAction) => void>()
    const noMoveGame = { ...playingGame, board: [[2, null, 3, 3]], successfulMoves: 4 } satisfies GameState
    const { rerender } = render(gameScreen(noMoveGame, dispatch))
    await waitFor(() => expect(dispatch).toHaveBeenCalledWith({ type: 'reshuffle' }))

    rerender(gameScreen({ ...noMoveGame, board: [[3, null, 2, 3]], systemReshuffles: 1 }, dispatch))
    await Promise.resolve()

    expect(dispatch.mock.calls.filter(([action]) => action.type === 'reshuffle')).toHaveLength(1)
  })

  it('does not auto-refresh a board with fewer than two remaining fruit', async () => {
    const dispatch = vi.fn<(action: GameAction) => void>()
    render(gameScreen({ ...playingGame, board: [[4, null]] }, dispatch))
    await Promise.resolve()
    expect(dispatch.mock.calls.some(([action]) => action.type === 'reshuffle')).toBe(false)
    expect(screen.getByText('剩餘水果不足以組成矩形')).toBeInTheDocument()
  })
})

describe('playable mode HUD', () => {
  it('keeps keyboard selection working in the last second and clears cues on pause, finish, and restart', () => {
    const dispatch = vi.fn<(action: GameAction) => void>()
    const lastSecond = { ...playingGame, secondsLeft: 1 }
    const { container, rerender } = render(gameScreen(lastSecond, dispatch))
    expect(container.querySelector('.board-frame')).toHaveAttribute('data-countdown-phase', 'critical')
    expect(container.querySelector('.timer-countdown')).toHaveAttribute('data-countdown-phase', 'critical')
    const grid = screen.getByRole('grid')
    fireEvent.keyDown(grid, { key: 'Enter' })
    fireEvent.keyDown(grid, { key: 'ArrowRight' })
    fireEvent.keyDown(grid, { key: 'Enter' })
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'select', rect: { start: { row: 0, column: 0 }, end: { row: 0, column: 1 } } }))
    rerender(gameScreen({ ...lastSecond, status: 'paused' }, dispatch))
    expect(container.querySelector('.board-countdown-ring')).toBeNull()
    rerender(gameScreen({ ...lastSecond, status: 'finished' }, dispatch))
    expect(container.querySelector('.board-countdown-ring')).toBeNull()
    rerender(gameScreen({ ...playingGame, secondsLeft: 120 }, dispatch))
    expect(container.querySelector('.board-frame')).toHaveAttribute('data-countdown-phase', 'idle')
    expect(container.querySelector('.board-countdown-announcement')).toBeEmptyDOMElement()
  })

  it.each([
    { lowStimulus: true },
    { animationsEnabled: false },
    { animationIntensity: 'reduced' as const },
    { animationIntensity: 'off' as const },
  ])('keeps a static critical cue with motion settings %j', (overrides) => {
    const props = gameScreen({ ...playingGame, secondsLeft: 4 }).props
    const { container } = render(<GameScreen {...props} settings={{ ...settings, ...overrides }} />)
    expect(container.querySelector('.board-frame')).toHaveAttribute('data-countdown-phase', 'critical')
    expect(container.querySelector('.board-countdown-ring')).toHaveAttribute('data-animated', 'false')
    expect(container.querySelector('.board-countdown-badge')).toHaveTextContent('剩 4 秒')
  })

  it('shows the Classic mode and automatic hint instructions', () => {
    render(gameScreen(playingGame))
    expect(document.querySelector('.mode-chip')).toHaveTextContent('CLASSIC')
    expect(document.querySelector('.board-actions button')).toBeNull()
    expect(screen.getByText('連續 5 秒未成功消除，自動提示')).toBeInTheDocument()
  })

  it('keeps the Combo feedback slot in the HUD and outside the board overlay', () => {
    const { container } = render(gameScreen(playingGame))
    const feedback = container.querySelector('.combo-evaluation')
    expect(feedback).toBeInTheDocument()
    expect(feedback).not.toHaveClass('is-visible')
    expect(container.querySelector('.game-board .combo-evaluation')).toBeNull()
    expect(feedback).toHaveAttribute('role', 'status')
  })

  it('shows persistent Fruit Flow state in the HUD, never inside the board', () => {
    const { container } = render(gameScreen({ ...playingGame, combo: 10, bestCombo: 10 }))
    expect(container.querySelector('.hud .combo-evaluation')).toHaveTextContent('Fruit Flow')
    expect(container.querySelector('.game-board')).not.toHaveTextContent('Fruit Flow')
    expect(container.querySelector('.flow-state-overlay')).toBeNull()
  })
})


describe('automatic hints after no successful clear', () => {
  it('shows the opening rectangle while the clock runs, then restores it on a new round', () => {
    vi.useFakeTimers()
    const dispatch = vi.fn<(action: GameAction) => void>()
    const opening = { ...playingGame, combo: 0, comboDeadline: null, successfulMoves: 0, nextTickAt: Date.now() + 1_000 }
    const { container, rerender } = render(gameScreen(opening, dispatch))
    expect(container.querySelector('.is-opening-hint')).toBeInTheDocument()
    expect(screen.getByRole('grid')).toHaveAccessibleDescription(/第 1 列第 1 欄.*第 1 列第 2 欄/)
    act(() => vi.advanceTimersByTime(1_000))
    expect(dispatch).toHaveBeenCalledWith({ type: 'tick', now: expect.any(Number) })
    rerender(gameScreen({ ...opening, successfulMoves: 1 }, dispatch))
    expect(container.querySelector('.is-opening-hint')).toBeNull()
    rerender(gameScreen({ ...opening, board: [[4, 6]] }, dispatch))
    expect(container.querySelector('.is-opening-hint')).toBeInTheDocument()
  })

  it('hints after five seconds despite invalid selections and countdown ticks, without a quota', () => {
    vi.useFakeTimers()
    const dispatch = vi.fn<(action: GameAction) => void>()
    const game = { ...playingGame, combo: 0, comboDeadline: null, nextTickAt: Date.now() + 1_000, hintsUsed: 3 }
    const { container, rerender } = render(gameScreen(game, dispatch))
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS - 1_000))
    expect(container.querySelector('.is-hint')).toBeNull()
    const grid = screen.getByRole('grid')
    fireEvent.keyDown(grid, { key: 'Enter' })
    fireEvent.keyDown(grid, { key: 'Enter' })
    rerender(gameScreen({ ...game, invalidMoves: 1, secondsLeft: 38 }, dispatch))
    act(() => vi.advanceTimersByTime(1_000))
    expect(container.querySelector('.is-hint')).not.toBeNull()
    expect(dispatch).toHaveBeenCalledWith({ type: 'use-hint' })
    act(() => vi.advanceTimersByTime(HINT_DURATION_MS))
    expect(container.querySelector('.is-hint')).toBeNull()
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS - HINT_DURATION_MS))
    expect(container.querySelector('.is-hint')).not.toBeNull()
  })

  it('removes stale hints and restarts the wait after a successful clear or board reset', () => {
    vi.useFakeTimers()
    const dispatch = vi.fn<(action: GameAction) => void>()
    const { container, rerender } = render(gameScreen(playingGame, dispatch))
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS))
    expect(container.querySelector('.is-hint')).not.toBeNull()
    rerender(gameScreen({ ...playingGame, board: [[null, null], [4, 6]], successfulMoves: 2 }, dispatch))
    expect(container.querySelector('.is-hint')).toBeNull()
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS - 1))
    expect(container.querySelector('.is-hint')).toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(container.querySelector('.is-hint')).not.toBeNull()
    expect(container.querySelector('.selection-overlay')).toHaveClass('is-success')
  })

  it('suspends assistance while paused and starts a fresh delay on resume', () => {
    vi.useFakeTimers()
    const dispatch = vi.fn<(action: GameAction) => void>()
    const { container, rerender } = render(gameScreen(playingGame, dispatch))
    act(() => vi.advanceTimersByTime(4_000))
    rerender(gameScreen({ ...playingGame, status: 'paused' }, dispatch))
    act(() => vi.advanceTimersByTime(10_000))
    expect(dispatch.mock.calls.some(([action]) => action.type === 'use-hint')).toBe(false)
    rerender(gameScreen(playingGame, dispatch))
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS - 1))
    expect(container.querySelector('.is-hint')).toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(container.querySelector('.is-hint')).not.toBeNull()
    rerender(gameScreen({ ...playingGame, status: 'finished' }, dispatch))
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS))
    expect(container.querySelector('.is-hint')).toBeNull()
    expect(dispatch.mock.calls.filter(([action]) => action.type === 'use-hint')).toHaveLength(1)
  })

  it('does not hint on an unsolvable board or during the tutorial', () => {
    vi.useFakeTimers()
    const dispatch = vi.fn<(action: GameAction) => void>()
    const { container, rerender } = render(gameScreen({ ...playingGame, board: [[1, 1]] }, dispatch))
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS))
    expect(container.querySelector('.is-hint')).toBeNull()
    const props = gameScreen(playingGame, dispatch).props
    rerender(<GameScreen {...props} tutorialOpen />)
    act(() => vi.advanceTimersByTime(AUTO_HINT_DELAY_MS))
    expect(dispatch.mock.calls.some(([action]) => action.type === 'use-hint')).toBe(false)
  })
})
