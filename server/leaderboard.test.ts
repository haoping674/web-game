import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleLeaderboard } from './leaderboard.ts'
import type { LeaderboardStore } from './leaderboard.ts'
import type { BoardId, LeaderboardData } from '../src/shared/leaderboard/boards.ts'

const db = new PGlite()
const store: LeaderboardStore = {
  async list(board) {
    const { rows } = await db.query<{ player_name: string; score: number }>('SELECT player_name, score FROM arcade_scores WHERE board = $1 ORDER BY sort_score, created_at, id LIMIT 10', [board])
    return rows.map((row, i) => ({ rank: i + 1, name: row.player_name, score: row.score }))
  },
  async submit({ board, score, name, submissionId }) {
    const { rows } = await db.query<{ result: LeaderboardData }>('SELECT arcade_submit_score($1, $2::integer, $3, $4::uuid) AS result', [board, score, name, submissionId])
    return rows[0].result
  },
}
const get = (board: string, score?: string) => new Request(`https://arcade.test/api/leaderboard?board=${board}${score === undefined ? '' : `&score=${score}`}`)
const post = (body: unknown, extraHeaders = {}) => new Request('https://arcade.test/api/leaderboard', { method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders }, body: JSON.stringify(body) })
const input = (score: number, board: BoardId = 'fruit-classic') => ({ board, score, name: '玩家', submissionId: randomUUID() })

beforeAll(async () => { await db.exec(await readFile('database/001_leaderboards.sql', 'utf8')) }, 30_000)
beforeEach(async () => { await db.exec('TRUNCATE arcade_scores RESTART IDENTITY') })
afterAll(async () => { await db.close() })

