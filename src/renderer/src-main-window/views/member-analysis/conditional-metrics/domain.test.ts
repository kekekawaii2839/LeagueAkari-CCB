import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { describe, expect, it } from 'vitest'

import { isWinRateKey } from '../visualization'
import {
  type Group,
  type Rule,
  conditionPopulation,
  evaluateFilter,
  metricValue,
  metrics,
  summarizeMetric,
  validFilter
} from './domain'

const game = (data: Partial<MemberAnalysisGame>): MemberAnalysisGame =>
  ({
    duration: 1500,
    players: [],
    win: true,
    ...data
  }) as MemberAnalysisGame
const rule = (
  metric: Rule['metric'],
  low: number | null,
  operator: Rule['operator'] = 'eq',
  high: number | null = null
): Rule => ({ id: 1, kind: 'rule', metric, operator, low, high })
const group = (kind: Group['kind'], ...children: Group['children']): Group => ({
  id: 2,
  kind,
  children
})

describe('conditional match population', () => {
  it('matches inclusive ranges, nested OR and an exclusion without counting a match twice', () => {
    const filter = group(
      'and',
      rule('gold20', 800, 'between', 2000),
      group('or', rule('tower20Diff', 1), rule('dragon15Diff', 1, 'gte')),
      group('not', rule('dragon15Diff', 2))
    )
    const low = game({ gold20Diff: 800, tower20Diff: 1, dragon15Diff: 1 })
    const high = game({ gold20Diff: 2000, tower20Diff: 0, dragon15Diff: 1, win: false })
    const excluded = game({ gold20Diff: 1400, tower20Diff: 1, dragon15Diff: 2 })
    const outside = game({ gold20Diff: 2001, tower20Diff: 1, dragon15Diff: 0 })
    const unknown = game({ gold20Diff: 800, tower20Diff: 1, dragon15Diff: null })
    expect(validFilter(filter, 'winRate')).toBe(true)
    expect(conditionPopulation([low, high, excluded, outside, unknown], filter)).toEqual({
      matched: [low, high],
      unknown: 1
    })
    expect(summarizeMetric([low, high], 'winRate')).toMatchObject({ count: 2, wins: 1, value: 0.5 })
  })

  it('allows a definite branch to resolve missingness but does not negate missing into true', () => {
    const sample = game({ tower20Diff: null, dragon15Diff: 0 })
    const missing = rule('tower20Diff', 0)
    expect(evaluateFilter(missing, sample)).toBeNull()
    expect(evaluateFilter(group('not', missing), sample)).toBeNull()
    expect(evaluateFilter(group('or', missing, rule('dragon15Diff', 0)), sample)).toBe(true)
    expect(evaluateFilter(group('and', missing, rule('dragon15Diff', 1)), sample)).toBe(false)
  })

  it('rejects incomplete, inverted and self-filtering conditions', () => {
    expect(validFilter(group('and'), 'gold20')).toBe(true)
    expect(validFilter(group('and', group('or')), 'gold20')).toBe(false)
    expect(validFilter(group('and', rule('gold20', 0)), 'gold20')).toBe(false)
    expect(validFilter(group('and', rule('gold15', 100, 'between', 50)), 'gold20')).toBe(false)
    expect(validFilter(group('and', rule('gold15', null)), 'gold20')).toBe(false)
    expect(validFilter(group('and', rule('winRate', 0)), 'gold20')).toBe(true)
    expect(validFilter(group('and', rule('gold15', 100, 'outside', 50)), 'gold20')).toBe(false)
    expect(validFilter(group('and', rule('gold15', 50, 'outside')), 'gold20')).toBe(false)
  })

  it('reads strict bounds strictly and treats outside as the complement of inclusive between', () => {
    const values = [-1, 0, 1, 2, 3].map((dragon15Diff) => game({ dragon15Diff }))
    const matched = (operator: Rule['operator'], low: number, high: number | null = null) =>
      conditionPopulation(
        values,
        group('and', rule('dragon15Diff', low, operator, high))
      ).matched.map((sample) => sample.dragon15Diff)
    expect(matched('gt', 0)).toEqual([1, 2, 3])
    expect(matched('lt', 0)).toEqual([-1])
    expect(matched('gte', 0)).toEqual([0, 1, 2, 3])
    expect(matched('between', 0, 2)).toEqual([0, 1, 2])
    expect(matched('outside', 0, 2)).toEqual([-1, 3])
    const missing = game({ dragon15Diff: null })
    for (const operator of ['gt', 'lt', 'outside'] as const)
      expect(evaluateFilter(rule('dragon15Diff', 0, operator, 2), missing)).toBeNull()
  })
})

describe('observed result', () => {
  it('colours game and 资源团 win-rate results, never 同队偏差 or other rates', () => {
    expect(metrics.filter(isWinRateKey)).toEqual([
      'winRate',
      'member:winRate',
      'jungle:winRate',
      'event:objectiveFightWinRate',
      'group:championWinRate',
      'group:versionWinRate',
      'group:tierWinRate',
      'group:rankTierWinRate',
      'group:rolePairWinRate'
    ])
  })
  it('excludes short games and missing values, but includes observed zero and negative values', () => {
    const short = game({ duration: 1199, tower20Diff: 5 })
    const zero = game({ duration: 1200, tower20Diff: 0 })
    const negative = game({ tower20Diff: -2 })
    expect(metricValue(short, 'tower20Diff')).toBeNull()
    expect(summarizeMetric([short, zero, negative], 'tower20Diff')).toEqual({
      count: 2,
      value: -1,
      interval: null,
      wins: null
    })
    expect(summarizeMetric([short], 'tower20Diff').value).toBeNull()
    expect(summarizeMetric([], 'winRate').interval).toBeNull()
  })

  it('uses pooled elapsed minutes for bloodiness', () => {
    const teamMetrics = {
      totalKills: 20,
      dragons: 0,
      barons: 0,
      dragonSouls: 0,
      elderDragons: 0,
      firstTowerTime: null,
      firstDragonTime: null
    }
    const sample = [
      game({ duration: 600, teamMetrics }),
      game({ duration: 1200, teamMetrics: { ...teamMetrics, totalKills: 10 } }),
      game({ duration: 1200 })
    ]
    expect(summarizeMetric(sample, 'bloodiness')).toMatchObject({ value: 1, count: 2 })
  })
})
