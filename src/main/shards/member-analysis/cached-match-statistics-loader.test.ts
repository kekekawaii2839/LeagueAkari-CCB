import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { signalFields } from '@shared/shards/member-analysis/signal-fields'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, expect, test, vi } from 'vitest'

import {
  CachedMatchStatisticsLoader,
  cachedSummaryStatistics
} from './cached-match-statistics-loader'

const roots: string[] = []
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const game = { gameId: 1, side: 'Blue', players: [] } as unknown as MemberAnalysisGame
const summary = () => ({
  json: {
    gameId: 1,
    participants: Array.from({ length: 10 }, (_, i) => ({
      participantId: i + 1,
      teamId: i < 5 ? 100 : 200,
      kills: 2
    })),
    teams: [
      {
        teamId: 100,
        bans: [{ championId: 3 }, { championId: -1 }],
        objectives: { baron: { kills: 0 } }
      },
      { teamId: 200, bans: [] }
    ]
  }
})
test('summary enrichment separates absent, observed zero and team scope without timeline guesses', () => {
  expect(cachedSummaryStatistics(summary(), game)).toEqual({
    teamMetrics: {
      totalKills: 20,
      barons: 0,
      dragons: null,
      dragonSouls: null,
      elderDragons: null,
      firstDragonTime: null,
      firstTowerTime: null,
      goldDiffEnd: null
    }
  })
  expect(
    cachedSummaryStatistics(summary(), { ...game, side: 'Red' })?.teamMetrics?.barons
  ).toBeNull()
  expect(
    cachedSummaryStatistics({ ...summary(), json: { ...summary().json, gameId: 2 } }, game)
  ).toBeNull()
})
test('verified cache fills missing team metrics without backfilling bans and invalidates with publication', async () => {
  const root = mkdtempSync(join(tmpdir(), 'akari-cached-statistics-'))
  roots.push(root)
  mkdirSync(join(root, 'raw/TEST/1'), { recursive: true })
  const raw = summary(),
    original = JSON.stringify(raw),
    checksum = createHash('sha256').update(original).digest('hex')
  const file = join(root, 'raw/TEST/1/summary.json.gz')
  writeFileSync(file, gzipSync(original))
  let token = 'gen-a'
  const repo = {
    dataRoot: root,
    publicationToken: () => token,
    readPublishedProfileRows: vi.fn(() => [
      { server_id: 'TEST', game_id: 1, checksum, ambiguous: 1 }
    ]),
    catalogItem: () => ({ checksum, summaryPath: 'raw/TEST/1/summary.json.gz' })
  }
  const loader = new CachedMatchStatisticsLoader(repo as any)
  const teamMetrics = cachedSummaryStatistics(raw, game)!.teamMetrics!
  const partial = { ...game, bans: { own: null, enemy: [9] }, teamMetrics }
  expect((await loader.enrich([partial], token))[0]).toEqual(partial)
  expect(repo.readPublishedProfileRows).not.toHaveBeenCalled()
  expect((await loader.enrich([game], token))[0]).toEqual({ ...game, teamMetrics })
  writeFileSync(file, gzipSync(JSON.stringify({ ...raw, json: { ...raw.json, gameId: 999 } })))
  expect((await loader.enrich([game], token))[0]).toEqual({ ...game, teamMetrics })
  token = 'gen-b'
  expect((await loader.enrich([game], token))[0]).toEqual(game)
  await expect(loader.enrich(Array(101).fill(game), token)).rejects.toThrow(
    'Invalid cached statistics page'
  )
  loader.dispose()
  await expect(loader.enrich([game], token)).rejects.toThrow('Stale cached statistics request')
})

test('end gold difference needs all ten summary gold values and follows the own side', () => {
  const raw = summary()
  raw.json.participants.forEach((row, index) => Object.assign(row, { goldEarned: 10000 + index }))
  // Own 100 team: 10000..10004; enemy: 10005..10009.
  expect(cachedSummaryStatistics(raw, game)?.teamMetrics?.goldDiffEnd).toBe(-25)
  expect(cachedSummaryStatistics(raw, { ...game, side: 'Red' })?.teamMetrics?.goldDiffEnd).toBe(25)
  Object.assign(raw.json.participants[9], { goldEarned: 0 })
  // An observed zero is a value, not a gap: 50010 − (10005 + … + 10008 + 0).
  expect(cachedSummaryStatistics(raw, game)?.teamMetrics?.goldDiffEnd).toBe(9984)
  Object.assign(raw.json.participants[9], { goldEarned: null })
  expect(cachedSummaryStatistics(raw, game)?.teamMetrics?.goldDiffEnd).toBeNull()
})

