import { type MetricSources, metricIds, metricSource, migrateMetricId } from '../metrics'
import { trendMetrics } from './domain'

// The picker offers catalog metrics; the trend computation keeps its own keys.
const known = new Set(trendMetrics.map((metric) => metric.key))
const keyFrom = (id: string, families: [keyof MetricSources, string][]) => {
  for (const [family, prefix] of families) {
    const source = metricSource(id, family)
    if (source && known.has(`${prefix}:${source}`)) return `${prefix}:${source}`
  }
  return null
}

export type TrendScope = 'personal' | 'team'
/** 个人: everything about a member; 团队: everything about the whole team (design-spec §5). */
export const trendMetricIds: Record<TrendScope, readonly string[]> = {
  personal: metricIds('member'),
  team: metricIds('team')
}
const keys: Record<TrendScope, Map<string, string>> = {
  // The member's own value; a whole-team metric over the matches the member played.
  personal: new Map(
    trendMetricIds.personal.flatMap((id) => {
      const key = keyFrom(id, [
        ['native', 'native'],
        ['role', 'player'],
        ['jungle', 'jungle'],
        ['event', 'team'],
        ['team', 'teamOf']
      ])
      return key ? [[id, key] as const] : []
    })
  ),
  team: new Map(
    trendMetricIds.team.flatMap((id) => {
      const key = keyFrom(id, [['team', 'squad']])
      return key ? [[id, key] as const] : []
    })
  )
}

/** The computation key of a catalog metric in a scope. */
export const trendKey = (id: string, scope: TrendScope) => keys[scope].get(id) ?? null

/** The catalog metric a trend computation key shows; also maps keys chosen before the catalog. */
export const trendMetricId = (key: string) => migrateMetricId(key)
