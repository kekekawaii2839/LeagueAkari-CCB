import { i18next } from '@renderer-shared/i18n'
import { useTranslation } from 'i18next-vue'

import { uiLocale, uiText } from '@main-window/views/member-analysis/ui-text'

import type { FeatureIntroPage } from './cards'
import copy from './copy.yaml'

const NAMESPACE = 'feature-intro'

// Feature-owned resources: do not expand upstream's renderer namespace.
for (const language of ['zh-CN', 'en'] as const)
  i18next.addResourceBundle(language, NAMESPACE, copy[language], true, true)

type Translate = (key: string, values?: Record<string, unknown>) => string

/** Reactive to the app language inside components. */
export function useFeatureIntroText(): Translate {
  const { t } = useTranslation(NAMESPACE)
  return (key, values = {}) => String(t(key, values))
}

/** For code outside a component's setup (notifications). */
export const featureIntroText: Translate = (key, values = {}) =>
  String(i18next.t(key, { ...values, ns: NAMESPACE }))

// Page names are the ones already on screen (sidebar, 子页签), never a second copy.
const MEMBER_ANALYSIS_NAME_KEYS = {
  'member-analysis': 'shellTitle',
  'patch-notes': 'patchNotesTitle',
  roles: 'shellMemberRoles',
  champions: 'shellChampionPools',
  jungle: 'shellJungle',
  'lp-trend': 'lpTrendTab',
  pairs: 'combinationRoles',
  synergy: 'shellSynergy',
  'team-metrics': 'shellTeamMetrics',
  teamfight: 'shellTeamfight',
  early: 'shellEarlyOutcomes',
  prediction: 'shellPrediction',
  'opponent-ranks': 'rankTabTitle',
  'champion-tier': 'shellChampionTiers',
  scatter: 'shellMetricComparison',
  'conditional-metrics': 'conditionalTitle',
  'version-trend': 'versionTrendTab',
  matches: 'shellMatches'
} as const satisfies Record<Exclude<FeatureIntroPage['subject'], 'bp'>, string>

export function featureIntroPageName(subject: FeatureIntroPage['subject']) {
  return subject === 'bp'
    ? String(i18next.t('championPool.title', { ns: 'renderer', lng: uiLocale() }))
    : uiText(MEMBER_ANALYSIS_NAME_KEYS[subject])
}
