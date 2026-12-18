// sort-imports-ignore
import './test-i18n'

import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { expect, test } from 'vitest'

import { metricName } from './metrics'
import { teamMetricRows } from './team-metrics'
import { trendMetrics } from './version-trend/domain'

const game = (patch: Partial<MemberAnalysisGame> = {}): MemberAnalysisGame =>
  ({
    side: 'Blue',
    win: true,
    duration: 1500,
    players: [],
    eventDecision: null,
    teamMetrics: {
      totalKills: 0,
      firstDragonTime: null,
      firstTowerTime: null,
      dragons: 0,
      barons: 0,
      dragonSouls: 0,
      elderDragons: 0
    },
    ...patch
  }) as MemberAnalysisGame
const cell = (games: MemberAnalysisGame[], key: string, side = 0) =>
  teamMetricRows(games).find((row) => row.key === key)!.cells[side]

test('every team table row has exactly one whole-team trend choice', () => {
  const rows = teamMetricRows([])
  expect(rows).toHaveLength(44)
  // The trend also follows the team's objective control (首龙控制率, 场均巢虫, 场均先锋),
  // which the jungle table shows rather than this one.
  expect(
    trendMetrics.filter((metric) => metric.scope === 'squad').map((metric) => metric.key)
  ).toEqual([
    ...rows.map(({ key }) => `squad:${key}`),
    'squad:firstDragonRate',
    'squad:voidgrubsPG',
    'squad:heraldsPG'
  ])
})

test('counts matches once, keeps empty side unknown and zero resources observed', () => {
  const games = [game(), game({ teamMetrics: undefined })]
  expect(cell(games, 'games').value).toBe('2')
  expect(cell(games, 'teamDragonsPG')).toEqual({ value: '0' })
  expect(cell(games, 'teamDragonsPG', 2).value).toBe('—')
  expect(cell(games, 'winRate', 2).value).toBe('—')
  expect(() => teamMetricRows([])).not.toThrow()
})
test('uses weighted bloodiness and side-specific match samples', () => {
  const games = [
    game({ duration: 600, teamMetrics: { ...game().teamMetrics!, totalKills: 20 } }),
    game({ side: 'Red', duration: 1200, teamMetrics: { ...game().teamMetrics!, totalKills: 10 } })
  ]
  expect(cell(games, 'bloodiness').value).toBe('1.00')
  expect(cell(games, 'bloodiness', 1).value).toBe('2.00')
  expect(cell(games, 'bloodiness', 2).value).toBe('0.50')
})
test('preserves negative differences, gates timepoints and excludes missing lanes', () => {
  const games = [game({ gold20Diff: -1200 }), game({ duration: 1000, gold20Diff: 9000 })]
  expect(cell(games, 'gold20')).toEqual({ value: '−1,200', tone: 'negative' })
  expect(cell(games, 'gold15').value).toBe('—')
})
test('end gold difference is a signed whole-game value next to the timed gold differences', () => {
  const end = (goldDiffEnd: number | null | undefined) =>
    game({ teamMetrics: { ...game().teamMetrics!, goldDiffEnd } })
  const games = [
    end(3000),
    { ...end(-1000), side: 'Red' as const },
    end(null),
    end(undefined),
    game({ teamMetrics: undefined })
  ]
  const rows = teamMetricRows(games)
  const index = rows.findIndex((row) => row.key === 'teamGoldDiffEnd')
  expect(rows[index]).toMatchObject({ group: '基础与资源', label: '终局经济差' })
  expect(rows[index + 1].key).toBe('gold15')
  // Missing, not computable and never derived are all excluded, never read as zero.
  expect(cell(games, 'teamGoldDiffEnd')).toEqual({ value: '+1,000', tone: 'positive' })
  expect(cell(games, 'teamGoldDiffEnd', 2)).toMatchObject({ value: '−1,000', tone: 'negative' })
  expect(trendMetrics.find((metric) => metric.key === 'squad:teamGoldDiffEnd')).toMatchObject({
    referenceValue: 0
  })
})

