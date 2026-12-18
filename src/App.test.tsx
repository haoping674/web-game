// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const pwaMock = vi.hoisted(() => ({ updateAvailable: false, applyUpdate: vi.fn().mockResolvedValue(undefined) }))
vi.mock('./hooks/usePwaUpdate', () => ({
  usePwaUpdate: () => ({ ...pwaMock, offlineReady: false }),
}))

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? false : false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => null),
  })
})

beforeEach(() => {
  pwaMock.updateAvailable = false
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(cleanup)

async function startColorLinks(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: /開始串聯/ }))
  fireEvent.click(await screen.findByRole('button', { name: '略過說明並開始' }))
}

describe('platform routing and lazy game lifecycle', () => {
  it('opens Length Sense from the feeling category and cancels for shared settings', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '憑感覺' }))
    fireEvent.click(screen.getByRole('link', { name: '開始 長感挑戰' }))
    fireEvent.change(await screen.findByRole('slider', { name: '調整線段長度' }), { target: { value: '3' } })
    expect(screen.getByRole('button', { name: '確認這個長度' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '共用設定' }))
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.getByRole('button', { name: '重新開始' })).toBeInTheDocument()
    expect(screen.queryByRole('slider', { name: '調整線段長度' })).toBeNull()
    expect(JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.lengthSense.gamesPlayed).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    expect(screen.getByRole('heading', { name: '長感挑戰' })).toBeInTheDocument()
  })
  it('opens Second Sense from its category and cancels a round when opening shared settings', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '憑感覺' }))
    fireEvent.click(screen.getByRole('link', { name: '開始 秒感挑戰' }))
    fireEvent.click(await screen.findByRole('button', { name: '開始計時' }))
    expect(screen.getByRole('button', { name: '停止計時' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '共用設定' }))
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.getByRole('button', { name: '開始計時' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.secondSense.gamesPlayed).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    expect(screen.getByRole('heading', { name: '秒感挑戰' })).toBeInTheDocument()
  })
  it('shows one global update notice on idle pages and settings, hides it during rounds, and restores it in the lobby', async () => {
    pwaMock.updateAvailable = true
    render(<App />)
    expect(document.querySelectorAll('.pwa-update')).toHaveLength(1)
    fireEvent.click(screen.getByRole('link', { name: '開始 Color Links' }))
    await screen.findByRole('button', { name: /開始串聯/ }, { timeout: 5000 })
    expect(document.querySelectorAll('.pwa-update')).toHaveLength(1)
    await startColorLinks()
    expect(document.querySelector('.pwa-update')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '共用設定' }))
    expect(document.querySelectorAll('.pwa-update')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(document.querySelector('.pwa-update')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    expect(document.querySelectorAll('.pwa-update')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '稍後' }))
    fireEvent.click(screen.getByRole('link', { name: '開始 Color Links' }))
    await screen.findByRole('button', { name: /開始串聯/ })
    expect(document.querySelector('.pwa-update')).toBeNull()
  })
  it('opens Slide Ten, uses the full board, scores a pair, and pauses for shared settings', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: '開始 滑滑湊十' }))
    fireEvent.click(await screen.findByRole('button', { name: /開始滑滑湊十/ }))
    const board = screen.getByRole('grid', { name: '滑滑湊十水果棋盤' })
    expect(board).toHaveAttribute('aria-rowcount', '10')
    expect(board).toHaveAttribute('aria-colcount', '17')
    expect(board.querySelectorAll('[role=gridcell]')).toHaveLength(170)
    expect(board.querySelector('[data-hint="opening"]')).toBeInTheDocument()
    expect(board.querySelectorAll('.slide-cell.is-highlighted')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: '第 1 列第 2 格，水果 4' }), { detail: 0 })
    fireEvent.click(screen.getByRole('button', { name: '向右滑動' }))
    expect(screen.getByTestId('slide-score')).toHaveTextContent('2')
    expect(board.querySelector('.is-hint-trail')).toBeNull()
    expect(board.querySelector('.slide-cell.is-highlighted')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '共用設定' }))
    expect(screen.getByRole('dialog', { name: '共用遊戲設定' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: '滑滑湊十已暫停' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.getByRole('dialog', { name: '滑滑湊十已暫停' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '繼續遊戲' }))
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    expect(screen.getByRole('heading', { name: '滑滑湊十' })).toBeInTheDocument()
  })
  it('settles Slide Ten once when full and starts a clean replay', async () => {
    window.history.replaceState(null, '', '/games/slide-ten')
    render(<App />)
    const startButton = await screen.findByRole('button', { name: /開始滑滑湊十/ })
    vi.useFakeTimers()
    try {
      fireEvent.click(startButton)
      fireEvent.click(screen.getByRole('button', { name: '第 1 列第 2 格，水果 4' }), { detail: 0 })
      fireEvent.click(screen.getByRole('button', { name: '向左滑動' }))
      expect(screen.getByText('這個方向沒有遇到其他水果。')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '第 1 列第 1 格，水果 4' }), { detail: 0 })
      fireEvent.click(screen.getByRole('button', { name: '向右滑動' }))
      act(() => { vi.advanceTimersByTime(4_999) })
      expect(document.querySelector('.is-hint-trail')).toBeNull()
      act(() => { vi.advanceTimersByTime(1) })
      expect(document.querySelector('[data-hint="auto"]')).toBeInTheDocument()
      expect(document.querySelectorAll('.slide-cell.is-highlighted')).toHaveLength(1)
      act(() => { vi.advanceTimersByTime(160_000) })
      expect(screen.getByRole('dialog', { name: '滑滑湊十遊戲結束' })).toBeInTheDocument()
      expect(screen.getByRole('region', { name: '滑滑湊十 · 消除數' })).toBeInTheDocument()
      const progress = JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.slideTen
      expect(progress).toMatchObject({ highScore: 2, gamesPlayed: 1 })
      act(() => { vi.advanceTimersByTime(10_000) })
      expect(JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.slideTen.gamesPlayed).toBe(1)
      fireEvent.click(screen.getByRole('button', { name: '再玩一次' }))
      expect(screen.queryByRole('dialog', { name: '滑滑湊十遊戲結束' })).toBeNull()
      expect(screen.getByTestId('slide-score')).toHaveTextContent('0')
      expect(document.querySelector('[data-hint="opening"]')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '第 1 列第 2 格，水果 4' })).toBeInTheDocument()
    } finally {
      cleanup()
      vi.useRealTimers()
    }
  })
  it('opens Ashbound, fights, resumes after navigation, and settles retirement once', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: '開始 灰燼墓誌' }))
    fireEvent.click(await screen.findByRole('button', { name: /喚醒守墓人/ }))
    fireEvent.click(screen.getByRole('button', { name: /亡者迴廊/ }))
    fireEvent.click(screen.getByRole('button', { name: '破墓重斬' }))
    expect(screen.getByRole('button', { name: '破墓重斬，冷卻 2 回合' })).toBeDisabled()
    const saveBefore = localStorage.getItem('orchard-ashbound-v1')
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    fireEvent.click(screen.getByRole('link', { name: '開始 灰燼墓誌' }))
    expect(await screen.findByRole('button', { name: '破墓重斬，冷卻 2 回合' })).toBeDisabled()
    expect(localStorage.getItem('orchard-ashbound-v1')).toBe(saveBefore)
    fireEvent.click(screen.getByRole('button', { name: '結束這次遠征' }))
    fireEvent.click(screen.getByRole('button', { name: '繼續遠征' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '結束這次遠征' }))
    fireEvent.click(screen.getByRole('button', { name: '確認結束並結算' }))
    expect(screen.getByRole('heading', { name: '此身長眠。餘火不滅。' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /返回墓前/ }))
    expect(JSON.parse(localStorage.getItem('orchard-ashbound-v1')!).runs).toBe(1)
    expect(screen.getByRole('button', { name: /喚醒守墓人/ })).toBeInTheDocument()
  })
  it('opens Sprout Island from the lobby, merges residents, and keeps progress on return', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: '開始 芽芽小島' }))
    fireEvent.click(await screen.findByRole('button', { name: '第 1 格，等級 1 豆豆芽' }))
    fireEvent.click(screen.getByRole('button', { name: '第 2 格，等級 1 豆豆芽，可合成' }))
    expect(screen.getByRole('button', { name: '第 2 格，等級 2 小葉球' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    fireEvent.click(screen.getByRole('link', { name: '開始 芽芽小島' }))
    expect(await screen.findByRole('button', { name: '第 2 格，等級 2 小葉球' })).toBeInTheDocument()
  })
  it('shows a gameplay preview for every card, including after filtering', () => {
    render(<App />)
    const games = screen.getByRole('region', { name: '選擇遊戲' })
    const previews = () => Array.from(games.querySelectorAll('img'))
    expect(previews()).toHaveLength(screen.getAllByRole('link', { name: /^開始 / }).length)
    expect(games.querySelectorAll('a[href^="/games/"]')).toHaveLength(12)
    expect(screen.getByRole('link', { name: '開始 Orchard Ten' })).toHaveAttribute('href', '/games/fruit-sum')
    expect(previews()[0]).toHaveAttribute('fetchpriority', 'high')
    expect(previews().at(-1)).toHaveAttribute('loading', 'lazy')
    fireEvent.click(screen.getByRole('button', { name: '解解壓' }))
    expect(previews().map(image => image.getAttribute('src'))).toEqual([
      '/game-previews/window-wipe.webp', '/game-previews/cola-shake.webp', '/game-previews/tissue-roll.webp',
    ])
    fireEvent.click(screen.getByRole('button', { name: '全部遊戲' }))
    expect(screen.getByRole('link', { name: '開始 Orchard Ten' })).toBeInTheDocument()
  })
  it('routes a game card to its registered game', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Orchard Ten' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Color Links' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: '開始 Color Links' }))
    expect(window.location.pathname).toBe('/games/color-links')
  })

  it('opens both game URLs directly and preserves history navigation', async () => {
    window.history.replaceState(null, '', '/games/color-links')
    const view = render(<App />)
    expect(await screen.findByRole('button', { name: /開始串聯/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    expect(await screen.findByRole('heading', { name: 'Color Links' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')

    window.history.pushState(null, '', '/games/fruit-sum')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(await screen.findByRole('button', { name: /開始經典模式/ }, { timeout: 5_000 })).toBeInTheDocument()
    view.unmount()
  })

  it('cleans the Color Links timer when returning to the home page', async () => {
    window.history.replaceState(null, '', '/games/color-links')
    const clearTimeoutSpy = vi.spyOn(window, 'clearTimeout')
    render(<App />)
    await startColorLinks()
    expect(await screen.findByRole('grid', { name: 'Color Links 色彩棋盤' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '遊戲廳' }))
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(clearTimeoutSpy).toHaveBeenCalled()
    clearTimeoutSpy.mockRestore()
  })

  it('pauses an active game while shared settings owns focus', async () => {
    window.history.replaceState(null, '', '/games/color-links')
    render(<App />)
    await startColorLinks()
    fireEvent.click(screen.getByRole('button', { name: '共用設定' }))
    expect(screen.getByRole('dialog', { name: '共用遊戲設定' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Color Links 已暫停' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(screen.getByRole('dialog', { name: 'Color Links 已暫停' })).toBeInTheDocument()
  })

  it('keeps native keyboard activation for cards and shared controls', () => {
    render(<App />)
    const colorCard = screen.getByRole('link', { name: '開始 Color Links' })
    colorCard.focus()
    fireEvent.keyDown(colorCard, { key: 'Enter' })
    fireEvent.click(colorCard)
    expect(window.location.pathname).toBe('/games/color-links')
  })
})

describe('English game entry points', () => {
  it('plays Second Sense and keeps the English home route and shared local records', async () => {
    window.history.replaceState(null, '', '/en/games/second-sense')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Start timer' }))
    expect(screen.getByText('Count in your head. Stop when it feels right.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Stop timer' }))
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.secondSense.gamesPlayed).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Back to games' }))
    expect(window.location.pathname).toBe('/en')
    expect(screen.getByRole('link', { name: 'Play Second Sense' })).toHaveAttribute('href', '/en/games/second-sense')
    expect(screen.getByRole('link', { name: '繁體中文' })).toHaveAttribute('href', '/')
    expect(document.documentElement.lang).toBe('en')
  })

  it('opens the English Orchard Ten tutorial and pause controls', async () => {
    window.history.replaceState(null, '', '/en/games/fruit-sum')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Start Classic mode/ }))
    expect(await screen.findByRole('dialog', { name: 'Tutorial' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pause game' }))
    expect(screen.getByRole('dialog', { name: 'Game paused' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Shared settings' }))
    expect(screen.getByRole('heading', { name: 'Shared settings' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('dialog', { name: 'Game paused' })).toBeInTheDocument()
  })
})

describe('English senses and brain teaser games', () => {
  it('shows Color Links results and image sharing after the time limit', async () => {
    window.history.replaceState(null, '', '/en/games/color-links')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Start linking/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Skip and play' }))
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31000)
    try {
      expect(await screen.findByRole('dialog', { name: 'Color Links results' }, { timeout: 3000 })).toBeInTheDocument()
      expect(document.querySelector('.result-ticket-number')).toHaveTextContent('0tiles')
      fireEvent.click(screen.getByRole('button', { name: 'Share results' }))
      expect(screen.getByRole('dialog', { name: 'Share this round' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Download card' })).toBeInTheDocument()
    } finally { clock.mockRestore() }
  })

  it('shows Slide Ten results once and returns to the English game library', async () => {
    window.history.replaceState(null, '', '/en/games/slide-ten')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Play Slide Ten/ }))
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 300000)
    try {
      expect(await screen.findByRole('dialog', { name: 'Slide Ten game over' })).toBeInTheDocument()
      expect(JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.slideTen.gamesPlayed).toBe(1)
      fireEvent.click(screen.getByRole('button', { name: 'Back to games' }))
      expect(window.location.pathname).toBe('/en')
    } finally { clock.mockRestore() }
  })
  it('filters all six games by the two English categories', () => {
    window.history.replaceState(null, '', '/en')
    render(<App />)
    expect(screen.getAllByRole('link', { name: /^Play / })).toHaveLength(6)
    fireEvent.click(screen.getByRole('button', { name: 'Trust your senses' }))
    expect(screen.getAllByRole('link', { name: /^Play / })).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Play Length Sense' })).toHaveAttribute('href', '/en/games/length-sense')
    expect(screen.getByRole('link', { name: 'Play Shape Sense' })).toHaveAttribute('href', '/en/games/shape-sense')
    fireEvent.click(screen.getByRole('button', { name: 'Brain teasers' }))
    expect(screen.getAllByRole('link', { name: /^Play / })).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Play Slide Ten' })).toHaveAttribute('href', '/en/games/slide-ten')
  })

  it('opens Shape Sense with English controls and a guide', async () => {
    window.history.replaceState(null, '', '/en/games/shape-sense')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Shape Sense', level: 1 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Equilateral triangle' }))
    expect(screen.getByRole('button', { name: 'Equilateral triangle' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Equilateral triangle personal best' })).toBeInTheDocument()
    expect(screen.getByLabelText('Drawing area')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Shape Sense play guide' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '繁體中文' })).toHaveAttribute('href', '/games/shape-sense')
  })

  it('confirms an English Length Sense attempt and saves the shared record', async () => {
    window.history.replaceState(null, '', '/en/games/length-sense')
    render(<App />)
    fireEvent.change(await screen.findByRole('slider', { name: 'Adjust line length' }), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm length' }))
    expect(screen.getByRole('heading', { name: 'Perfect estimation!' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('orchard-arcade-v1')!).games.lengthSense.gamesPlayed).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }))
    expect(screen.getByRole('link', { name: '繁體中文' })).toHaveAttribute('href', '/games/length-sense')
  })

  it('opens the English Color Links tutorial, board and pause dialog', async () => {
    window.history.replaceState(null, '', '/en/games/color-links')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Start linking/ }))
    expect(screen.getByRole('dialog', { name: 'Color Links tutorial' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('heading', { name: 'Connect two matching signals' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Link the matching tiles' }))
    expect(screen.getByRole('status')).toHaveTextContent('Linked! The tiles on both sides cleared.')
    expect(screen.queryByRole('button', { name: 'Pause game' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Skip and play' }))
    expect(screen.getByRole('grid', { name: 'Color Links board' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pause game' }))
    expect(screen.getByRole('dialog', { name: 'Color Links paused' })).toBeInTheDocument()
  })

  it('opens Slide Ten in English and keeps its guide and help in English', async () => {
    window.history.replaceState(null, '', '/en/games/slide-ten')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: /Play Slide Ten/ }))
    expect(screen.getByRole('grid', { name: 'Slide Ten fruit board' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'How to play' }))
    expect(screen.getByRole('dialog', { name: 'How to play Slide Ten' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.getByRole('dialog', { name: 'Slide Ten paused' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Slide Ten play guide' })).toBeInTheDocument()
  })
})
