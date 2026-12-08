import type { GameId } from '../../app/gameRegistry'
import { roundShapeScore, SHAPES, type ShapeId } from '../../games/shape-sense/model'
import { COLOR_LINKS_CONFIG } from '../../games/color-links/config'

export const APP_STORAGE_KEY = 'orchard-arcade-v1'
export const APP_STORAGE_VERSION = 1
const LEGACY_FRUIT_STORAGE_KEY = 'orchard-ten-v2'

export type EffectIntensity = 'full' | 'reduced' | 'off'

export type GlobalSettings = {
  soundEnabled: boolean
  reducedMotion: boolean
  effectIntensity: EffectIntensity
}

export type GameProgress = {
  paperMillimeters?: number
  paperSheets?: number
  lengthBestErrorBp?: number
  timingBestMs?: Partial<Record<1 | 3 | 5, number>>
  timingRandomBestMs?: number
  reactionBestMs?: number
  scoreRule?: 'fruit-count' | 'hold-centimeters' | 'drag-centimeters'
  lengthLegacyRecord?: { highScore: number; gamesPlayed: number; lengthBestErrorBp?: number; lastPlayedAt?: string }
  shapeBestScores?: Partial<Record<ShapeId, number>>
  highScore: number
  bestTimeSeconds?: number
  gamesPlayed: number
  lastPlayedAt?: string
  tutorialSeen?: boolean
}

export type ColorLinksResult =
  | { kind: 'cleared'; completionSeconds: number }
  | { kind: 'time-limit'; removedTiles: number }

export type AppStorage = {
  version: number
  globalSettings: GlobalSettings
  games: Record<TrackedGameId, GameProgress>
}

type TrackedGameId = Exclude<GameId, 'windowWipe'>

