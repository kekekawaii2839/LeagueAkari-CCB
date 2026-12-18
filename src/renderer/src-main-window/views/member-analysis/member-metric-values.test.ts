// sort-imports-ignore
import './test-i18n'
import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { nativeMetricKeys } from '@shared/shards/member-analysis/native-metrics'
import { performanceMetricKeys } from '@shared/shards/member-analysis/performance-metrics'
import { signalFields } from '@shared/shards/member-analysis/signal-fields'
import { describe, expect, test } from 'vitest'

import { memberMetricValue } from './member-metric-values'
import { metricById, metricIds, metricLaneDisabled } from './metrics'
import {
  matchScatterRows,
  scatterAxisMetric,
  scatterBinaryMetrics,
  scatterMetricKeys
} from './scatter-analysis'
import { patchScatterRows } from './scatter-patch'
import { signalMetricKeys } from './signal-metrics'

// Synthetic members and matches only: every source a member metric reads is recorded.
const player = (
  name: string,
  role: MemberAnalysisPlayerGame['role'],
  champion: string
): MemberAnalysisPlayerGame => ({
  player: name,
  role,
  champion,
  minutes: 30,
  kills: 4,
  deaths: 2,
  assists: 6,
  teamKills: 20,
  teamDeaths: 10,
  damage: 18000,
  damageShare: 0.2,
  gold: 12000,
  goldShare: 0.2,
  cs: 210,
  vision: 25,
  wardsPlaced: 8,
  wardsKilled: 3,
  controlWards: 2,
  damageTaken: 15000,
  takenShare: 0.2,
  damageMitigated: 8000,
  objectiveDamage: 3000,
  turretDamage: 2000,
  healTeammates: 0,
  shieldTeammates: 0,
  ccSeconds: 20,
  soloKills: 1,
  fbPart: true,
  ftPart: false,
  kp: 0.5,
  gd10: 100,
  gd15: 200,
  csd15: 5,
  xpd15: 100,
  damageDiff15: 500,
  soloDiff15: 1,
  counter: 0.05,
  pings: 12,
  signalCounts: Object.fromEntries(signalFields.map((field) => [field, 2]))
})

const match = (gameId: number, win: boolean, side: 'Blue' | 'Red'): MemberAnalysisGame => ({
  gameId,
  timestamp: 1_700_000_000_000 + gameId,
  date: '2026-01-01',
  patch: gameId % 2 ? '26.1' : '26.2',
  side,
  win,
  duration: 1800,
  teamMetrics: {
    totalKills: 30,
    firstDragonTime: 360,
    firstTowerTime: 700,
    dragons: 2,
    barons: 1,
    dragonSouls: 0,
    elderDragons: 0,
    goldDiffEnd: win ? 4000 : -3000,
    firstDragon: true,
    voidgrubs: 3,
    heralds: 1
  },
  roster: 'Synthetic A Synthetic B Synthetic C Synthetic D Synthetic E',
  dragon15Diff: 1,
  grub15Diff: 2,
  objectiveFight15Diff: 1,
  counterMean: 0.1,
  upperGold15: 500,
  botGold15: 300,
  gold20Diff: win ? 1500 : -500,
  tower20Diff: win ? 1 : -1,
  jungle: {
    player: 'Synthetic B',
    champion: 'LeeSin',
    startCamp: gameId % 2 ? 'red' : 'gromp',
    startCampSide: 'blue',
    startCampOwn: true,
    level3Gank: true,
    level4Gank: false,
    topGanks: 2,
    midGanks: 1,
    botGanks: 0,
    topZoneWeight: 10,
    midZoneWeight: 5,
    botZoneWeight: 5,
    totalZoneWeight: 20,
    gotFirstDragon: gameId % 2 === 1,
    dragons: 2,
    soloDragons: 1,
    firstDragonTimeSec: 360,
    voidgrubs: 3,
    firstVoidgrubTimeSec: 400,
    heralds: 1,
    firstHeraldTimeSec: 600,
    barons: 1,
    firstBaronTimeSec: 1300
  },
  laneGankDeaths: {
    methodVersion: 1,
    status: 'available',
    events: [
      {
        victimPlayer: 'Synthetic A',
        victimRole: 'TOP',
        victimChampion: 'Gwen',
        enemyJunglerChampion: 'Vi',
        timestampSec: gameId % 2 ? 200 : 400,
        lane: 'top',
        involvement: 'killer'
      }
    ]
  },
  eventDecision: {
    killEpisodes: 4,
    convertedKillEpisodes: 2,
    killToEpicEpisodes: 1,
    killToTowerEpisodes: 1,
    conversionDelayTotalSec: 60,
    conversionDelaySamples: 2,
    deathEpisodes: 2,
    highCostDeathEpisodes: 1,
    deathCostEpics: 1,
    deathCostTowers: 0,
    deathCostPlates: 0,
    deathCostPoints: 2,
    shutdownBountyLost: 0,
    objectivesTaken: 4,
    cleanObjectives: 2,
    wonFightObjectives: 1,
    evenFightObjectives: 0,
    lostFightObjectives: 0,
    objectiveFightSamples: 1,
    objectiveFightWins: 1,
    enemyObjectives: 2,
    tradedEnemyObjectives: 1,
    tradeDelayTotalSec: 40,
    tradeDelaySamples: 1
  },
  players: [
    player('Synthetic A', 'TOP', 'Gwen'),
    player('Synthetic B', 'JUNGLE', 'LeeSin'),
    player('Synthetic C', 'MIDDLE', 'Ahri'),
    player('Synthetic D', 'BOTTOM', 'Jinx'),
    player('Synthetic E', 'UTILITY', 'Nautilus')
  ]
})