test('older published team metrics gain only the never-derived end gold key', async () => {
  const root = mkdtempSync(join(tmpdir(), 'akari-cached-statistics-'))
  roots.push(root)
  mkdirSync(join(root, 'raw/TEST/1'), { recursive: true })
  const raw = summary()
  raw.json.participants.forEach((row, index) =>
    Object.assign(row, { goldEarned: index < 5 ? 12000 : 11000 })
  )
  const serialized = JSON.stringify(raw)
  const checksum = createHash('sha256').update(serialized).digest('hex')
  writeFileSync(join(root, 'raw/TEST/1/summary.json.gz'), gzipSync(serialized))
  const repo = {
    dataRoot: root,
    publicationToken: () => 'gen-a',
    readPublishedProfileRows: () => [{ server_id: 'TEST', game_id: 1, checksum, ambiguous: 1 }],
    catalogItem: () => ({ checksum, summaryPath: 'raw/TEST/1/summary.json.gz' })
  }
  const loader = new CachedMatchStatisticsLoader(repo as any)
  try {
    const published = {
      totalKills: 31,
      firstDragonTime: 420,
      firstTowerTime: 610,
      dragons: 3,
      barons: 1,
      dragonSouls: 0,
      elderDragons: 0
    }
    const old = { ...game, teamMetrics: published }
    expect((await loader.enrich([old], 'gen-a'))[0].teamMetrics).toEqual({
      ...published,
      goldDiffEnd: 5000
    })
    expect(old.teamMetrics).not.toHaveProperty('goldDiffEnd')
    // A published null is a derived "not computable", not a gap to refill.
    const derived = { ...game, teamMetrics: { ...published, goldDiffEnd: null } }
    expect((await loader.enrich([derived], 'gen-a'))[0]).toBe(derived)
  } finally {
    loader.dispose()
  }
})

test('old published matches recover only exact same-side signal counters without rewriting', async () => {
  const root = mkdtempSync(join(tmpdir(), 'akari-cached-statistics-'))
  roots.push(root)
  mkdirSync(join(root, 'raw/TEST/1'), { recursive: true })
  const raw = summary()
  Object.assign(raw.json.participants[0], Object.fromEntries(signalFields.map((key) => [key, 0])))
  Object.assign(raw.json.participants[1], { allInPings: 9 })
  Object.assign(raw.json.participants[2], { allInPings: 18 })
  Object.assign(raw.json.participants[5], { allInPings: 99 })
  const serialized = JSON.stringify(raw)
  const checksum = createHash('sha256').update(serialized).digest('hex')
  const file = join(root, 'raw/TEST/1/summary.json.gz')
  writeFileSync(file, gzipSync(serialized))
  let token = 'gen-a'
  const repo = {
    dataRoot: root,
    publicationToken: () => token,
    readPublishedProfileRows: () => [{ server_id: 'TEST', game_id: 1, checksum, ambiguous: 1 }],
    catalogItem: () => ({ checksum, summaryPath: 'raw/TEST/1/summary.json.gz' })
  }
  const loader = new CachedMatchStatisticsLoader(repo as any)
  try {
    const player = (participantId: number): MemberAnalysisPlayerGame =>
      ({ participantId }) as MemberAnalysisPlayerGame
    const old = {
      ...game,
      bans: { own: [3], enemy: [] },
      teamMetrics: cachedSummaryStatistics(raw, game)!.teamMetrics,
      players: [player(1), player(2), { ...player(3), signalCounts: {}, pings: null }, player(6)]
    }
    const [result] = await loader.enrich([old], token)
    expect(result.players.map((row) => [row.signalCounts?.allInPings, row.pings])).toEqual([
      [0, 0],
      [9, null],
      [undefined, null],
      [undefined, undefined]
    ])
    expect(old.players[0].signalCounts).toBeUndefined()
    const tampered = summary()
    Object.assign(tampered.json.participants[0], { allInPings: 1000 })
    writeFileSync(file, gzipSync(JSON.stringify(tampered)))
    token = 'gen-b'
    expect((await loader.enrich([old], token))[0]).toEqual(old)
  } finally {
    loader.dispose()
  }
})
