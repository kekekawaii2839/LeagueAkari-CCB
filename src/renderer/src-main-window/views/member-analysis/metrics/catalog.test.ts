// sort-imports-ignore
import '../test-i18n'
import { i18next } from '@renderer-shared/i18n'
import { describe, expect, it } from 'vitest'

import { nativeMetricKeys } from '@shared/shards/member-analysis/native-metrics'
import { jungleGroups, roleMetricGroups } from '../metric-defs'
import { rolePairMetricKeys } from '../role-pair-metrics'
import { scatterMetricKeys } from '../scatter-analysis'
import { teamMetricDefinitions } from '../team-metric-domain'
import { trendMetrics } from '../version-trend/domain'
import { metrics as conditionalMetrics } from '../conditional-metrics/domain'
import {
  formatMetricValue,
  metricById,
  metricCatalog,
  metricGroupOrder,
  metricHelp,
  metricIds,
  metricLaneDisabled,
  metricName,
  migrateMetricId
} from '.'

describe('metric catalog', () => {
  it('lists every metric once with a name, an i and a group in both languages', async () => {
    expect(new Set(metricCatalog.map((metric) => metric.id)).size).toBe(metricCatalog.length)
    for (const language of ['zh-CN', 'en']) {
      await i18next.changeLanguage(language)
      const names = metricCatalog.map((metric) => metricName(metric.id))
      // One metric, one name site-wide; no two metrics share a name.
      expect(new Set(names).size).toBe(names.length)
      for (const metric of metricCatalog) {
        expect(metricName(metric.id)).not.toBe(metric.id)
        expect(metricHelp(metric.id)).not.toBe('')
        expect(metricGroupOrder).toContain(metric.group)
      }
    }
    await i18next.changeLanguage('zh-CN')
  })

  it('writes 「@」 without spaces and splits the two gold differences', () => {
    expect(metricName('gd15')).toBe('对位经济差@15')
    expect(metricName('gold15')).toBe('团队经济差@15')
    expect(metricName('teamGoldDiffEnd')).toBe('终局经济差')
    expect(
      metricCatalog.map((metric) => metricName(metric.id)).filter((name) => / @|@ /.test(name))
    ).toEqual([])
  })

  it('offers the same lists wherever a row is the same kind of subject', () => {
    expect(metricIds('member')).toHaveLength(112)
    expect(metricIds('memberRow')).toHaveLength(80)
    expect(metricIds('team')).toHaveLength(46)
    expect(metricIds('pair')).toHaveLength(47)
    expect(metricIds('observe')).toHaveLength(152)
    // 胜率 first, signals last among per-match metrics, and match counts nowhere.
    for (const scope of ['member', 'memberRow', 'team', 'pair', 'observe'] as const) {
      expect(metricIds(scope)[0]).toBe('winRate')
      expect(metricIds(scope)).not.toContain('games')
      expect(metricIds(scope)).not.toContain('laneGankEligibleGames')
    }
    // Single-member metrics never describe a whole team or a pair.
    expect(metricIds('pair')).not.toContain('kda')
    expect(metricIds('team')).not.toContain('gd15')
    // Event counts only where a row is a whole team.
    expect(metricIds('member')).not.toContain('killEpisodes')
    expect(metricIds('team')).toContain('killEpisodes')
    // Page results only in 观察指标.
    expect(metricIds('member')).not.toContain('championPickRate')
    expect(metricIds('observe')).toContain('championPickRate')
  })

  it('greys out only the metrics that depend on the chosen lane', () => {
    const jungle = metricById('ownStartRate')!
    const gank = metricById('laneGankDeathsPG')!
    expect(metricLaneDisabled(jungle, 'TOP', 'member')).toBe(true)
    expect(metricLaneDisabled(jungle, 'JUNGLE', 'member')).toBe(false)
    expect(metricLaneDisabled(gank, 'JUNGLE', 'member')).toBe(true)
    expect(metricLaneDisabled(gank, 'all', 'member')).toBe(false)
    // A team fact recorded by the jungler is a team's value.
    expect(metricLaneDisabled(metricById('voidgrubsPG')!, null, 'team')).toBe(false)
    expect(metricLaneDisabled(metricById('kda')!, 'JUNGLE', 'member')).toBe(false)
  })

  it('formats each metric one way everywhere', () => {
    expect(formatMetricValue('gd15', 1580.4)).toBe('+1,580')
    expect(formatMetricValue('csd15', 0.4)).toBe('+0.40')
    expect(formatMetricValue('csd15', -2)).toBe('−2.00')
    expect(formatMetricValue('kda', 3.166)).toBe('3.17')
    expect(formatMetricValue('winRate', 0.5714)).toBe('57.1%')
    expect(formatMetricValue('counter', 0.032)).toBe('+3.2')
    expect(formatMetricValue('conversionDelaySec', 95)).toBe('1:35')
    expect(formatMetricValue('tradeDelaySec', -30)).toBe('−0:30')
    expect(formatMetricValue('tradeDelaySec', 40)).toBe('+0:40')
    expect(formatMetricValue('tradeDelaySec', 0.4)).toBe('0:00')
    expect(formatMetricValue('conversionDelaySec', 40)).toBe('0:40')
    expect(formatMetricValue('killEpisodes', 25)).toBe('25')
    expect(formatMetricValue('gd15', null)).toBe('—')
  })
})

describe('metric id migration', () => {
  it('maps every key a page held before the catalog to one catalog metric', () => {
    const columns = (groups: Record<string, { columns: readonly string[] }>) =>
      Object.values(groups).flatMap((group) => group.columns)
    const legacy = [
      ...nativeMetricKeys,
      ...columns(roleMetricGroups),
      ...columns(jungleGroups)
        .filter((key) => key !== 'startDistribution')
        .map((key) => `jungle:${key}`),
      ...teamMetricDefinitions.map((metric) => metric.key),
      ...rolePairMetricKeys,
      ...scatterMetricKeys,
      ...trendMetrics.map((metric) => metric.key),
      ...conditionalMetrics
    ]
    expect(legacy.filter((key) => migrateMetricId(key) === null)).toEqual([])
  })

  it('moves renamed and merged keys to the surviving metric', () => {
    expect(migrateMetricId('gold20Diff')).toBe('gold20')
    expect(migrateMetricId('dragon15Diff')).toBe('dragon15')
    expect(migrateMetricId('member:dragon15')).toBe('dragon15')
    expect(migrateMetricId('jungle:dragon15')).toBe('dragon15')
    expect(migrateMetricId('player:gd15')).toBe('gd15')
    expect(migrateMetricId('squad:gold15')).toBe('gold15')
    expect(migrateMetricId('jungle:firstDragonTime')).toBe('firstDragonTime')
    expect(migrateMetricId('jungle:dragonsPG')).toBe('teamDragonsPG')
    expect(migrateMetricId('team:killConversionRate')).toBe('killConversionRate')
    expect(migrateMetricId('event:killEpisodes')).toBe('killEpisodes')
    expect(migrateMetricId('group:rolePairUpperGold')).toBe('upperGold15')
    expect(migrateMetricId('group:rolePairCounter')).toBe('counterMean')
    expect(migrateMetricId('group:versionWinRate')).toBe('winRate')
    expect(migrateMetricId('member:damageTakenPerDeath')).toBe('damageTakenPerDeath')
    expect(migrateMetricId('nonsense')).toBeNull()
    expect(migrateMetricId(undefined)).toBeNull()
  })
})