const games = [match(1, true, 'Blue'), match(2, false, 'Red'), match(3, true, 'Red')]
// Jungle metrics belong to the jungler; every other metric is read for the top laner.
const subject = (id: string) =>
  metricById(id)?.lane === 'jungle'
    ? { player: 'Synthetic B', role: 'JUNGLE' as const }
    : { player: 'Synthetic A', role: 'TOP' as const }
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value)

describe('every metric about a member can be drawn', () => {
  test('指标对比 offers the 112 metrics of the catalog’s member list', () => {
    expect(scatterMetricKeys).toEqual(metricIds('member'))
    expect(scatterMetricKeys).toHaveLength(112)
    // The 65 metrics the axes offered before stay on offer.
    for (const id of [...performanceMetricKeys, ...nativeMetricKeys, ...signalMetricKeys])
      expect(scatterMetricKeys).toContain(id)
  })

  test.each(scatterMetricKeys)('%s has a value at every 每场散点 point', (id) => {
    const { player, role } = subject(id)
    const rows = matchScatterRows(games, role, player, 'all', [id])
    expect(rows).toHaveLength(games.length)
    for (const row of rows) expect(finite(row[id])).toBe(true)
  })

  test.each(scatterMetricKeys)('%s has a member value and a value per version', (id) => {
    const { player, role } = subject(id)
    expect(finite(memberMetricValue(games, player, role, id))).toBe(true)
    const patches = patchScatterRows(games, role, player, id, 'winRate')
    expect(patches.map((row) => row.patch)).toEqual(['26.1', '26.2'])
    for (const row of patches) {
      expect(finite(row[id])).toBe(true)
      expect(row.validX).toBe(row.games)
    }
  })

  test('yes/no metrics are 1 or 0 in each match, so 每场散点 fits them as outcomes', () => {
    for (const id of scatterBinaryMetrics) {
      const { player, role } = subject(id)
      for (const row of matchScatterRows(games, role, player, 'all', [id]))
        expect([0, 1]).toContain(row[id])
    }
  })

  test('values come from the member’s own matches and tables', () => {
    const top = (id: string) =>
      matchScatterRows(games, 'TOP', 'Synthetic A', 'all', [id]).map((row) => row[id])
    const jungle = (id: string) =>
      matchScatterRows(games, 'JUNGLE', 'Synthetic B', 'all', [id]).map((row) => row[id])
    // Team gold difference at 15: five members' lane differences of 200.
    expect(top('gold15')).toEqual([1000, 1000, 1000])
    expect(top('tower20Diff')).toEqual([1, -1, 1])
    expect(top('laneGankAffectedRate')).toEqual([1, 1, 1])
    expect(top('laneGankMinute3')).toEqual([1, 0, 1])
    expect(jungle('redStartRate')).toEqual([1, 0, 1])
    expect(jungle('grompStartRate')).toEqual([0, 1, 0])
    expect(jungle('firstDragonRate')).toEqual([1, 0, 1])
    expect(memberMetricValue(games, 'Synthetic B', 'JUNGLE', 'redStartRate')).toBeCloseTo(2 / 3)
    expect(memberMetricValue(games, 'Synthetic A', 'TOP', 'killConversionRate')).toBe(0.5)
  })

  test('jungle values need 打野 and gank deaths need a lane', () => {
    expect(memberMetricValue(games, 'Synthetic A', 'TOP', 'redStartRate')).toBeNull()
    expect(metricLaneDisabled(metricById('redStartRate')!, 'TOP', 'member')).toBe(true)
    expect(metricLaneDisabled(metricById('redStartRate')!, 'JUNGLE', 'member')).toBe(false)
    expect(metricLaneDisabled(metricById('laneGankBefore3')!, 'JUNGLE', 'member')).toBe(true)
    expect(metricLaneDisabled(metricById('laneGankBefore3')!, 'TOP', 'member')).toBe(false)
  })
})

describe('axis choices held before the metric catalog', () => {
  test('every axis 指标对比 offered before loads as the same metric', () => {
    for (const id of [...performanceMetricKeys, ...nativeMetricKeys, ...signalMetricKeys])
      expect(scatterAxisMetric(id, 'damageConversion')).toBe(id)
  })

  test('renamed and prefixed ids load as the surviving metric; anything else falls back', () => {
    expect(scatterAxisMetric('player:gd15', 'damageConversion')).toBe('gd15')
    expect(scatterAxisMetric('member:kp', 'damageConversion')).toBe('kp')
    expect(scatterAxisMetric('dragon15Diff', 'winRate')).toBe('dragon15')
    expect(scatterAxisMetric('gold20Diff', 'winRate')).toBe('gold20')
    expect(scatterAxisMetric('jungle:dragonsPG', 'winRate')).toBe('teamDragonsPG')
    // A count is not a metric about a member; unknown ids and non-strings fall back.
    expect(scatterAxisMetric('killEpisodes', 'winRate')).toBe('winRate')
    expect(scatterAxisMetric('nonsense', 'winRate')).toBe('winRate')
    expect(scatterAxisMetric(undefined, 'damageConversion')).toBe('damageConversion')
  })
})
