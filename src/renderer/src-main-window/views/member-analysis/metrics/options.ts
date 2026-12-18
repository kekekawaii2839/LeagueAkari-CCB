import { isChampionNameMatchKeywords } from '@shared/utils/string-match'
import type { SelectGroupOption, SelectOption } from 'naive-ui'

import { type MetricGroup, metricById, metricGroupOrder } from './catalog'
import { metricGroupName, metricGroupNames, metricName, metricNames } from './copy'

/**
 * The options of every metric picker: 胜率 alone on top, then the groups in the catalog's one
 * order; a group with nothing to offer does not appear. Locale-dependent: build inside a computed.
 */
export function metricSelectGroups(
  ids: readonly string[],
  disabled: readonly string[] = []
): (SelectOption | SelectGroupOption)[] {
  const off = new Set(disabled)
  const groups = new Map<MetricGroup, SelectOption[]>()
  for (const id of new Set(ids)) {
    const metric = metricById(id)
    if (!metric) continue
    const option = { value: id, label: metricName(id), disabled: off.has(id) }
    groups.set(metric.group, [...(groups.get(metric.group) ?? []), option])
  }
  return metricGroupOrder.flatMap((group): (SelectOption | SelectGroupOption)[] => {
    const children = groups.get(group)
    if (!children) return []
    if (group === 'top') return children
    return [{ type: 'group', key: `group:${group}`, label: metricGroupName(group), children }]
  })
}

/** Spaces and punctuation in a search do not count: "gd 15" finds 「对位经济差@15」. */
const searchText = (pattern: string) => pattern.replace(/[^\p{L}\p{N}]/gu, '') || pattern

/**
 * Chinese, pinyin (full or initials) and English names find a metric, as do common
 * abbreviations such as KDA or GD; a group's name lists the whole group.
 */
export function metricMatches(pattern: string, id: string) {
  const metric = metricById(id)
  if (!metric) return false
  return isChampionNameMatchKeywords(searchText(pattern), [
    ...metricNames(id).map(searchText),
    ...(metric.search ?? []),
    ...metricGroupNames(metric.group)
  ])
}
