import { type MemberAnalysisGame, MemberAnalysisRoleSchema } from '@shared/shards/member-analysis'
import { nativeGameMetrics, nativeMetricKeys } from '@shared/shards/member-analysis/native-metrics'

import { earlyGoldDiff } from '../analytics'
import { isIdentifiedChampion } from '../champion-pools'
import { teamObjectiveMetrics, teamObjectiveValue } from '../team-metric-domain'
import { wilsonInterval } from '../visualization'
import {
  type ExtraMetric,
  type Player,
  type Subject,
  extraMetricSummary,
  extraMetricValue,
  extraMetrics,
  memberScope,
  observationOnly
} from './metric-catalog'

const teamNativeKeys = nativeMetricKeys.filter((key) => key !== 'damageTakenPerDeath')
/** Team differences at a minute: the match length (seconds) a value needs. Names are the catalog's. */
export const timedDifferenceMetrics = {
  upperGold15: 900,
  botGold15: 900,
  dragon15Diff: 900,
  grub15Diff: 900,
  objectiveFight15Diff: 900,
  tower20Diff: 1200
} as const
// Objective control of the whole team (首龙控制率, 场均巢虫, 场均先锋).
const teamObjectiveKeys = teamObjectiveMetrics.map((metric) => metric.key)
const teamMetrics = [
  'winRate',
  'gold15',
  'gold20',
  ...(Object.keys(timedDifferenceMetrics) as (keyof typeof timedDifferenceMetrics)[]),
  ...teamNativeKeys,
  ...teamObjectiveKeys
] as const
export const metrics = [...teamMetrics, ...extraMetrics]
export type Metric = (typeof teamMetrics)[number] | ExtraMetric
const metricSet = new Set<unknown>(metrics)
export const isMetric = (value: unknown): value is Metric => metricSet.has(value)
export type Operator = 'gte' | 'gt' | 'lte' | 'lt' | 'eq' | 'between' | 'outside'
/** Both bounds are inclusive: `outside` is the exact complement of `between`. */
export const rangeOperator = (operator: Operator) =>
  operator === 'between' || operator === 'outside'
export type Rule = {
  id: string | number
  kind: 'rule'
  metric: Metric
  operator: Operator
  low: number | null
  high: number | null
}
export type Group = {
  id: string | number
  kind: 'and' | 'or' | 'not' | 'anyone' | 'everyone' | 'player'
  children: FilterNode[]
  member?: string
}
export type PositionRule = { id: string | number; kind: 'position'; role: Player['role'] }
/** Canonical champion names from the published sample; a member matches any of them. */
export type ChampionRule = { id: string | number; kind: 'champion'; champions: string[] }
/** Holds for the member in scope; a named member who is absent is decided by `player`. */
export type PresenceRule = { id: string | number; kind: 'present' }
export type FilterNode = Rule | PositionRule | ChampionRule | PresenceRule | Group
export function isPosition(value: unknown): value is Player['role'] {
  return MemberAnalysisRoleSchema.options.some((role) => role === value)
}
type Verdict = boolean | null