describe('leaderboard API and actual PostgreSQL schema', () => {
  it('records cola distances in descending order and enforces the same limit in SQL and the API', async () => {
    for (const score of [142, 575, 315]) {
      expect(await (await handleLeaderboard(post(input(score, 'cola-distance')), store)).json()).toMatchObject({ accepted: true })
    }
    const response = await handleLeaderboard(get('cola-distance', '400'), store)
    expect(await response.json()).toMatchObject({ rank: 2, entries: [{ score: 575 }, { score: 315 }, { score: 142 }] })
    for (const invalid of [0, 576]) {
      expect((await handleLeaderboard(post(input(invalid, 'cola-distance')), store)).status).toBe(400)
      await expect(store.submit(input(invalid, 'cola-distance'))).rejects.toThrow('Invalid leaderboard submission')
    }
    expect(await store.list('fruit-classic')).toEqual([])
  })
  it('ranks reaction milliseconds from fastest to slowest and keeps the first entry on a tie', async () => {
    for (const score of [245, 198, 220, 255, 260, 265, 270, 275, 280, 285]) {
      await store.submit(input(score, 'reaction-time'))
    }
    const tied = input(285, 'reaction-time')
    expect(await (await handleLeaderboard(get('reaction-time', '285'), store)).json()).toMatchObject({ eligible: false, rank: 11 })
    expect(await store.submit(tied)).toMatchObject({ accepted: false, rank: 11 })
    const result = await (await handleLeaderboard(post(input(205, 'reaction-time')), store)).json() as LeaderboardData
    expect(result).toMatchObject({ accepted: true, rank: 2 })
    expect(result.entries.map(entry => entry.score)).toEqual([198, 205, 220, 245, 255, 260, 265, 270, 275, 280])
    expect(await store.list('color-time')).toEqual([])
  })
  it('preserves multiplier scores as history and retires their API and submission function', async () => {
    await db.query("INSERT INTO arcade_scores (board, submission_id, player_name, score) VALUES ('slide-score', $1, '舊玩家', 950)", [randomUUID()])
    await db.exec(await readFile('database/001_leaderboards.sql', 'utf8'))
    expect((await db.query("SELECT score FROM arcade_scores WHERE board = 'slide-score'")).rows).toEqual([{ score: 950 }])
    expect((await handleLeaderboard(get('slide-score'), store)).status).toBe(400)
    expect((await handleLeaderboard(post({ ...input(950), board: 'slide-score' }), store)).status).toBe(400)
    await expect(db.query("SELECT arcade_submit_score('slide-score', 950, '玩家', $1::uuid)", [randomUUID()])).rejects.toThrow('Invalid leaderboard submission')
    expect(await store.submit(input(3, 'slide-cleared'))).toMatchObject({ accepted: true, entries: [{ score: 3 }] })
  })
  it('accepts Slide Ten scores above 170, orders them descending, and keeps other boards separate', async () => {
    for (const score of [15, 180, 1250]) {
      expect(await (await handleLeaderboard(post(input(score, 'slide-cleared')), store)).json()).toMatchObject({ accepted: true })
    }
    const listed = await handleLeaderboard(get('slide-cleared', '500'), store)
    expect(await listed.json()).toMatchObject({ eligible: true, rank: 2, entries: [{ score: 1250 }, { score: 180 }, { score: 15 }] })
    expect(await store.list('fruit-classic')).toEqual([])
    const submission = input(500, 'slide-cleared')
    await store.submit(submission)
    await store.submit(submission)
    expect(await store.list('slide-cleared')).toHaveLength(4)
  })
  it('upgrades the previous board constraints without losing scores, and can run twice', async () => {
    await store.submit(input(50))
    await store.submit(input(8, 'color-time'))
    await db.exec(`ALTER TABLE arcade_scores DROP CONSTRAINT arcade_scores_board_check;
      ALTER TABLE arcade_scores ADD CONSTRAINT arcade_scores_board_check CHECK (board IN ('fruit-classic', 'color-time', 'color-removed', 'ashbound-souls'));
      ALTER TABLE arcade_scores DROP COLUMN sort_score;
      ALTER TABLE arcade_scores ADD COLUMN sort_score integer GENERATED ALWAYS AS (CASE WHEN board = 'color-time' THEN score ELSE -score END) STORED;
      CREATE INDEX arcade_scores_ranking ON arcade_scores (board, sort_score, created_at, id);`)
    const migration = await readFile('database/001_leaderboards.sql', 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    expect(await store.list('fruit-classic')).toMatchObject([{ score: 50 }])
    expect(await store.list('color-time')).toMatchObject([{ score: 8 }])
    expect(await store.submit(input(500, 'slide-cleared'))).toMatchObject({ accepted: true, rank: 1 })
    await store.submit(input(240, 'reaction-time'))
    expect(await store.submit(input(200, 'reaction-time'))).toMatchObject({ accepted: true, rank: 1 })
  })
  it('starts empty, admits a qualifying score, and returns a public top ten', async () => {
    const empty = await handleLeaderboard(get('fruit-classic', '50'), store)
    expect(await empty.json()).toEqual({ entries: [], rank: 1, eligible: true })
    const saved = await handleLeaderboard(post({ ...input(50), name: '  小芽 🌱  ' }), store)
    expect(await saved.json()).toMatchObject({ accepted: true, rank: 1, entries: [{ name: '小芽 🌱', score: 50, rank: 1 }] })
    const listed = await handleLeaderboard(get('fruit-classic'), store)
    expect(listed.headers.get('cache-control')).toBe('no-store')
    expect(await listed.json()).toEqual({ entries: [{ name: '小芽 🌱', score: 50, rank: 1 }], rank: null, eligible: false })
  })
  it('orders scores descending, rejects tied eleventh, and allows a new tenth', async () => {
    for (let score = 100; score > 90; score--) await store.submit(input(score))
    expect(await store.submit(input(91))).toMatchObject({ accepted: false, rank: 11 })
    const result = await store.submit(input(92))
    expect(result).toMatchObject({ accepted: true, rank: 10 })
    expect(result.entries).toHaveLength(10)
    expect(result.entries.map(entry => entry.score)).toEqual([100, 99, 98, 97, 96, 95, 94, 93, 92, 92])
    expect((await db.query('SELECT * FROM arcade_scores')).rows).toHaveLength(11)
  })
  it('keeps all boards separate, with fastest time ascending including zero', async () => {
    for (const score of [20, 10, 0]) await store.submit(input(score, 'color-time'))
    await store.submit(input(80, 'color-removed'))
    expect((await store.list('color-time')).map(entry => entry.score)).toEqual([0, 10, 20])
    expect(await store.list('fruit-classic')).toEqual([])
    expect((await store.list('color-removed'))[0].score).toBe(80)
  })
  it('rejects retired Ashbound reads and writes before touching the database', async () => {
    const retiredStore = { list: vi.fn(), submit: vi.fn() }
    expect((await handleLeaderboard(get('ashbound-souls'), retiredStore)).status).toBe(400)
    expect((await handleLeaderboard(post({ ...input(95), board: 'ashbound-souls' }), retiredStore)).status).toBe(400)
    expect(retiredStore.list).not.toHaveBeenCalled()
    expect(retiredStore.submit).not.toHaveBeenCalled()
  })
  it('preserves historical Ashbound scores while disabling submissions and can be rerun', async () => {
    await db.query("INSERT INTO arcade_scores (board, submission_id, player_name, score) VALUES ('ashbound-souls', $1, '玩家', 12345)", [randomUUID()])
    const migration = await readFile('database/001_leaderboards.sql', 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    expect((await db.query("SELECT score FROM arcade_scores WHERE board = 'ashbound-souls'")).rows).toEqual([{ score: 12345 }])
    await expect(db.query("SELECT arcade_submit_score('ashbound-souls', 95, '玩家', $1::uuid)", [randomUUID()])).rejects.toThrow('Invalid leaderboard submission')
    expect(await store.submit(input(50))).toMatchObject({ accepted: true })
  })
  it('rechecks eligibility if another player fills the tenth place after the initial check', async () => {
    for (let i = 0; i < 9; i++) await store.submit(input(100))
    expect(await (await handleLeaderboard(get('fruit-classic', '50'), store)).json()).toMatchObject({ eligible: true, rank: 10 })
    await store.submit(input(80))
    expect(await (await handleLeaderboard(post(input(50)), store)).json()).toMatchObject({ accepted: false, eligible: false, rank: 11 })
  })
  it('retries the same submission once, but does not let the id change name or score', async () => {
    const submission = input(70)
    await store.submit(submission)
    expect(await store.submit(submission)).toMatchObject({ accepted: true, rank: 1 })
    expect((await store.list('fruit-classic'))).toHaveLength(1)
    await expect(store.submit({ ...submission, score: 100 })).rejects.toThrow('Submission already used')
    await expect(store.submit({ ...submission, name: '其他人' })).rejects.toThrow('Submission already used')
  })
  it('keeps earlier tied scores first', async () => {
    await store.submit({ ...input(40), name: '先到' })
    expect(await store.submit({ ...input(40), name: '後到' })).toMatchObject({ rank: 2, entries: [{ name: '先到' }, { name: '後到' }] })
  })
  it.each([
    { board: 'sprout-island' }, { score: 171 }, { score: -1 }, { score: 1.5 }, { score: '70' },
    { name: '   ' }, { name: '名字'.repeat(11) }, { name: '<script>' }, { name: 'a\u202Eb' }, { name: 'a\nb' },
    { submissionId: 'invalid' }, { board: 'color-time', score: 31 }, { board: 'ashbound-souls', score: 2147483648 },
    { board: 'slide-cleared', score: -1 }, { board: 'slide-cleared', score: 2147483648 }, { board: 'slide-cleared', score: 1.5 },
  ])('rejects invalid input before touching the database: %j', async change => {
    const submit = vi.fn()
    const response = await handleLeaderboard(post({ ...input(70), ...change }), { ...store, submit })
    expect(response.status).toBe(400)
    expect(submit).not.toHaveBeenCalled()
  })
  it('handles malformed JSON, oversized input, wrong methods, and cross-origin writes', async () => {
    expect((await handleLeaderboard(new Request('https://arcade.test/api/leaderboard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }), store)).status).toBe(400)
    expect((await handleLeaderboard(post({ ...input(20), name: 'x'.repeat(2100) }), store)).status).toBe(413)
    expect((await handleLeaderboard(new Request('https://arcade.test/api/leaderboard', { method: 'DELETE' }), store)).status).toBe(405)
    expect((await handleLeaderboard(post(input(20), { Origin: 'https://other.test' }), store)).status).toBe(403)
    expect((await handleLeaderboard(get('fruit-classic', ''), store)).status).toBe(400)
    expect((await handleLeaderboard(get('constructor'), store)).status).toBe(400)
  })
  it('returns a recoverable error without leaking database details', async () => {
    expect((await handleLeaderboard(get('fruit-classic'))).status).toBe(503)
    const result = await handleLeaderboard(get('fruit-classic'), { ...store, list: async () => { throw new Error('postgresql://secret') } })
    expect(result.status).toBe(503)
    expect(await result.text()).not.toContain('secret')
  })
})
