import { i18next } from '@renderer-shared/i18n'

import { uiLocale } from '../ui-text'
import type { MetricGroup } from './catalog'
import copy from './copy.yaml'

// Every metric has exactly three texts: its name, its one-sentence i and its group's name.
for (const language of ['zh-CN', 'en'] as const)
  i18next.addResourceBundle(language, 'member-analysis-metrics', copy[language], true, true)

const text = (key: string, lng = uiLocale()) =>
  String(i18next.t(key, { ns: 'member-analysis-metrics', lng }))
const has = (key: string) => Object.hasOwn(copy.en, key)

/** The metric's one name, the same in every picker, table, chart and detail. */
export const metricName = (id: string) => (has(`name_${id}`) ? text(`name_${id}`) : id)
/** The metric's i: one sentence with its unit. */
export const metricHelp = (id: string) => (has(`help_${id}`) ? text(`help_${id}`) : '')
export const metricGroupName = (group: MetricGroup) => text(`group_${group}`)
/** Names in every language find a metric whatever the app language is. */
export const metricNames = (id: string) =>
  has(`name_${id}`) ? (['zh-CN', 'en'] as const).map((lng) => text(`name_${id}`, lng)) : [id]
export const metricGroupNames = (group: MetricGroup) =>
  (['zh-CN', 'en'] as const).map((lng) => text(`group_${group}`, lng))
