import { type MetricEntry, metricCatalog, metricGroupOrder } from './catalog'

/**
 * Who one row, point or chart line of a page is, which decides the metrics it offers:
 * - `member`: one member (成员分路比较指标, 指标对比, 指标趋势「个人」); team values cover the
 *   matches the member played.
 * - `memberRow`: 条件筛选「某成员 的」; team values belong to the 「本局 的」 row instead.
 * - `team`: one team-side match (指标趋势「团队」, 条件筛选「本局 的」).
 * - `pair`: one ordered role pair (分路组合).
 * - `observe`: 条件筛选「观察指标」, every metric once, page results included.
 */
export type MetricScope = 'member' | 'memberRow' | 'team' | 'pair' | 'observe'

const memberLevels = new Set(['both', 'player', 'jungle', 'team', 'event'])
const inScope: Record<MetricScope, (metric: MetricEntry) => boolean> = {
  member: (metric) => memberLevels.has(metric.level) && !metric.count && !metric.total,
  memberRow: (metric) => ['both', 'player', 'jungle'].includes(metric.level) && !metric.total,
  team: (metric) =>
    ['both', 'team', 'event'].includes(metric.level) ||
    (metric.level === 'jungle' && !!metric.teamFact),
  pair: (metric) => inScope.team(metric) || metric.level === 'pair',
  observe: (metric) =>
    inScope.member(metric) ||
    metric.count === true ||
    metric.level === 'pair' ||
    metric.level === 'result'
}

const groupIndex = new Map<string, number>(metricGroupOrder.map((group, index) => [group, index]))
const ordered = metricCatalog
  .map((metric, index) => ({ metric, index }))
  .sort(
    (a, b) => groupIndex.get(a.metric.group)! - groupIndex.get(b.metric.group)! || a.index - b.index
  )
  .map(({ metric }) => metric)

const lists = Object.fromEntries(
  (Object.keys(inScope) as MetricScope[]).map((scope) => [
    scope,
    Object.freeze(ordered.filter(inScope[scope]).map((metric) => metric.id))
  ])
) as Record<MetricScope, readonly string[]>

/** The ids a scope offers, in the one group order. */
export const metricIds = (scope: MetricScope) => lists[scope]

/**
 * Lane-dependent metrics are grey, not hidden, when the lane rules them out: jungle metrics
 * need 打野 chosen, gank deaths need a lane other than 打野. `role` is the page's chosen lane,
 * `'all'` or null when none. Team facts recorded by the jungler stay open where one row is a team.
 */
export function metricLaneDisabled(metric: MetricEntry, role: string | null, scope: MetricScope) {
  if (metric.lane === 'jungle')
    return !(metric.teamFact && (scope === 'team' || scope === 'pair')) && role !== 'JUNGLE'
  if (metric.lane === 'laner') return role === 'JUNGLE'
  return false
}
