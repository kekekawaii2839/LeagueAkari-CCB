import type { MemberAnalysisGame } from '@shared/shards/member-analysis'

import { aggregateConversion } from './analytics'
import { eventMetricValue, eventSections, eventSideGames } from './event-results'
import {
  type MetricGroup,
  formatMetricValue,
  metricBySource,
  metricGroupName,
  metricHelp,
  metricName
} from './metrics'
import {
  type TeamMetricDefinition,
  aggregateTeamMetric,
  teamMetricDefinitions,
  teamMetricKnown
} from './team-metric-domain'
import { uiText } from './ui-text'
import { isWinRateKey, winRateTone } from './visualization'

export const teamMetricGroups = [
  '全部指标',
  '基础与资源',
  '前期差值',
  ...eventSections.map((section) => section.title)
]
// Every group of the table is a catalog group; 全部指标 shows them all.
const catalogGroups: Record<string, MetricGroup> = {
  基础与资源: 'basic',
  前期差值: 'early',
  击杀后的兑现: 'conversion',
  死亡代价: 'deathCost',
  资源团: 'fights',
  跨图交换: 'trade'
}
export const teamMetricGroupLabel = (group: string) =>
  group === '全部指标'
    ? uiText('teamTableGroupAll')
    : catalogGroups[group]
      ? metricGroupName(catalogGroups[group])
      : group
export type TeamMetricCell = {
  value: string
  tone?: 'positive' | 'negative'
}
export type TeamMetricRow = {
  key: string
  group: string
  label: string
  definition: string
  cells: TeamMetricCell[]
}

/** The catalog metric of a row: its one name, i and format. */
const teamMetricId = (metric: TeamMetricDefinition) =>
  metricBySource('team', metric.key)?.id ?? metric.key
const teamMetricLabel = (metric: TeamMetricDefinition) => metricName(teamMetricId(metric))
const teamMetricDescription = (metric: TeamMetricDefinition) => metricHelp(teamMetricId(metric))

// Win rates, the game's and 资源团胜率 alike, take the neutral-band colour (design-spec §3.2).
const rateTone = (rate: unknown): TeamMetricCell['tone'] => {
  const tone = winRateTone(rate)
  return tone === 'positive' || tone === 'negative' ? tone : undefined
}

// One observation is one match, never one tracked member. All groups share the global sample.
export function teamMetricRows(games: MemberAnalysisGame[]): TeamMetricRow[] {
  const sides = ['总计', '蓝方', '红方'] as const
  const populations = sides.map((side) => eventSideGames(games, side))
  const conversion = populations.map((population) => aggregateConversion(population)[0])
  return teamMetricDefinitions.map((metric) => {
    const { key, group } = metric
    const id = teamMetricId(metric)
    // The value, name and i (with its unit) are the catalog metric's; no unit suffix.
    return {
      key,
      group,
      label: teamMetricLabel(metric),
      definition: teamMetricDescription(metric),
      cells: populations.map((population, index) => {
        if (metric.kind === 'event') {
          const value = eventMetricValue(metric.event, conversion[index], population)
          return {
            value: formatMetricValue(id, value),
            tone: isWinRateKey(metric.key) && value !== null ? rateTone(value) : undefined
          }
        }
        if (metric.kind === 'count') return { value: formatMetricValue(id, population.length) }
        const valid = population.filter((game) => teamMetricKnown(game, metric))
        const { value } = aggregateTeamMetric(valid, metric)
        if (metric.kind === 'win')
          return { value: formatMetricValue(id, value), tone: rateTone(value) }
        const difference = metric.kind === 'difference'
        const text = formatMetricValue(id, value)
        // A difference that reads 0 takes no tone.
        return {
          value: text,
          tone:
            !difference || value === null || text === '0'
              ? undefined
              : value > 0
                ? 'positive'
                : 'negative'
        }
      })
    }
  })
}
