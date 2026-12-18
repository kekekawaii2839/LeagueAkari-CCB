import {
  type PlayerRankSnapshot,
  RANK_TIER_NAMES,
  type RankFailure,
  type RankQueue,
  type RankValue
} from '@shared/shards/member-analysis/opponent-ranks'

import { uiLocale, uiText } from '../ui-text'

const reasons = {
  disconnected: 'matchRankFailureDisconnected',
  'auth-unavailable': 'matchRankFailureDisconnected',
  'cross-region': 'matchRankFailureCrossRegion',
  unsupported: 'matchRankFailureUnsupported',
  forbidden: 'matchRankFailureQuery',
  'rate-limited': 'matchRankFailureQuery',
  'not-found': 'matchRankFailureNotFound',
  'network-error': 'matchRankFailureQuery',
  'network-paused': 'rankNotQueried',
  'invalid-response': 'matchRankFailureQuery',
  'identity-missing': 'matchRankFailureIdentity',
  'budget-exhausted': 'rankNotQueried'
} as const satisfies Record<RankFailure, Parameters<typeof uiText>[0]>
export const rankFailureText = (snapshot: PlayerRankSnapshot) =>
  snapshot.reason ? uiText(reasons[snapshot.reason]) : ''

export const localizedRankTier = (tier: RankValue['tier']) =>
  uiLocale().startsWith('zh') ? RANK_TIER_NAMES[tier] : tier[0] + tier.slice(1).toLowerCase()

export const localizedRankLabel = (rank: RankValue) =>
  `${localizedRankTier(rank.tier)}${rank.division ? ` ${rank.division}` : ''}`

const roles = {
  TOP: 'tierTop',
  JUNGLE: 'tierJungle',
  MIDDLE: 'tierMiddle',
  BOTTOM: 'tierBottom',
  UTILITY: 'tierSupport'
} as const
export const knownMatchRole = (value: string | null | undefined): value is keyof typeof roles =>
  typeof value === 'string' && Object.hasOwn(roles, value)
export const localizedMatchRole = (value: string | null | undefined) =>
  uiText(knownMatchRole(value) ? roles[value] : 'matchRoleUnknown')

export function queueRankText(snapshot: PlayerRankSnapshot, queue: RankQueue) {
  const value = snapshot[queue]
  const text =
    value.status === 'ranked'
      ? uiText(value.rank.leaguePoints === null ? 'matchRankWithoutLp' : 'matchRankWithLp', {
          rank: localizedRankLabel(value.rank),
          lp: value.rank.leaguePoints
        })
      : value.status === 'unranked'
        ? uiText('matchRankUnranked')
        : value.status === 'provisional'
          ? uiText('matchRankProvisional')
          : uiText('matchRankMissing')
  return snapshot.status === 'stale' ? uiText('matchRankStaleValue', { rank: text }) : text
}