test('event zero exposure differs from missing and rates use pooled event denominators', () => {
  const eventDecision = { killEpisodes: 0, convertedKillEpisodes: 0 } as NonNullable<
    MemberAnalysisGame['eventDecision']
  >
  // Not recorded and no kill waves both read 「—」, never 0%.
  expect(cell([game()], 'killConversionRate').value).toBe('—')
  expect(cell([game({ eventDecision })], 'killConversionRate').value).toBe('—')
  expect(cell([game({ eventDecision })], 'killEpisodes').value).toBe('0')
  expect(cell([game()], 'killEpisodes').value).toBe('—')
  const games = [
    game({ eventDecision: { ...eventDecision, killEpisodes: 2, convertedKillEpisodes: 1 } }),
    game({ eventDecision: { ...eventDecision, killEpisodes: 8, convertedKillEpisodes: 1 } })
  ]
  expect(cell(games, 'killConversionRate')).toMatchObject({ value: '20.0%' })
  expect(cell(games, 'killEpisodes').value).toBe('10')
})

test('team clock metrics show only minutes and seconds without a unit suffix', () => {
  const games = [
    game({ teamMetrics: { ...game().teamMetrics!, firstDragonTime: 760, firstTowerTime: 900 } })
  ]
  expect(cell(games, 'firstDragonTime').value).toBe('12:40')
  expect(cell(games, 'firstTowerTime').value).toBe('15:00')
  expect(cell([game()], 'firstDragonTime').value).toBe('—')
})

test('team labels are the catalog names: merged differences share the member name, gold splits', () => {
  const rows = teamMetricRows([game({ gold20Diff: 1200 })])
  for (const [team, member] of [
    ['dragon15Diff', 'dragon15'],
    ['grub15Diff', 'grub15'],
    ['objectiveFight15Diff', 'objectiveFight15']
  ]) {
    expect(rows.find((row) => row.key === team)?.label).toBe(metricName(member))
  }
  // The team's gold difference and the lane opponent's are two metrics (design-spec §4.4).
  expect(rows.find((row) => row.key === 'gold15')?.label).toBe('团队经济差@15')
  expect(metricName('gd15')).toBe('对位经济差@15')
  expect(rows.find((row) => row.key === 'gold20')).toMatchObject({
    label: '团队经济差@20',
    definition: expect.stringContaining('金币')
  })
  // Row names carry no unit suffix; the unit is in the help definition.
  for (const [key, unit] of [
    ['gameDuration', '对局时长'],
    ['bloodiness', '对局分钟数']
  ]) {
    const row = rows.find((candidate) => candidate.key === key)!
    expect(row.label).not.toContain('（')
    expect(row.definition).toContain(unit)
  }
  expect(cell([game({ gold20Diff: 1200 })], 'gold20').value).toBe('+1,200')
  expect(cell([game()], 'winRate').value).toBe('100.0%')
  expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
})

test('event counts and delay cells omit unit suffixes', () => {
  const games = [
    game({
      eventDecision: {
        killEpisodes: 2,
        conversionDelayTotalSec: 60,
        conversionDelaySamples: 2,
        tradeDelayTotalSec: -30,
        tradeDelaySamples: 2,
        deathCostTowers: 2
      } as NonNullable<MemberAnalysisGame['eventDecision']>
    })
  ]
  expect(cell(games, 'killEpisodes').value).toBe('2')
  expect(cell(games, 'deathCostTowersPG').value).toBe('2.00')
  // Delays are times: 分:秒, as every time in 组排分析 (design-spec §4.7).
  expect(cell(games, 'conversionDelaySec').value).toBe('0:30')
  expect(cell(games, 'tradeDelaySec').value).toBe('−0:15')
})

