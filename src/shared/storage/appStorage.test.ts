import { describe, expect, it } from 'vitest'
import {
  APP_STORAGE_KEY,
  APP_STORAGE_VERSION,
  readAppStorage,
  markGameTutorialSeen,
  recordColorLinksResult,
  recordGameResult,
  recordTimingResult,
  recordShapeResult,
  recordLengthResult,
  resetGameProgress,
} from './appStorage'

function createStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value) },
    removeItem: (key) => { values.delete(key) },
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    get length() { return values.size },
  }
}

describe('platform storage', () => {
  it('keeps old integer shape records and compares new results to the hundredth', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({
      games: { shapeSense: { shapeBestScores: { circle: 92, square: 91.14 } } },
    }) })
    expect(recordShapeResult('square', 91.15, storage)).toBe(91.15)
    expect(recordShapeResult('square', 91.14, storage)).toBe(91.15)
    expect(recordShapeResult('circle', 92.01, storage)).toBe(92.01)
    expect(readAppStorage(storage).games.shapeSense).toMatchObject({
      highScore: 92.01,
      shapeBestScores: { circle: 92.01, square: 91.15 },
    })
  })

  it('keeps random timing records separate even when the random draw equals a fixed target', () => {
    const storage = createStorage()
    recordTimingResult(3, 80, storage)
    recordTimingResult(2.2, 30, storage, true)
    recordTimingResult(3, 0, storage, true)
    recordTimingResult(2.2, 0, storage)
    recordTimingResult(9, 0, storage, true)
    expect(readAppStorage(storage).games.secondSense).toMatchObject({ timingBestMs: { 3: 80 }, timingRandomBestMs: 0, gamesPlayed: 3 })
    resetGameProgress('secondSense', storage)
    expect(readAppStorage(storage).games.secondSense.timingRandomBestMs).toBeUndefined()
  })
  it('migrates length records, retains zero best errors, and resets only the chosen game', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({ games: { secondSense: { highScore: 980, gamesPlayed: 2, timingBestMs: { 3: 20 } }, lengthSense: { lengthBestErrorBp: -20 } } }) })
    expect(readAppStorage(storage).games.lengthSense).toEqual({ highScore: 0, gamesPlayed: 0, scoreRule: 'drag-centimeters' })
    recordLengthResult(300, storage)
    recordLengthResult(0, storage)
    recordLengthResult(500, storage)
    recordLengthResult(NaN, storage)
    expect(readAppStorage(storage).games.lengthSense).toMatchObject({ highScore: 1000, gamesPlayed: 3, lengthBestErrorBp: 0 })
    resetGameProgress('lengthSense', storage)
    expect(readAppStorage(storage).games.lengthSense).toEqual({ highScore: 0, gamesPlayed: 0, scoreRule: 'drag-centimeters' })
    expect(readAppStorage(storage).games.secondSense).toMatchObject({ highScore: 980, gamesPlayed: 2, timingBestMs: { 3: 20 } })
  })
  it('migrates timing records, keeps each target independent, and rejects invalid saved errors', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({ games: { fruitSum: { highScore: 42, gamesPlayed: 3 }, secondSense: { timingBestMs: { 1: -1, 3: 'bad', 5: 18.6 } } } }) })
    expect(readAppStorage(storage).games.secondSense.timingBestMs).toEqual({ 5: 19 })
    recordTimingResult(1, 0, storage)
    recordTimingResult(3, 55, storage)
    recordTimingResult(3, 100, storage)
    recordTimingResult(5, NaN, storage)
    expect(readAppStorage(storage).games.secondSense).toMatchObject({ gamesPlayed: 3, highScore: 1000, timingBestMs: { 1: 0, 3: 55, 5: 19 } })
    expect(readAppStorage(storage).games.fruitSum).toEqual({ highScore: 42, gamesPlayed: 3 })
    resetGameProgress('secondSense', storage)
    expect(readAppStorage(storage).games.secondSense).toMatchObject({ highScore: 0, gamesPlayed: 0, timingBestMs: {} })
  })
  it('starts independent drag records and preserves old hold records across writes', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({ games: { lengthSense: { scoreRule: 'hold-centimeters', highScore: 1000, lengthBestErrorBp: 0, gamesPlayed: 9 }, fruitSum: { highScore: 42, gamesPlayed: 3 } } }) })
    expect(readAppStorage(storage).games.lengthSense).toEqual({ highScore: 0, gamesPlayed: 0, scoreRule: 'drag-centimeters', lengthLegacyRecord: { highScore: 1000, lengthBestErrorBp: 0, gamesPlayed: 9 } })
    recordLengthResult(100, storage)
    expect(readAppStorage(storage).games.lengthSense).toMatchObject({ highScore: 980, lengthBestErrorBp: 100, gamesPlayed: 1, lengthLegacyRecord: { highScore: 1000, lengthBestErrorBp: 0, gamesPlayed: 9 } })
    expect(readAppStorage(storage).games.fruitSum).toEqual({ highScore: 42, gamesPlayed: 3 })
  })
  it('adds Slide Ten to old saves and records its scores independently', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({ games: { fruitSum: { highScore: 42, gamesPlayed: 3 } } }) })
    expect(readAppStorage(storage).games.slideTen).toEqual({ highScore: 0, gamesPlayed: 0, scoreRule: 'fruit-count' })
    recordGameResult('slideTen', 180, storage)
    expect(readAppStorage(storage).games.slideTen).toMatchObject({ highScore: 180, gamesPlayed: 1 })
    expect(readAppStorage(storage).games.fruitSum).toEqual({ highScore: 42, gamesPlayed: 3 })
  })
  it('starts count-based Slide Ten records fresh while preserving play history and other games', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({ games: {
      slideTen: { highScore: 950, gamesPlayed: 4 }, fruitSum: { highScore: 42, gamesPlayed: 3 },
    } }) })
    expect(readAppStorage(storage).games.slideTen).toMatchObject({ highScore: 0, gamesPlayed: 4, scoreRule: 'fruit-count' })
    recordGameResult('slideTen', 3, storage)
    expect(readAppStorage(storage).games.slideTen).toMatchObject({ highScore: 3, gamesPlayed: 5, scoreRule: 'fruit-count' })
    expect(readAppStorage(storage).games.fruitSum).toEqual({ highScore: 42, gamesPlayed: 3 })
  })
  it('adds Ashbound to existing saves without changing other games', () => {
    const storage = createStorage({ [APP_STORAGE_KEY]: JSON.stringify({ games: { fruitSum: { highScore: 42, gamesPlayed: 3 }, sproutIsland: { highScore: 8, gamesPlayed: 2 } } }) })
    expect(readAppStorage(storage).games.ashbound).toEqual({ highScore: 0, gamesPlayed: 0 })
    recordGameResult('ashbound', 10, storage)
    expect(readAppStorage(storage).games.ashbound).toMatchObject({ highScore: 10, gamesPlayed: 1 })
    expect(readAppStorage(storage).games.fruitSum).toEqual({ highScore: 42, gamesPlayed: 3 })
    expect(readAppStorage(storage).games.sproutIsland).toEqual({ highScore: 8, gamesPlayed: 2 })
  })
  it('migrates legacy Orchard Ten progress and shared preferences without deleting the legacy record', () => {
    const legacy = JSON.stringify({
      version: 5,
      settings: { soundEnabled: false, animationsEnabled: true, animationIntensity: 'reduced' },
      statisticsByMode: {
        classic: { highScore: 31, gamesPlayed: 2 },
        quick: { highScore: 42, gamesPlayed: 3 },
        hard: { highScore: 18, gamesPlayed: 1 },
      },
    })
    const storage = createStorage({ 'orchard-ten-v2': legacy })
    const data = readAppStorage(storage)
    expect(data.version).toBe(APP_STORAGE_VERSION)
    expect(data.globalSettings).toEqual({
      soundEnabled: false,
      reducedMotion: true,
      effectIntensity: 'reduced',
    })
    expect(data.games.fruitSum).toMatchObject({ highScore: 31, gamesPlayed: 2 })
    expect(data.games.colorLinks).toMatchObject({ highScore: 0, gamesPlayed: 0 })
    expect(storage.getItem('orchard-ten-v2')).toBe(legacy)
    expect(storage.getItem(APP_STORAGE_KEY)).not.toBeNull()
  })

  it('keeps the two games independent when recording and clearing progress', () => {
    const storage = createStorage()
    recordGameResult('fruitSum', 24, storage, new Date('2026-01-01T00:00:00.000Z'))
    recordColorLinksResult({ kind: 'time-limit', removedTiles: 61 }, storage, new Date('2026-01-02T00:00:00.000Z'))
    recordColorLinksResult({ kind: 'cleared', completionSeconds: 14 }, storage, new Date('2026-01-03T00:00:00.000Z'))
    const recorded = readAppStorage(storage)
    expect(recorded.games.fruitSum).toMatchObject({ highScore: 24, gamesPlayed: 1 })
    expect(recorded.games.colorLinks).toMatchObject({ highScore: 61, bestTimeSeconds: 14, gamesPlayed: 2 })

    const tutorialMarked = markGameTutorialSeen('colorLinks', storage)
    expect(tutorialMarked.games.colorLinks.tutorialSeen).toBe(true)

    const reset = resetGameProgress('fruitSum', storage)
    expect(reset.games.fruitSum).toEqual({ highScore: 0, gamesPlayed: 0 })
    expect(reset.games.colorLinks).toMatchObject({ highScore: 61, bestTimeSeconds: 14, gamesPlayed: 2 })
  })

  it('keeps fastest clears and time-limit elimination records independent', () => {
    const storage = createStorage()
    recordColorLinksResult({ kind: 'cleared', completionSeconds: 22 }, storage)
    recordColorLinksResult({ kind: 'time-limit', removedTiles: 37 }, storage)
    recordColorLinksResult({ kind: 'cleared', completionSeconds: 25 }, storage)
    recordColorLinksResult({ kind: 'time-limit', removedTiles: 19 }, storage)

    expect(readAppStorage(storage).games.colorLinks).toMatchObject({
      bestTimeSeconds: 22,
      highScore: 37,
      gamesPlayed: 4,
    })
  })

  it('does not surface completion records that exceed the Color Links time limit', () => {
    const storage = createStorage({
      [APP_STORAGE_KEY]: JSON.stringify({
        version: APP_STORAGE_VERSION,
        globalSettings: { soundEnabled: true, reducedMotion: false, effectIntensity: 'full' },
        games: {
          fruitSum: { highScore: 0, gamesPlayed: 0 },
          colorLinks: { highScore: 41, bestTimeSeconds: 46, gamesPlayed: 3 },
        },
      }),
    })
    expect(readAppStorage(storage).games.colorLinks).toEqual({ highScore: 41, gamesPlayed: 3 })
  })

  it('falls back safely from corrupted platform and legacy JSON', () => {
    const data = readAppStorage(createStorage({
      [APP_STORAGE_KEY]: '{broken',
      'orchard-ten-v2': '{also-broken',
    }))
    expect(data.version).toBe(APP_STORAGE_VERSION)
    expect(data.games.fruitSum.highScore).toBe(0)
    expect(data.games.colorLinks.highScore).toBe(0)
  })
})
