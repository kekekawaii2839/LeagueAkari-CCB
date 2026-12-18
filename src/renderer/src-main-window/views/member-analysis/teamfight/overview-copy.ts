import { i18next } from '@renderer-shared/i18n'

import { uiLocale } from '../ui-text'
import copy from './overview-copy.json'

for (const language of ['zh-CN', 'en'] as const)
  i18next.addResourceBundle(
    language,
    'member-analysis-teamfight-overview',
    copy[language],
    true,
    true
  )

export const overviewText = (key: keyof typeof copy.en, values: Record<string, unknown> = {}) =>
  String(
    i18next.t(String(key), { ...values, ns: 'member-analysis-teamfight-overview', lng: uiLocale() })
  )