/** Each value is from one published team-side match. Unavailable is not zero. */
export function metricValue(
  game: MemberAnalysisGame,
  metric: Metric,
  player?: Player
): number | null {
  if (metric.includes(':')) return extraMetricValue(game, metric as ExtraMetric, player)
  const value =
    metric === 'winRate'
      ? Number(game.win)
      : metric === 'gold15'
        ? earlyGoldDiff(game, '15')
        : metric === 'gold20'
          ? earlyGoldDiff(game, '20')
          : metric in timedDifferenceMetrics
            ? timedDifferenceValue(game, metric as keyof typeof timedDifferenceMetrics)
            : teamObjectiveKeys.includes(metric as (typeof teamObjectiveKeys)[number])
              ? teamObjectiveValue(game, metric as (typeof teamObjectiveKeys)[number])
              : nativeGameMetrics(game)[metric as (typeof teamNativeKeys)[number]]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function timedDifferenceValue(game: MemberAnalysisGame, key: keyof typeof timedDifferenceMetrics) {
  return game.duration >= timedDifferenceMetrics[key] ? game[key] : null
}

export function validFilter(
  node: FilterNode,
  target: Metric,
  root = true,
  scoped = false
): boolean {
  if (node.kind === 'position') return scoped && isPosition(node.role)
  if (node.kind === 'present') return scoped
  if (node.kind === 'champion') return scoped && node.champions.length > 0
  if (node.kind !== 'rule') {
    if (root && node.children.length === 0) return node.kind === 'and'
    return (
      node.children.length > 0 &&
      (node.kind !== 'player' || !!node.member) &&
      (node.kind === 'and' || node.kind === 'or' || node.children.length === 1) &&
      node.children.every((child) =>
        validFilter(
          child,
          target,
          false,
          scoped || ['player', 'anyone', 'everyone'].includes(node.kind)
        )
      )
    )
  }
  return (
    node.metric !== target &&
    !observationOnly(node.metric) &&
    node.low !== null &&
    Number.isFinite(node.low) &&
    (node.metric === 'winRate'
      ? node.operator === 'eq' && (node.low === 0 || node.low === 1)
      : !rangeOperator(node.operator) ||
        (node.high !== null && Number.isFinite(node.high) && node.low <= node.high))
  )
}

export function evaluateFilter(
  node: FilterNode,
  game: MemberAnalysisGame,
  player?: Player
): Verdict {
  if (node.kind === 'position') return player ? player.role === node.role : null
  if (node.kind === 'present') return player ? true : null
  if (node.kind === 'champion')
    // An unidentified pick is missing, not a different champion.
    return player && isIdentifiedChampion(player.champion)
      ? node.champions.includes(player.champion)
      : null
  if (node.kind === 'rule') {
    if (!player && memberScope(node.metric))
      return fold(
        game.players.map((row) => evaluateFilter(node, game, row)),
        'or',
        true
      )
    const value = metricValue(game, node.metric, player)
    if (value === null || node.low === null) return null
    if (rangeOperator(node.operator)) {
      if (node.high === null) return null
      const inside = value >= node.low && value <= node.high
      return node.operator === 'between' ? inside : !inside
    }
    if (node.operator === 'eq') return value === node.low
    if (node.operator === 'gt') return value > node.low
    if (node.operator === 'lt') return value < node.low
    return node.operator === 'gte' ? value >= node.low : value <= node.low
  }
  if (node.kind === 'not') {
    const result = node.children[0] ? evaluateFilter(node.children[0], game, player) : null
    return result === null ? null : !result
  }
  if (node.kind === 'player') {
    if (!node.member || !node.children[0]) return null
    const member = game.players.find((row) => row.player === node.member)
    return member ? evaluateFilter(node.children[0], game, member) : false
  }
  if (node.kind === 'anyone' || node.kind === 'everyone') {
    const child = node.children[0]
    return child
      ? fold(
          game.players.map((row) => evaluateFilter(child, game, row)),
          node.kind === 'anyone' ? 'or' : 'and',
          true
        )
      : null
  }
  return fold(
    node.children.map((child) => evaluateFilter(child, game, player)),
    node.kind,
    false
  )
}

function fold(values: Verdict[], kind: 'and' | 'or', missingIfEmpty: boolean): Verdict {
  if (missingIfEmpty && !values.length) return null
  const decisive = kind === 'or'
  if (values.includes(decisive)) return decisive
  return values.includes(null) ? null : !decisive
}

export function conditionPopulation(games: MemberAnalysisGame[], filter: Group) {
  const matched: MemberAnalysisGame[] = []
  let unknown = 0
  for (const game of games) {
    const verdict = evaluateFilter(filter, game)
    if (verdict === true) matched.push(game)
    else if (verdict === null) unknown++
  }
  return { matched, unknown }
}

export function summarizeMetric(
  games: MemberAnalysisGame[],
  metric: Metric,
  subject?: Subject
): {
  value: number | null
  count: number
  wins: number | null
  interval: ReturnType<typeof wilsonInterval>
  contributingGames?: MemberAnalysisGame[]
} {
  if (metric.includes(':'))
    return {
      ...extraMetricSummary(games, metric as ExtraMetric, subject),
      wins: null,
      interval: null
    }
  let count = 0,
    sum = 0,
    denominator = 0
  for (const game of games) {
    const value = metricValue(game, metric)
    if (value === null) continue
    count++
    // Match the team table: bloodiness is total kills ÷ total elapsed minutes.
    sum += metric === 'bloodiness' ? game.teamMetrics!.totalKills! : value
    denominator += metric === 'bloodiness' ? game.duration / 60 : 1
  }
  return {
    count,
    value: denominator ? sum / denominator : null,
    wins: metric === 'winRate' ? sum : null,
    interval: metric === 'winRate' ? wilsonInterval(sum, count) : null
  }
}
