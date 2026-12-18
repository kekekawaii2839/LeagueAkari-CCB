// sort-imports-ignore
import '../test-i18n'
import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { describe, expect, it } from 'vitest'
import { roleMetricGroups, jungleGroups } from '../metric-defs'
import { eventSections } from '../event-results'
import { uiText } from '../ui-text'
import {
  compileTree,
  newClause,
  newGroup,
  newRow,
  type ChampionClause,
  type Clause,
  type MetricClause,
  type PositionClause,
  type TreeLogic,
  type TreeNode
} from './condition-tree'
import { conditionPopulation, metricValue, metrics, summarizeMetric, validFilter } from './domain'
import { observationOnly } from './metric-catalog'
import { conditionalMetricId, conditionalMetricIds, conditionalMetricKey } from './metric-ids'
import { describeCondition, metricCopy } from './presentation'

const row = (more: Partial<MemberAnalysisPlayerGame> = {}) =>
  ({
    player: 'Member A',
    role: 'TOP',
    champion: 'Darius',
    minutes: 10,
    kills: 1,
    deaths: 0,
    assists: 0,
    damage: 1000,
    teamKills: 3,
    ...more
  }) as MemberAnalysisPlayerGame
const match = (more: Partial<MemberAnalysisGame> = {}) =>
  ({
    gameId: 1,
    duration: 1500,
    patch: '16.1',
    side: 'Blue',
    win: true,
    players: [row()],
    eventDecision: null,
    ...more
  }) as MemberAnalysisGame
const atLeast = (metric: NonNullable<MetricClause['metric']>, low: number): MetricClause => ({
  ...(newClause(metric) as MetricClause),
  low
})
const champions = (names: string[]): ChampionClause => ({
  ...(newClause('champion') as ChampionClause),
  champions: names
})
const position = (role: PositionClause['role']): PositionClause => ({
  ...(newClause('position') as PositionClause),
  role
})
/** One row: its clauses are about the same member of the game. */
const memberA = (clauses: Clause[], join: TreeLogic = 'and') =>
  newRow({ subject: 'member', member: 'Member A', join, clauses })
const anyone = (clause: Clause) => newRow({ subject: 'any', clauses: [clause] })
const ofGame = (clause: Clause) => newRow({ subject: 'game', clauses: [clause] })
const filterOf = (...children: TreeNode[]) => compileTree(newGroup({ children }), 'winRate')

