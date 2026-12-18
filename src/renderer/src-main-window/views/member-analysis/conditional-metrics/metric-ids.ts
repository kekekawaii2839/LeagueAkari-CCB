import { metricById, metricIds, metricSource, migrateMetricId } from '../metrics'
import { type Metric, isMetric } from './domain'

/**
 * Where a catalog metric is read here: 观察指标 (`observe`), a 「本局」 row (`team`) or a
 * 「某成员」 row (`memberRow`). The pages' computations keep their own keys; this maps them.
 */
export type ConditionalScope = 'observe' | 'team' | 'memberRow'

function conditionalKey(id: string): Metric | null {
  const metric = metricById(id)
  if (!metric) return null
  const source = (family: Parameters<typeof metricSource>[1]) => metricSource(id, family)
  const key =
    metric.level === 'both'
      ? id
      : metric.level === 'player'
        ? `member:${source('role') ?? source('native')}`
        : metric.level === 'jungle'
          ? `jungle:${source('jungle')}`
          : metric.level === 'event'
            ? `event:${source('event')}`
            : metric.level === 'team'
              ? source('team')
              : metric.level === 'pair'
                ? 'group:rolePairCounter'
                : `group:${source('result')}`
  return isMetric(key) ? key : null
}
/** In a 「本局」 row the team's objective control is the team's own value. */
const teamRowKey = (id: string): Metric | null => {
  const team = metricById(id)?.teamFact ? metricSource(id, 'team') : null
  return team && isMetric(team) ? team : conditionalKey(id)
}

const lists = {
  observe: metricIds('observe'),
  team: metricIds('team'),
  memberRow: metricIds('memberRow')
} satisfies Record<ConditionalScope, readonly string[]>
const keys = Object.fromEntries(
  Object.entries(lists).map(([scope, ids]) => [
    scope,
    new Map(
      ids.flatMap((id) => {
        const key = scope === 'team' ? teamRowKey(id) : conditionalKey(id)
        return key ? [[id, key] as const] : []
      })
    )
  ])
) as Record<ConditionalScope, Map<string, Metric>>

/** The catalog metrics a scope offers, in the catalog's one order. */
export const conditionalMetricIds = (scope: ConditionalScope) =>
  lists[scope].filter((id) => keys[scope].has(id))
export const conditionalMetricKey = (id: string, scope: ConditionalScope) =>
  keys[scope].get(id) ?? null
/** The catalog metric a key shows; keys chosen before the catalog map the same way. */
export const conditionalMetricId = (key: string) => migrateMetricId(key)
