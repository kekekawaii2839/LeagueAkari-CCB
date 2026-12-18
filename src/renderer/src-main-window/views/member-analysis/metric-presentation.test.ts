// sort-imports-ignore
import './test-i18n'
import { expect, test } from 'vitest'

import { formatMetric, roleMetricGroups } from './metric-defs'
import { formatMetricValue, metricById, metricBySource, metricHelp, metricName } from './metrics'
import { trendMetrics } from './version-trend/domain'

test('four compact role groups preserve all 21 original metrics and add damage per death exactly once to individual utility', () => {
  const groups = [
    roleMetricGroups.utility,
    roleMetricGroups.lane,
    roleMetricGroups.skirmish,
    roleMetricGroups.objectives
  ]
  const keys = groups.flatMap((group) => group.columns.filter((key) => key !== 'games'))
  const expected = [
    'takenShare',
    'damageTakenPM',
    'mitigatedPM',
    'objectiveDamagePM',
    'turretDamagePM',
    'healPM',
    'shieldPM',
    'ccPM',
    'soloKillsPG',
    'fbRate',
    'ftRate',
    'gd10',
    'gd15',
    'csd15',
    'xpd15',
    'damageDiff15',
    'soloDiff15',
    'counter',
    'dragon15',
    'grub15',
    'objectiveFight15'
  ]
  expect(keys.filter((key) => key !== 'damageTakenPerDeath').toSorted()).toEqual(
    expected.toSorted()
  )
  expect(keys.filter((key) => key === 'damageTakenPerDeath')).toHaveLength(1)
  expect(roleMetricGroups.utility.columns).toContain('damageTakenPerDeath')
  expect(groups.slice(1).flatMap((group) => group.columns)).not.toContain('damageTakenPerDeath')
  expect(new Set(keys).size).toBe(22)
  expect(groups.map((group) => group.columns.length - 1)).toEqual([7, 4, 5, 6])
  expect(
    keys.some((key) =>
      [
        'gameDuration',
        'bloodiness',
        'teamDragonsPG',
        'teamBaronsPG',
        'teamDragonSoulsPG',
        'teamElderDragonsPG'
      ].includes(key)
    )
  ).toBe(false)
  // Every column of the 成员分路 table is a catalog metric.
  expect(keys.filter((key) => !metricBySource('role', key))).toEqual([])
})

test('rate differences use percentage points without altering raw proportions', () => {
  expect(formatMetric(0.05, 'pp')).toBe('5.0')
  expect(formatMetric(-0.034, 'pp')).toBe('−3.4')
  expect(formatMetric(0, 'pp')).toBe('0')
  // The unit 百分点 is in the i, not after the value (design-spec §4.7).
  expect(formatMetricValue('counter', 0.05)).toBe('+5.0')
  expect(metricHelp('counter')).toContain('百分点')
  expect(formatMetric(null, 'pp')).toBe('—')
  expect(formatMetric(Number.NaN, 'pp')).toBe('—')
})

test('values carry no unit suffix, and missing values stay missing', () => {
  expect(metricName('gpm')).toBe('分均经济')
  expect(formatMetricValue('gpm', 420)).toBe('420')
  expect(metricHelp('gpm')).toContain('金币')
  expect(formatMetricValue('dpm', 0)).toBe('0')
  expect(formatMetricValue('gd15', -210)).toBe('−210')
  expect(formatMetricValue('gd15', null)).toBe('—')
  expect(formatMetricValue('dpm', undefined)).toBe('—')
  expect(formatMetricValue('dpm', Number.POSITIVE_INFINITY)).toBe('—')
  expect(metricName('kda')).toBe('KDA')
  expect(formatMetricValue('kda', 3.25)).toBe('3.25')
  expect(formatMetricValue('kp', 0.5)).toBe('50.0%')
})