const DEFAULT_PROGRESS: GameProgress = { highScore: 0, gamesPlayed: 0 }
export const DEFAULT_APP_STORAGE: AppStorage = {
  version: APP_STORAGE_VERSION,
  globalSettings: { soundEnabled: true, reducedMotion: false, effectIntensity: 'full' },
  games: {
    fruitSum: DEFAULT_PROGRESS,
    colorLinks: { ...DEFAULT_PROGRESS },
    sproutIsland: { ...DEFAULT_PROGRESS },
    ashbound: { ...DEFAULT_PROGRESS },
    slideTen: { ...DEFAULT_PROGRESS, scoreRule: 'fruit-count' },
    secondSense: { ...DEFAULT_PROGRESS },
    reactionTime: { ...DEFAULT_PROGRESS },
    lengthSense: { ...DEFAULT_PROGRESS },
    shapeSense: { ...DEFAULT_PROGRESS },
    tissueRoll: { ...DEFAULT_PROGRESS },
    colaShake: { ...DEFAULT_PROGRESS },
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function intensityValue(value: unknown, fallback: EffectIntensity): EffectIntensity {
  return value === 'full' || value === 'reduced' || value === 'off' ? value : fallback
}

function normalizeProgress(value: unknown): GameProgress {
  const progress = isRecord(value) ? value : {}
  const lastPlayedAt = typeof progress.lastPlayedAt === 'string' ? progress.lastPlayedAt : undefined
  const normalized: GameProgress = {
    highScore: finiteNumber(progress.highScore),
    gamesPlayed: finiteNumber(progress.gamesPlayed),
  }
  const bestTimeSeconds = typeof progress.bestTimeSeconds === 'number' && Number.isFinite(progress.bestTimeSeconds)
    ? Math.max(0, Math.floor(progress.bestTimeSeconds))
    : undefined
  const tutorialSeen = progress.tutorialSeen === true
  return {
    ...normalized,
    ...(bestTimeSeconds === undefined ? {} : { bestTimeSeconds }),
    ...(lastPlayedAt ? { lastPlayedAt } : {}),
    ...(tutorialSeen ? { tutorialSeen: true } : {}),
  }
}

function normalizeShapeProgress(value: unknown): GameProgress {
  const progress = normalizeProgress(value)
  const scores = isRecord(value) && isRecord(value.shapeBestScores) ? value.shapeBestScores : {}
  const shapeBestScores: Partial<Record<ShapeId, number>> = {}
  for (const { id } of SHAPES) {
    const score = scores[id]
    if (typeof score === 'number' && score >= 0 && score <= 100) shapeBestScores[id] = roundShapeScore(score)
  }
  return { ...progress, shapeBestScores, highScore: Math.max(0, ...Object.values(shapeBestScores)) }
}

function normalizeReactionProgress(value: unknown): GameProgress {
  const progress = normalizeProgress(value)
  const best = isRecord(value) ? value.reactionBestMs : undefined
  return typeof best === 'number' && Number.isSafeInteger(best) && best >= 0
    ? { ...progress, reactionBestMs: best }
    : progress
}

function normalizeColorLinksProgress(value: unknown): GameProgress {
  const progress = normalizeProgress(value)
  if (
    progress.bestTimeSeconds === undefined
    || progress.bestTimeSeconds <= COLOR_LINKS_CONFIG.timeLimitSeconds
  ) return progress
  const { bestTimeSeconds: _obsoleteUnlimitedTime, ...timeLimitedProgress } = progress
  return timeLimitedProgress
}

function normalizeTimingProgress(value: unknown): GameProgress {
  const progress = normalizeProgress(value)
  const best = isRecord(value) && isRecord(value.timingBestMs) ? value.timingBestMs : {}
  const timingBestMs: Partial<Record<1 | 3 | 5, number>> = {}
  for (const target of [1, 3, 5] as const) {
    const error = best[target]
    if (typeof error === 'number' && Number.isFinite(error) && error >= 0) timingBestMs[target] = Math.round(error)
  }
  const randomBest = isRecord(value) ? value.timingRandomBestMs : undefined
  return { ...progress, timingBestMs, ...(typeof randomBest === 'number' && Number.isFinite(randomBest) && randomBest >= 0 ? { timingRandomBestMs: Math.round(randomBest) } : {}) }
}

function normalizeSlideProgress(value: unknown): GameProgress {
  const progress = normalizeProgress(value)
  const usesFruitCount = isRecord(value) && value.scoreRule === 'fruit-count'
  return { ...progress, highScore: usesFruitCount ? progress.highScore : 0, scoreRule: 'fruit-count' }
}

function normalizeLengthProgress(value: unknown): GameProgress {
  const progress = normalizeProgress(value)
  const stored = isRecord(value) ? value : {}
  const best = stored.lengthBestErrorBp
  const validBest = typeof best === 'number' && Number.isFinite(best) && best >= 0
    ? { lengthBestErrorBp: Math.round(best) } : {}
  if (stored.scoreRule !== 'drag-centimeters') {
    return {
      highScore: 0, gamesPlayed: 0, scoreRule: 'drag-centimeters',
      ...(progress.gamesPlayed > 0 || progress.highScore > 0
        ? { lengthLegacyRecord: { ...progress, ...validBest } } : {}),
    }
  }
  const legacy = isRecord(stored.lengthLegacyRecord) ? stored.lengthLegacyRecord : undefined
  const legacyBest = legacy?.lengthBestErrorBp
  return {
    ...progress, ...validBest, scoreRule: 'drag-centimeters',
    ...(legacy ? { lengthLegacyRecord: {
      ...normalizeProgress(legacy),
      ...(typeof legacyBest === 'number' && Number.isFinite(legacyBest) && legacyBest >= 0
        ? { lengthBestErrorBp: Math.round(legacyBest) } : {}),
    } } : {}),
  }
}

function getStorage(storage?: Storage): Storage | undefined {
  try {
    return storage ?? globalThis.localStorage
  } catch {
    return undefined
  }
}

function readLegacyFruitProgress(storage: Storage | undefined): {
  progress: GameProgress
  settings?: GlobalSettings
} {
  try {
    const raw = storage?.getItem(LEGACY_FRUIT_STORAGE_KEY)
    if (!raw) return { progress: DEFAULT_PROGRESS }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return { progress: DEFAULT_PROGRESS }
    const statisticsByMode = isRecord(parsed.statisticsByMode) ? parsed.statisticsByMode : {}
    const legacyStatistics = isRecord(parsed.statistics) ? parsed.statistics : {}
    const classicStatistics = isRecord(statisticsByMode.classic) ? statisticsByMode.classic : legacyStatistics
    const progress = {
      highScore: finiteNumber(classicStatistics.highScore),
      gamesPlayed: finiteNumber(classicStatistics.gamesPlayed),
    }
    const settingsRecord = isRecord(parsed.settings) ? parsed.settings : undefined
    if (!settingsRecord) return { progress }
    const animationsEnabled = booleanValue(settingsRecord.animationsEnabled, true)
    const effectIntensity = intensityValue(settingsRecord.animationIntensity, animationsEnabled ? 'full' : 'off')
    return {
      progress,
      settings: {
        soundEnabled: booleanValue(settingsRecord.soundEnabled, true),
        reducedMotion: effectIntensity !== 'full',
        effectIntensity,
      },
    }
  } catch {
    return { progress: DEFAULT_PROGRESS }
  }
}

export function readAppStorage(storage?: Storage): AppStorage {
  const target = getStorage(storage)
  const legacy = readLegacyFruitProgress(target)
  try {
    const raw = target?.getItem(APP_STORAGE_KEY)
    if (!raw) {
      const migrated: AppStorage = {
        ...DEFAULT_APP_STORAGE,
        globalSettings: legacy.settings ?? DEFAULT_APP_STORAGE.globalSettings,
        games: { ...DEFAULT_APP_STORAGE.games, fruitSum: legacy.progress },
      }
      saveAppStorage(migrated, target)
      return migrated
    }
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) throw new Error('Invalid platform storage')
    const settings = isRecord(parsed.globalSettings) ? parsed.globalSettings : {}
    const games = isRecord(parsed.games) ? parsed.games : {}
    const storedFruit = normalizeProgress(games.fruitSum)
    return {
      version: APP_STORAGE_VERSION,
      globalSettings: {
        soundEnabled: booleanValue(settings.soundEnabled, legacy.settings?.soundEnabled ?? true),
        reducedMotion: booleanValue(settings.reducedMotion, legacy.settings?.reducedMotion ?? false),
        effectIntensity: intensityValue(settings.effectIntensity, legacy.settings?.effectIntensity ?? 'full'),
      },
      games: {
        fruitSum: {
          ...storedFruit,
          highScore: Math.max(storedFruit.highScore, legacy.progress.highScore),
          gamesPlayed: Math.max(storedFruit.gamesPlayed, legacy.progress.gamesPlayed),
        },
        colorLinks: normalizeColorLinksProgress(games.colorLinks),
        sproutIsland: normalizeProgress(games.sproutIsland),
        ashbound: normalizeProgress(games.ashbound),
        slideTen: normalizeSlideProgress(games.slideTen),
        secondSense: normalizeTimingProgress(games.secondSense),
        reactionTime: normalizeReactionProgress(games.reactionTime),
        lengthSense: normalizeLengthProgress(games.lengthSense),
        shapeSense: normalizeShapeProgress(games.shapeSense),
        colaShake: normalizeProgress(games.colaShake),
        tissueRoll: {
          ...normalizeProgress(games.tissueRoll),
          paperMillimeters: isRecord(games.tissueRoll) ? finiteNumber(games.tissueRoll.paperMillimeters) : 0,
          paperSheets: isRecord(games.tissueRoll) ? finiteNumber(games.tissueRoll.paperSheets) : 0,
        },
      },
    }
  } catch {
    return {
      ...DEFAULT_APP_STORAGE,
      globalSettings: legacy.settings ?? DEFAULT_APP_STORAGE.globalSettings,
      games: { ...DEFAULT_APP_STORAGE.games, fruitSum: legacy.progress },
    }
  }
}

export function saveAppStorage(data: AppStorage, storage?: Storage): AppStorage {
  try {
    getStorage(storage)?.setItem(APP_STORAGE_KEY, JSON.stringify({ ...data, version: APP_STORAGE_VERSION }))
  } catch {
    // Storage can be unavailable or quota-restricted.
  }
  return data
}

export function updateGlobalSettings(settings: GlobalSettings, storage?: Storage): AppStorage {
  const current = readAppStorage(storage)
  return saveAppStorage({ ...current, globalSettings: settings }, storage)
}

export function recordGameResult(gameId: TrackedGameId, score: number, storage?: Storage, playedAt = new Date()): AppStorage {
  const current = readAppStorage(storage)
  const progress = current.games[gameId]
  return saveAppStorage({
    ...current,
    games: {
      ...current.games,
      [gameId]: {
        ...progress,
        highScore: Math.max(progress.highScore, score),
        gamesPlayed: progress.gamesPlayed + 1,
        lastPlayedAt: playedAt.toISOString(),
      },
    },
  }, storage)
}

export function recordReactionResult(elapsedMs: number, storage?: Storage) {
  const current = readAppStorage(storage)
  const progress = current.games.reactionTime
  const newBest = progress.reactionBestMs === undefined || elapsedMs < progress.reactionBestMs
  const nextProgress = {
    ...progress,
    reactionBestMs: newBest ? elapsedMs : progress.reactionBestMs,
    gamesPlayed: progress.gamesPlayed + 1,
    lastPlayedAt: new Date().toISOString(),
  }
  saveAppStorage({ ...current, games: { ...current.games, reactionTime: nextProgress } }, storage)
  return { progress: nextProgress, newBest }
}

export function recordShapeResult(shape: ShapeId, score: number, storage?: Storage): number {
  const current = readAppStorage(storage)
  const progress = current.games.shapeSense
  const best = Math.max(progress.shapeBestScores?.[shape] ?? 0, score)
  saveAppStorage({
    ...current,
    games: {
      ...current.games,
      shapeSense: {
        ...progress,
        shapeBestScores: { ...progress.shapeBestScores, [shape]: best },
        highScore: Math.max(progress.highScore, best),
        gamesPlayed: progress.gamesPlayed + 1,
        lastPlayedAt: new Date().toISOString(),
      },
    },
  }, storage)
  return best
}

export function recordColorLinksResult(
  result: ColorLinksResult,
  storage?: Storage,
  playedAt = new Date(),
): AppStorage {
  const current = readAppStorage(storage)
  const progress = current.games.colorLinks
  const outcomeProgress = result.kind === 'cleared'
    ? {
        bestTimeSeconds: Math.min(
          progress.bestTimeSeconds ?? Number.POSITIVE_INFINITY,
          Math.max(0, Math.floor(result.completionSeconds)),
        ),
      }
    : {
        highScore: Math.max(progress.highScore, Math.max(0, Math.floor(result.removedTiles))),
      }
  return saveAppStorage({
    ...current,
    games: {
      ...current.games,
      colorLinks: {
        ...progress,
        ...outcomeProgress,
        gamesPlayed: progress.gamesPlayed + 1,
        lastPlayedAt: playedAt.toISOString(),
      },
    },
  }, storage)
}

export function recordTimingResult(target: number, errorMs: number, storage?: Storage, randomMode = false): AppStorage {
  const current = readAppStorage(storage)
  if (!Number.isFinite(errorMs) || errorMs < 0 || !Number.isFinite(target) || target < 1 || target > 5) return current
  if (!randomMode && target !== 1 && target !== 3 && target !== 5) return current
  const progress = current.games.secondSense
  const error = Math.round(errorMs)
  return saveAppStorage({
    ...current,
    games: {
      ...current.games,
      secondSense: {
        ...progress,
        highScore: Math.max(progress.highScore, Math.max(0, 1000 - error)),
        gamesPlayed: progress.gamesPlayed + 1,
        lastPlayedAt: new Date().toISOString(),
        ...(randomMode
          ? { timingRandomBestMs: Math.min(progress.timingRandomBestMs ?? Infinity, error) }
          : { timingBestMs: { ...progress.timingBestMs, [target]: Math.min(progress.timingBestMs?.[target as 1 | 3 | 5] ?? Infinity, error) } }),
      },
    },
  }, storage)
}

export function markGameTutorialSeen(gameId: TrackedGameId, storage?: Storage): AppStorage {
  const current = readAppStorage(storage)
  return saveAppStorage({
    ...current,
    games: {
      ...current.games,
      [gameId]: { ...current.games[gameId], tutorialSeen: true },
    },
  }, storage)
}

export function recordLengthResult(errorBp: number, storage?: Storage): AppStorage {
  const current = readAppStorage(storage)
  if (!Number.isFinite(errorBp) || errorBp < 0) return current
  const error = Math.round(errorBp)
  const progress = current.games.lengthSense
  return saveAppStorage({
    ...current,
    games: {
      ...current.games,
      lengthSense: {
        ...progress,
        scoreRule: 'drag-centimeters',
        highScore: Math.max(progress.highScore, Math.max(0, 1000 - Math.round(error / 5))),
        gamesPlayed: progress.gamesPlayed + 1,
        lengthBestErrorBp: Math.min(progress.lengthBestErrorBp ?? Infinity, error),
        lastPlayedAt: new Date().toISOString(),
      },
    },
  }, storage)
}

export function resetGameProgress(gameId: TrackedGameId, storage?: Storage): AppStorage {
  const current = readAppStorage(storage)
  return saveAppStorage({
    ...current,
    games: { ...current.games, [gameId]: { ...DEFAULT_PROGRESS } },
  }, storage)
}

export function addPaperProgress(millimeters: number, sheets: number): AppStorage {
  const data = readAppStorage()
  const current = data.games.tissueRoll
  return saveAppStorage({
    ...data,
    games: {
      ...data.games,
      tissueRoll: {
        ...current,
        paperMillimeters: (current.paperMillimeters ?? 0) + millimeters,
        paperSheets: (current.paperSheets ?? 0) + sheets,
      },
    },
  })
}