describe('metric catalog and condition tree', () => {
  it('exposes the role, jungle numeric and event families from their source-defined columns', () => {
    for (const { columns } of Object.values(roleMetricGroups))
      for (const key of columns) expect(metrics).toContain(`member:${key}`)
    for (const { columns } of Object.values(jungleGroups))
      for (const key of columns.filter((key) => key !== 'startDistribution'))
        expect(metrics).toContain(`jungle:${key}`)
    for (const { metrics: section, extra } of eventSections)
      for (const { key } of [...section, ...extra]) expect(metrics).toContain(`event:${key}`)
    expect(new Set(metrics).size).toBe(metrics.length)
    for (const metric of metrics) expect(metricCopy(metric).label.length, metric).toBeGreaterThan(0)
  })

  it('keeps observation-only grouped metrics out of per-match conditions', () => {
    const a = match()
    const b = match({ gameId: 2, win: false, players: [row({ champion: 'Garen' })] })
    const c = match({ gameId: 3, patch: '16.2' })
    const champion = { player: 'Member A', role: 'TOP' as const, champion: 'Darius' }
    expect(observationOnly('group:championPickRate')).toBe(true)
    expect(filterOf(anyone(atLeast('group:championPickRate', 0.5))).children).toEqual([])
    expect(summarizeMetric([a, b], 'group:championPickRate', champion)).toMatchObject({
      value: 0.5,
      count: 2
    })
    expect(summarizeMetric([b], 'group:championPickRate', champion)).toMatchObject({
      value: 0,
      count: 1
    })
    expect(summarizeMetric([a, b, c], 'group:versionWinRate', { patch: '16.1' })).toMatchObject({
      value: 0.5,
      count: 2
    })
  })

  it('reads scatter targets over any metric about the member, whole-team ones included', () => {
    const games = [1, 2, 3].map((gameId) =>
      match({ gameId, tower20Diff: gameId - 2, players: [row({ gd15: gameId * 100 })] })
    )
    const subject = {
      player: 'Member A',
      role: 'TOP' as const,
      scatterX: 'tower20Diff',
      scatterY: 'gd15'
    }
    expect(summarizeMetric(games, 'group:scatterPearson', subject)).toMatchObject({ count: 3 })
    expect(summarizeMetric(games, 'group:scatterPearson', subject).value).toBeCloseTo(1)
    expect(summarizeMetric(games, 'group:scatterSlope', subject).value).toBeCloseTo(100)
  })

  it('retains pooled member denominators after filtering, instead of averaging match-level rates', () => {
    const a = match()
    const b = match({ gameId: 2, players: [row({ minutes: 20, damage: 8000 })] })
    expect(
      summarizeMetric([a, b], 'member:dpm', { player: 'Member A', role: 'TOP' })
    ).toMatchObject({ value: 300, count: 2 })
  })

  it('applies a row’s conditions to the same member in the same match', () => {
    const separate = match({
      players: [row({ kills: 5, damage: 100 }), row({ player: 'Member B', kills: 0, damage: 2000 })]
    })
    const together = match({ gameId: 2, players: [row({ kills: 5, damage: 2000 })] })
    const filter = filterOf(memberA([atLeast('member:killsPG', 4), atLeast('member:dpm', 150)]))
    expect(validFilter(filter, 'winRate')).toBe(true)
    expect(conditionPopulation([separate, together], filter)).toEqual({
      matched: [together],
      unknown: 0
    })
  })

  it('binds position and numeric clauses to the row member, unlike separate any-member rows', () => {
    const top = position('TOP')
    const otherTop = match({
      gameId: 10,
      players: [row({ role: 'MIDDLE', damage: 2000 }), row({ player: 'Member B', damage: 2000 })]
    })
    const damageOnOtherRow = match({
      gameId: 11,
      players: [row({ damage: 100 }), row({ player: 'Member B', role: 'MIDDLE', damage: 2000 })]
    })
    const combined = match({ gameId: 12, players: [row({ damage: 2000 })] })
    const games = [otherTop, damageOnOtherRow, combined]
    const scoped = filterOf(memberA([top, atLeast('member:dpm', 150)]))
    expect(validFilter(scoped, 'winRate')).toBe(true)
    expect(conditionPopulation(games, scoped)).toEqual({ matched: [combined], unknown: 0 })
    // Separate any-member rows each find their own member.
    expect(
      conditionPopulation(games, filterOf(anyone(top), anyone(atLeast('member:dpm', 150))))
    ).toEqual({
      matched: games,
      unknown: 0
    })
  })

  it('filters by the selected member champion pick, keeping unidentified picks unknown', () => {
    const pick = champions(['Darius', 'Garen'])
    const filter = filterOf(memberA([pick, atLeast('member:dpm', 150)]))
    expect(validFilter(filter, 'winRate')).toBe(true)

    const darius = match({ gameId: 20, players: [row({ damage: 2000 })] })
    const garen = match({ gameId: 21, players: [row({ champion: 'Garen', damage: 2000 })] })
    const lowDamage = match({ gameId: 22, players: [row({ damage: 100 })] })
    const otherMember = match({
      gameId: 23,
      players: [
        row({ champion: 'Ahri', damage: 2000 }),
        row({ player: 'Member B', champion: 'Darius' })
      ]
    })
    const unidentified = match({ gameId: 24, players: [row({ champion: '未知', damage: 2000 })] })
    expect(
      conditionPopulation([darius, garen, lowDamage, otherMember, unidentified], filter)
    ).toEqual({ matched: [darius, garen], unknown: 1 })
    expect(describeCondition(pick, (name) => `«${name}»`)).toBe(
      uiText('conditionalTreeChampionIsOneOf', {
        champions: ['«Darius»', '«Garen»'].join(uiText('conditionalTreeListJoin'))
      })
    )

    expect(conditionPopulation([otherMember], filterOf(anyone(pick)))).toEqual({
      matched: [otherMember],
      unknown: 0
    })
    // A champion clause without champions takes no part yet.
    expect(filterOf(anyone(champions([]))).children).toEqual([])
  })

  it('checks rows about any member and about a named member each against their own member', () => {
    const anyDarius = anyone(champions(['Darius']))
    const memberB = newRow({
      subject: 'member',
      member: 'Member B',
      clauses: [champions(['Ahri', 'Darius'])]
    })
    const filter = filterOf(anyDarius, memberB)
    expect(validFilter(filter, 'winRate')).toBe(true)
    const both = match({
      gameId: 30,
      players: [row(), row({ player: 'Member B', champion: 'Ahri' })]
    })
    const onlyA = match({
      gameId: 31,
      players: [row(), row({ player: 'Member B', champion: 'Garen' })]
    })
    const bUnidentified = match({
      gameId: 32,
      players: [row(), row({ player: 'Member B', champion: '-1' })]
    })
    // A named member who is absent does not meet the condition: that is known, not missing.
    const bAbsent = match({ gameId: 33, players: [row()] })
    expect(conditionPopulation([both, onlyA, bUnidentified, bAbsent], filter)).toEqual({
      matched: [both],
      unknown: 1
    })
  })

  it('offers the catalog lists, each metric read by its existing computation', () => {
    // 观察指标: everything once; 「本局」: whole-team metrics; 「某成员」: the member's own.
    expect(conditionalMetricIds('observe')).toHaveLength(152)
    expect(conditionalMetricIds('team')).toHaveLength(46)
    expect(conditionalMetricIds('memberRow')).toHaveLength(80)
    expect(conditionalMetricKey('gd15', 'memberRow')).toBe('member:gd15')
    expect(conditionalMetricKey('level3GankRate', 'memberRow')).toBe('jungle:level3GankRate')
    expect(conditionalMetricKey('dragon15', 'team')).toBe('dragon15Diff')
    expect(conditionalMetricKey('killEpisodes', 'team')).toBe('event:killEpisodes')
    expect(conditionalMetricKey('voidgrubsPG', 'team')).toBe('voidgrubsPG')
    expect(conditionalMetricKey('voidgrubsPG', 'observe')).toBe('jungle:voidgrubsPG')
    expect(conditionalMetricKey('counterMean', 'observe')).toBe('group:rolePairCounter')
    expect(conditionalMetricKey('championPickRate', 'observe')).toBe('group:championPickRate')
    // Keys chosen before the catalog keep showing their metric.
    expect(conditionalMetricId('group:rolePairUpperGold')).toBe('upperGold15')
    expect(conditionalMetricId('member:gd15')).toBe('gd15')
    // Names carry no 「成员分路 ·」「仅观察 ·」 prefixes.
    expect(metricCopy('jungle:level3GankRate').label).toBe('3级抓人率')
    expect(metricCopy('group:championPickRate').label).toBe('英雄选取率')
  })

  it('reads the team objective control of a 「本局」 row from the jungler record', () => {
    const game = match({
      jungle: { player: 'Member A', voidgrubs: 3, heralds: 0, gotFirstDragon: true }
    } as Partial<MemberAnalysisGame>)
    expect(metricValue(game, 'voidgrubsPG')).toBe(3)
    expect(metricValue(game, 'heraldsPG')).toBe(0)
    expect(metricValue(game, 'firstDragonRate')).toBe(1)
    expect(metricValue(match(), 'voidgrubsPG')).toBeNull()
  })

  it('joins top-level rows with OR when the root asks for any of them', () => {
    const filter = compileTree(
      newGroup({
        logic: 'or',
        children: [ofGame(atLeast('tower20Diff', 1)), ofGame(atLeast('dragon15Diff', 1))]
      }),
      'winRate'
    )
    const tower = match({ gameId: 1, tower20Diff: 1, dragon15Diff: 0 })
    const dragon = match({ gameId: 2, tower20Diff: 0, dragon15Diff: 1 })
    const neither = match({ gameId: 3, tower20Diff: 0, dragon15Diff: 0 })
    expect(conditionPopulation([tower, dragon, neither], filter)).toEqual({
      matched: [tower, dragon],
      unknown: 0
    })
  })

  it('recalculates mid-lane gold difference from the effective games, not all matching games', () => {
    const fixtures = [
      match({ gameId: 1, players: [row({ role: 'MIDDLE', pings: 12, gd15: 500 })] }),
      match({ gameId: 2, players: [row({ role: 'MIDDLE', pings: 2, gd15: -338 })] }),
      match({ gameId: 3, players: [row({ role: 'MIDDLE', pings: 20, gd15: null })] }),
      match({ gameId: 4, players: [row({ role: 'TOP', pings: 12, gd15: 1500 })] }),
      match({ gameId: 5, players: [row({ role: 'TOP', pings: 2, gd15: -900 })] })
    ]
    const subject = { player: 'Member A', role: 'MIDDLE' as const }
    const results = (kind: 'and' | 'or', operator: 'gte' | 'lte') => {
      const filter = filterOf(
        memberA([{ ...atLeast('member:pingsPG', 8), operator }, position('MIDDLE')], kind)
      )
      const { matched } = conditionPopulation(fixtures, filter)
      return { matched, metric: summarizeMetric(matched, 'member:gd15', subject) }
    }
    const baseline = summarizeMetric(fixtures, 'member:gd15', subject)
    const highOr = results('or', 'gte')
    const lowOr = results('or', 'lte')
    expect(highOr.matched).not.toEqual(lowOr.matched)
    expect(highOr.metric).toEqual(baseline)
    expect(lowOr.metric).toEqual(baseline)
    expect(baseline).toMatchObject({ value: 81, count: 2 })
    expect(results('and', 'gte').metric).toMatchObject({ value: 500, count: 1 })
    expect(results('and', 'lte').metric).toMatchObject({ value: -338, count: 1 })
  })
})