test('the catalog names a metric once, and the trend draws it in the catalog format', () => {
  const expected: Record<string, [string, string]> = {
    gd10: ['对位经济差@10', '金币'],
    gd15: ['对位经济差@15', '金币'],
    csd15: ['补刀差@15', '补刀数'],
    xpd15: ['经验差@15', '经验值'],
    damageTakenPM: ['分均承伤', '每分钟'],
    mitigatedPM: ['分均减伤', '每分钟'],
    healPM: ['分均队友治疗', '每分钟'],
    shieldPM: ['分均队友护盾', '每分钟'],
    counter: ['OP.GG 线杀率差', '百分点']
  }
  for (const [key, [name, unit]] of Object.entries(expected)) {
    expect(metricName(key)).toBe(name)
    // The unit is in the i.
    expect(metricHelp(key)).toContain(unit)
    const metric = trendMetrics.find((metric) => metric.key === `player:${key}`)!
    expect(metric.format).toBe(metricById(key)!.format)
  }
  // Timing and source qualifiers are meaningful parts of a name, not units.
  expect(metricName('laneGankBefore3')).toBe('0–3 分钟被抓次数')
  expect(metricName('objectiveFight15')).toBe('资源团净击杀@15')
})

test('role and jungle tables show one catalog metric for the same key', () => {
  for (const key of [
    'games',
    'winRate',
    'dragon15',
    'grub15',
    'objectiveFight15',
    'gd10',
    'gd15',
    'xpd15',
    'cspm',
    'gpm',
    'objectiveDamagePM'
  ]) {
    expect(metricBySource('jungle', key)).toBe(metricBySource('role', key))
    const player = trendMetrics.find((metric) => metric.key === `player:${key}`)!
    const jungle = trendMetrics.find((metric) => metric.key === `jungle:${key}`)!
    expect(jungle.format).toBe(player.format)
  }
  // The jungle copies of the team's dragons and barons are the team metrics.
  expect(metricBySource('jungle', 'dragonsPG')?.id).toBe('teamDragonsPG')
  expect(metricBySource('jungle', 'baronsPG')?.id).toBe('teamBaronsPG')
  expect(metricName(metricBySource('jungle', 'topGanksPG')!.id)).toBe('场均上路抓人')
  expect(formatMetricValue('damageTakenPM', 0)).toBe('0')
  expect(formatMetricValue('mitigatedPM', null)).toBe('—')
})

test('lane-gank metrics remain self-explanatory outside the compact grouped table', () => {
  const windows = [
    ['laneGankBefore3', '0–3'],
    ['laneGankMinute3', '3–4'],
    ['laneGankMinute4', '4–5'],
    ['laneGankMinute5To10', '5–10'],
    ['laneGankMinute10To14', '10–14']
  ]
  for (const [key, window] of windows) {
    expect(metricName(key)).toBe(`${window} 分钟被抓次数`)
    // One short sentence: the window and what is counted.
    expect(metricHelp(key)).toBe(`${window} 分钟在本路被敌方打野参与击杀的次数。`)
    const trend = trendMetrics.find((metric) => metric.key === `player:${key}`)!
    expect(trend.format).toBe('int')
  }
  const totals = {
    laneGankEligibleGames: ['被抓统计有效场次', 'int'],
    laneGankDeaths: ['被抓死亡次数', 'int'],
    laneGankDeathsPG: ['场均被抓死亡', 'num'],
    laneGankAffectedGames: ['被抓死亡对局数', 'int'],
    laneGankAffectedRate: ['被抓死亡对局率', 'pct']
  }
  for (const [key, [name, format]] of Object.entries(totals)) {
    expect(metricName(key)).toBe(name)
    expect(metricById(key)?.format).toBe(format)
    expect(trendMetrics.find((metric) => metric.key === `player:${key}`)?.format).toBe(format)
  }
  expect(metricHelp('laneGankDeaths')).toContain('14:00 前')
  expect(metricHelp('laneGankAffectedRate')).toContain('对局占比')
})
