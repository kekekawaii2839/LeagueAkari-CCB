import { type MetricSources, isCatalogMetric, metricBySource } from './catalog'

// Page keys from before the catalog, by the prefix each page wrote:
// 指标趋势 `player: native: jungle: team: squad: teamOf:`, 条件筛选 `member: jungle: event: group:`.
const prefixFamilies: Record<string, (keyof MetricSources)[]> = {
  player: ['role', 'native'],
  member: ['role', 'native'],
  native: ['native', 'role'],
  jungle: ['jungle'],
  team: ['event', 'team'],
  event: ['event'],
  squad: ['team'],
  teamOf: ['team'],
  group: ['result'],
  result: ['result']
}
// Bare keys: 分路组合, 指标对比, 成员分路 and the team rows of 条件筛选.
const bareFamilies: (keyof MetricSources)[] = ['team', 'pair', 'role', 'native', 'jungle', 'event']

/**
 * The catalog id for a metric key a page held before the catalog, so a choice made then is
 * neither lost nor silently reset. Catalog ids pass through; unknown keys give null.
 */
export function migrateMetricId(key: unknown): string | null {
  if (typeof key !== 'string' || !key) return null
  if (isCatalogMetric(key)) return key
  const colon = key.indexOf(':')
  const families = colon < 0 ? bareFamilies : prefixFamilies[key.slice(0, colon)]
  const value = colon < 0 ? key : key.slice(colon + 1)
  for (const family of families ?? []) {
    const metric = metricBySource(family, value)
    if (metric) return metric.id
  }
  return null
}
