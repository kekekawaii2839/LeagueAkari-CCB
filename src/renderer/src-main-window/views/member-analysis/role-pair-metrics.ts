import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { aggregateNativeMetric } from '@shared/shards/member-analysis/native-metrics'

import { type PairAggregate, aggregateConversion } from './analytics'
import { eventMetricValue } from './event-results'
import type { MetricFormat } from './metric-defs'
import {
  type MetricGroup,
  formatMetricValue,
  metricById,
  metricGroupOrder,
  metricHelp,
  metricIds,
  metricName,
  metricSource
} from './metrics'
import { aggregateTeamMetric, teamMetricByKey, teamMetricKnown } from './team-metric-domain'
import { finiteOrNull, isWinRateKey } from './visualization'

// Every metric describes the matches of one ordered role pairing (one observation
// per match), never the sum of the two members' contributions. The pair aggregate
// keeps its established fields; every other team metric is evaluated on the same
// ordered-pair matches.
const pairFields: ReadonlySet<string> = new Set([
  'counterMean',
  'upperGold15',
  'botGold15',
  'gold20Diff',
  'tower20Diff',
  'objectiveFight15Diff',
  'dragon15Diff',
  'grub15Diff'
])

/**
 * The 分路组合 picker: the team metrics plus the pair's OP.GG difference (catalog ids).
 * 胜率 is the table's own column, so it is not offered a second time.
 */
export const rolePairMetricKeys = metricIds('pair').filter((id) => id !== 'winRate')
// The OP.GG reference has its own line in the detail.
const detailKeys = rolePairMetricKeys.filter((id) => id !== 'counterMean')
/** Groups of the detail list, in the catalog's order. */
export const rolePairMetricGroups = metricGroupOrder.filter((group) =>
  detailKeys.some((id) => metricById(id)!.group === group)
)

export type RolePairMetricOption = {
  value: string
  group: MetricGroup
  label: string
  format: MetricFormat
  /** Zero-centred values; `tone` additionally marks them better/worse for the own team. */
  signed: boolean
  tone: boolean
  /** A win rate (胜率, 资源团胜率): the number takes the win-rate neutral band (design-spec §3.2). */
  winRate?: boolean
  definition: string
}

/** Locale-dependent copy; call inside a computed so a language switch refreshes it. */
export function rolePairMetricOptions(): RolePairMetricOption[] {
  return rolePairMetricKeys.map((id) => {
    const metric = metricById(id)!
    const signed = metric.direction === 'zero'
    return {
      value: id,
      group: metric.group,
      label: metricName(id),
      format: metric.format,
      signed,
      tone: signed,
      winRate: isWinRateKey(id),
      definition: metricHelp(id)
    }
  })
}

export function formatRolePairMetric(value: unknown, option: RolePairMetricOption | undefined) {
  return option ? formatMetricValue(option.value, value) : '—'
}

/**
 * Values for the selected ordered-pair row. A metric no match observed is null, never zero.
 */
export function aggregateRolePairMetrics(row: PairAggregate, games: MemberAnalysisGame[]) {
  const values: Record<string, number | null> = {}
  // Only matches with event data contribute to event totals, as in aggregateConversion.
  const eventGames = games.filter((game) => game.eventDecision)
  const conversion = eventGames.length ? aggregateConversion(eventGames)[0] : undefined
  for (const key of rolePairMetricKeys) {
    const field = metricSource(key, 'pair')
    if (field && pairFields.has(field)) {
      values[key] = finiteOrNull(row[field as keyof PairAggregate])
      continue
    }
    const metric = teamMetricByKey.get(metricSource(key, 'team')!)!
    if (!games.length) values[key] = null
    else if (metric.kind === 'native')
      values[key] = finiteOrNull(aggregateNativeMetric(games, metric.key).value)
    else if (metric.kind === 'event')
      values[key] = eventMetricValue(metric.event, conversion, eventGames)
    else {
      const valid = games.filter((game) => teamMetricKnown(game, metric))
      values[key] = aggregateTeamMetric(valid, metric).value
    }
  }
  return { values }
}
