// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findMatchesAtCell } from './board'
import { ColorLinksBoard, type ColorLinksEffect } from './ColorLinksBoard'
import type { ColorLinksBoard as Board } from './types'

const board: Board = [
  [null, 'coral', null],
  ['blue', null, 'blue'],
  [null, 'coral', null],
]

const effect: ColorLinksEffect = {
  id: 1,
  origin: { row: 1, column: 1 },
  matches: findMatchesAtCell(board, { row: 1, column: 1 }),
  points: 5,
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function mockTouchInput() {
  class TestPointerEvent extends MouseEvent {
    pointerId: number
    pointerType: string
    isPrimary: boolean
    constructor(type: string, options: PointerEventInit = {}) {
      super(type, options)
      this.pointerId = options.pointerId ?? 1
      this.pointerType = options.pointerType ?? 'touch'
      this.isPrimary = options.isPrimary ?? true
    }
  }
  vi.stubGlobal('PointerEvent', TestPointerEvent)
  const hitTest = vi.fn()
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: hitTest })
  return hitTest
}


describe('Color Links board accessibility and effects', () => {
  it('allows only empty cells to submit a move', () => {
    const onSelect = vi.fn()
    render(<ColorLinksBoard board={board} onSelect={onSelect} />)
    const filled = screen.getByRole('gridcell', { name: /第 1 列第 2 欄，珊瑚色塊/ })
    const empty = screen.getByRole('gridcell', { name: /第 2 列第 2 欄，空格/ })
    expect(filled).toBeDisabled()
    expect(empty).toBeEnabled()
    fireEvent.click(filled)
    fireEvent.click(empty)
    expect(onSelect).toHaveBeenCalledOnce()
    expect(onSelect).toHaveBeenCalledWith({ row: 1, column: 1 })
  })

  it('uses each rapid touch coordinate even when click targets repeat, without duplicate moves', () => {
    const hitTest = mockTouchInput()
    const onSelect = vi.fn()
    render(<ColorLinksBoard board={[[null, null]]} onSelect={onSelect} />)
    const [first, second] = screen.getAllByRole('gridcell')
    for (const [index, cell] of [first, second].entries()) {
      hitTest.mockReturnValue(cell)
      // Simulate browser retargeting both event sequences to the first cell.
      fireEvent.pointerDown(first, { clientX: 10 + index * 20, clientY: 10 })
      fireEvent.pointerUp(first, { clientX: 10 + index * 20, clientY: 10 })
      fireEvent.click(first, { detail: index + 1 })
    }
    expect(onSelect.mock.calls).toEqual([[{ row: 0, column: 0 }], [{ row: 0, column: 1 }]])
    expect(hitTest).toHaveBeenLastCalledWith(30, 10)
    // Keyboard/assistive activation and mouse input still work after touching.
    fireEvent.click(second, { detail: 0 })
    fireEvent.pointerDown(first, { pointerType: 'mouse' })
    fireEvent.click(first, { detail: 1 })
    expect(onSelect).toHaveBeenCalledTimes(4)
  })

  it('does not submit cancelled touches, drags, gaps, filled cells or disabled boards', () => {
    const hitTest = mockTouchInput()
    const onSelect = vi.fn()
    const { rerender } = render(<ColorLinksBoard board={board} onSelect={onSelect} />)
    const empty = screen.getByRole('gridcell', { name: /第 2 列第 2 欄，空格/ })
    const filled = screen.getByRole('gridcell', { name: /第 1 列第 2 欄，珊瑚色塊/ })
    hitTest.mockReturnValue(empty)
    fireEvent.pointerDown(empty)
    fireEvent.pointerCancel(empty)
    fireEvent.pointerUp(empty)
    fireEvent.pointerDown(empty)
    hitTest.mockReturnValue(filled)
    fireEvent.pointerMove(empty)
    hitTest.mockReturnValue(empty)
    fireEvent.pointerUp(empty)
    hitTest.mockReturnValue(null)
    fireEvent.pointerDown(empty)
    fireEvent.pointerUp(empty)
    hitTest.mockReturnValue(filled)
    fireEvent.pointerDown(filled)
    fireEvent.pointerUp(filled)
    rerender(<ColorLinksBoard board={board} disabled onSelect={onSelect} />)
    hitTest.mockReturnValue(empty)
    fireEvent.pointerDown(empty)
    fireEvent.pointerUp(empty)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('resolves touch positions in the transposed portrait layout', () => {
    const hitTest = mockTouchInput()
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
      matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }))
    const onSelect = vi.fn()
    render(<ColorLinksBoard board={board} onSelect={onSelect} />)
    const cells = screen.getAllByRole('gridcell')
    hitTest.mockReturnValue(cells[6])
    fireEvent.pointerDown(cells[0])
    fireEvent.pointerUp(cells[0])
    expect(onSelect).toHaveBeenCalledWith({ row: 2, column: 0 })
  })

  it('renders pointer-transparent lines and sparks in each removed tile color', () => {
    const { container, rerender } = render(<ColorLinksBoard board={board} effect={effect} />)
    const layer = screen.getByTestId('color-effect-layer')
    expect(layer).toHaveStyle({ pointerEvents: 'none' })
    expect(container.querySelectorAll('.color-link-line')).toHaveLength(4)
    expect(container.querySelectorAll('.color-clear-spark')).toHaveLength(4)
    const coralTarget = container.querySelector<HTMLElement>('.color-effect-target')
    expect(coralTarget?.style.getPropertyValue('--effect-color')).toBe('#df715f')
    const firstSpark = container.querySelector('.color-clear-spark')
    rerender(<ColorLinksBoard board={board} effect={{ ...effect, id: effect.id + 1 }} />)
    expect(container.querySelector('.color-clear-spark')).not.toBe(firstSpark)
  })

  it('keeps target markers and removes PixelFX when reduced motion is requested', () => {
    const { container } = render(<ColorLinksBoard board={board} effect={effect} reducedMotion />)
    expect(screen.getByTestId('color-effect-layer')).toHaveClass('is-reduced')
    expect(container.querySelector('.color-clear-spark')).toBeNull()
    expect(container.querySelectorAll('.color-target-pulse')).toHaveLength(4)
  })

  it('uses a portrait visual grid and repositions effects on narrow portrait screens', () => {
    const removeEventListener = vi.fn()
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener,
    }))

    const portraitEffect: ColorLinksEffect = {
      ...effect,
      origin: { row: 0, column: 1 },
    }
    const { container, unmount } = render(<ColorLinksBoard board={board} effect={portraitEffect} />)
    expect(container.querySelector('.color-board-frame')).toHaveAttribute('data-layout', 'portrait')
    expect(screen.getByRole('grid')).toHaveClass('is-portrait')
    expect(container.querySelector('.color-board-row')).toHaveStyle({ '--color-row-index': '1' })
    const layer = screen.getByTestId('color-effect-layer')
    expect(Number.parseFloat(layer.style.getPropertyValue('--origin-x'))).toBeCloseTo(100 / 6)
    expect(Number.parseFloat(layer.style.getPropertyValue('--origin-y'))).toBe(50)

    unmount()
    expect(removeEventListener).toHaveBeenCalledWith('change', expect.any(Function))
    vi.unstubAllGlobals()
  })
})
