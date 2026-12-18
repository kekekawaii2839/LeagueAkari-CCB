import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import {
  aggregateNativeMetric,
  nativeGameMetrics,
  nativeMetricDefinitions,
  nativeMetricKeys
} from '@shared/shards/member-analysis/native-metrics'

import { aggregateConversion, earlyGoldDiff } from './analytics'
import { type EventMetric, eventSections } from './event-results'

// Group keys of the team table (team-metrics.ts names them from the catalog).
const basic = '基础与资源'
const early = '前期差值'
const baseMetrics = [
  { key: 'games', group: basic, format: 'int', kind: 'count' },
  { key: 'winRate', group: basic, format: 'pct', kind: 'win' }
] as const
// The end gold difference is a native whole-game observation, but it reads as
// a signed own-minus-enemy difference (sign, tone, zero reference).
const endGold = 'teamGoldDiffEnd'
const nativeMetrics = nativeMetricKeys
  .filter((key) => key !== 'damageTakenPerDeath' && key !== endGold)
  .map((key) => ({
    key,
    group: basic,
    format: nativeMetricDefinitions[key].fmt,
    kind: 'native' as const
  }))
const differenceMetrics = [
  ['gold15', 'goldDiff'],
  ['gold20', 'goldDiff'],
  ['dragon15Diff', 'num'],
  ['grub15Diff', 'num'],
  ['objectiveFight15Diff', 'num'],
  ['tower20Diff', 'num'],
  ['upperGold15', 'goldDiff'],
  ['botGold15', 'goldDiff']
] as const
const differences = [
  // Kept last in the basic group, right before the timed gold differences.
  { key: endGold, group: basic, format: 'goldDiff', kind: 'difference' } as const,
  ...differenceMetrics.map(([key, format]) => ({
    key,
    group: early,
    format,
    kind: 'difference' as const
  }))
]
const eventTotals = [
  ['killEpisodes', '击杀后的兑现'],
  ['convertedKillEpisodes', '击杀后的兑现'],
  ['killToEpicEpisodes', '击杀后的兑现'],
  ['killToTowerEpisodes', '击杀后的兑现'],
  ['deathEpisodes', '死亡代价'],
  ['highCostDeathEpisodes', '死亡代价'],
  ['cleanObjectives', '资源团'],
  ['objectiveFightSamples', '资源团'],
  ['objectiveFightWins', '资源团'],
  ['tradedEnemyObjectives', '跨图交换']
] as const

const eventMetric = (group: string, event: EventMetric) => ({
  key: event.key,
  group,
  format: event.format ?? 'num',
  kind: 'event' as const,
  event
})

export const teamMetricDefinitions = [
  ...baseMetrics,
  ...nativeMetrics,
  ...differences,
  ...eventSections.flatMap(({ title, metrics, extra }) =>
    [...metrics, ...extra].map((event) => eventMetric(title, event))
  ),
  ...eventTotals.map(([key, group]) => eventMetric(group, { key, format: 'int', fields: [key] }))
]
// Objective control true of the whole team, read from the match's team record when it has one
// and otherwise from the tracked jungler's record. Not rows of the team table.
const objectiveFields = {
  firstDragonRate: ['firstDragon', 'gotFirstDragon'],
  voidgrubsPG: ['voidgrubs', 'voidgrubs'],
  heraldsPG: ['heralds', 'heralds']
} as const
export const teamObjectiveMetrics = (
  Object.keys(objectiveFields) as (keyof typeof objectiveFields)[]
).map((key) => ({
  key,
  group: '资源控制',
  format: key === 'firstDragonRate' ? ('pct' as const) : ('num' as const),
  kind: 'objective' as const
}))
export function teamObjectiveValue(
  game: MemberAnalysisGame,
  key: keyof typeof objectiveFields
): number | null {
  const [teamField, jungleField] = objectiveFields[key]
  const team = (game.teamMetrics as Record<string, unknown> | undefined)?.[teamField]
  const value = team !== undefined && team !== null ? team : game.jungle?.[jungleField]
  if (typeof value === 'boolean') return Number(value)
  return finite(value) ? value : null
}

export type TeamMetricDefinition =
  (typeof teamMetricDefinitions)[number] | (typeof teamObjectiveMetrics)[number]
export const teamMetricByKey = new Map<string, TeamMetricDefinition>(
  [...teamMetricDefinitions, ...teamObjectiveMetrics].map((metric) => [metric.key, metric])
)

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
function differenceValue(game: MemberAnalysisGame, key: (typeof differences)[number]['key']) {
  if (key === endGold) return nativeGameMetrics(game).teamGoldDiffEnd
  if (key === 'gold15') return earlyGoldDiff(game, '15')
  if (key === 'gold20') return earlyGoldDiff(game, '20')
  return game.duration >= (key === 'tower20Diff' ? 1200 : 900) ? game[key] : null
}

export function teamMetricKnown(game: MemberAnalysisGame, metric: TeamMetricDefinition) {
  if (metric.kind === 'native') return finite(nativeGameMetrics(game)[metric.key])
  if (metric.kind === 'difference') return finite(differenceValue(game, metric.key))
  if (metric.kind === 'event')
    return metric.event.fields.every((key) => finite(game.eventDecision?.[key]))
  if (metric.kind === 'objective') return teamObjectiveValue(game, metric.key) !== null
  return true
}

type MetricValue = {
  value: number | null
  numerator: number | null
  denominator: number | null
  denominatorUnit: 'games' | 'minutes' | 'count'
}

/** The caller supplies one observation per match, with no member-row projection. */
export function aggregateTeamMetric(
  valid: MemberAnalysisGame[],
  metric: TeamMetricDefinition
): MetricValue {
  const denominatorUnit = 'games' as const
  if (!valid.length) return { value: null, numerator: null, denominator: null, denominatorUnit }
  if (metric.kind === 'native')
    return {
      ...aggregateNativeMetric(valid, metric.key),
      denominatorUnit: metric.key === 'bloodiness' ? 'minutes' : 'games'
    }
  if (metric.kind === 'event') {
    const event = metric.event
    const value = aggregateConversion(valid)[0][event.key]
    const sum = (key: (typeof event.fields)[number]) =>
      valid.reduce((total, game) => total + game.eventDecision![key], 0)
    return {
      value: finite(value) ? value : null,
      numerator: sum(event.counts?.[0] ?? event.fields[0]),
      denominator: event.counts
        ? sum(event.counts[1])
        : event.samples
          ? sum(event.samples)
          : metric.format === 'int'
            ? null
            : valid.length,
      denominatorUnit: event.counts || event.samples ? 'count' : 'games'
    }
  }
  if (metric.kind === 'count')
    return { value: valid.length, numerator: valid.length, denominator: null, denominatorUnit }
  const numerator =
    metric.kind === 'win'
      ? valid.filter((game) => game.win).length
      : metric.kind === 'objective'
        ? valid.reduce((total, game) => total + teamObjectiveValue(game, metric.key)!, 0)
        : valid.reduce((total, game) => total + differenceValue(game, metric.key)!, 0)
  return { value: numerator / valid.length, numerator, denominator: valid.length, denominatorUnit }
}
