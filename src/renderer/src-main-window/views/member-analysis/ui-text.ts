import { i18next } from '@renderer-shared/i18n'
import { shallowRef } from 'vue'

import copy from './ui-copy.yaml'

// Feature-owned resources: do not expand upstream's renderer namespace.
for (const language of ['zh-CN', 'en'] as const)
  i18next.addResourceBundle(language, 'member-analysis-ui', copy[language], true, true)

// Track the app language in Vue effects, including computed chart options and
// helpers called outside a component's setup. This is one listener per renderer.
const locale = shallowRef(i18next.language ?? 'zh-CN')
const onLanguageChanged = (language: string) => {
  locale.value = language
}
i18next.on('languageChanged', onLanguageChanged)
import.meta.hot?.dispose(() => i18next.off('languageChanged', onLanguageChanged))

export const uiLocale = () => locale.value

export const uiText = (key: keyof typeof copy.en, values: Record<string, unknown> = {}) =>
  String(i18next.t(String(key), { ...values, ns: 'member-analysis-ui', lng: uiLocale() }))

const sameTeamScopeKeys = {
  3: 'filterSameTeamThree',
  4: 'filterSameTeamFour',
  5: 'filterSameTeamFive'
} as const

export const sameTeamScopeLabel = (minimum: 3 | 4 | 5) => uiText(sameTeamScopeKeys[minimum])