test('only differences carry sign tones, independently for each side', () => {
  const games = [
    game({ side: 'Blue', gold20Diff: 1200, dragon15Diff: 2 }),
    game({ side: 'Red', gold20Diff: -1200, dragon15Diff: -2 })
  ]
  // An exact zero is 0 and a deficit uses U+2212 for every difference.
  for (const key of ['gold20', 'dragon15Diff']) {
    expect(cell(games, key, 0)).toMatchObject({ value: '0', tone: undefined })
    expect(cell(games, key, 1).tone).toBe('positive')
    expect(cell(games, key, 1).value).toMatch(/^\+/)
    expect(cell(games, key, 2).tone).toBe('negative')
    expect(cell(games, key, 2).value).toMatch(/^−/)
    expect(cell([game()], key)).toMatchObject({ value: '—', tone: undefined })
  }
  // Win rate is not a signed difference: it takes the neutral-band colour instead.
  expect(cell(games, 'winRate').tone).toBe('positive')
  expect(cell(games, 'games').tone).toBeUndefined()
})

test('win rate is coloured by the displayed 49.0%–51.0% neutral band', () => {
  const even = [game(), game({ win: false })]
  const losing = [game(), game({ win: false }), game({ win: false })]
  expect(cell(even, 'winRate')).toMatchObject({ value: '50.0%', tone: undefined })
  expect(cell(losing, 'winRate')).toMatchObject({ value: '33.3%', tone: 'negative' })
  expect(cell([game()], 'winRate')).toMatchObject({ value: '100.0%', tone: 'positive' })
})

test('资源团胜率 takes the same neutral band; other event rates stay uncoloured', () => {
  const fights = (objectiveFightWins: number, objectiveFightSamples: number, side = 'Blue') =>
    game({
      side: side as MemberAnalysisGame['side'],
      eventDecision: {
        objectiveFightWins,
        objectiveFightSamples,
        killEpisodes: 4,
        convertedKillEpisodes: 3
      } as NonNullable<MemberAnalysisGame['eventDecision']>
    })
  const games = [fights(1, 2), fights(2, 3, 'Red'), fights(0, 1, 'Red')]
  expect(cell(games, 'objectiveFightWinRate')).toMatchObject({ value: '50.0%', tone: undefined })
  expect(cell(games, 'objectiveFightWinRate', 1).tone).toBeUndefined()
  expect(cell(games, 'objectiveFightWinRate', 2)).toMatchObject({
    value: '50.0%',
    tone: undefined
  })
  expect(cell([fights(2, 3)], 'objectiveFightWinRate')).toMatchObject({
    value: '66.7%',
    tone: 'positive'
  })
  expect(cell([fights(1, 3)], 'objectiveFightWinRate')).toMatchObject({
    value: '33.3%',
    tone: 'negative'
  })
  // No fights is no rate: no colour.
  expect(cell([fights(0, 0)], 'objectiveFightWinRate')).toMatchObject({
    value: '—',
    tone: undefined
  })
  expect(cell([game()], 'objectiveFightWinRate').tone).toBeUndefined()
  expect(cell([fights(2, 3)], 'killConversionRate')).toMatchObject({ value: '75.0%' })
  expect(cell([fights(2, 3)], 'killConversionRate').tone).toBeUndefined()
})

test.each([30, 0, -30])(
  'delay %i reads 分:秒 with a minus for negatives and no advantage tones',
  (delay) => {
    const games = [
      game({
        eventDecision: {
          conversionDelayTotalSec: Math.abs(delay),
          conversionDelaySamples: 2,
          tradeDelayTotalSec: delay,
          tradeDelaySamples: 2
        } as NonNullable<MemberAnalysisGame['eventDecision']>
      })
    ]
    expect(cell(games, 'tradeDelaySec').value).toBe(
      delay > 0 ? '+0:15' : delay < 0 ? '−0:15' : '0:00'
    )
    expect(cell(games, 'conversionDelaySec').value).toBe(delay === 0 ? '0:00' : '0:15')
    expect(cell(games, 'tradeDelaySec').tone).toBeUndefined()
  }
)
