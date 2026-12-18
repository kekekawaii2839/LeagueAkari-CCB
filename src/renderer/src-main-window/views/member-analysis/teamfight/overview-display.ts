import Atakhan from '@renderer-shared/components/match-card/icons/Atakhan.vue'
import Baron from '@renderer-shared/components/match-card/icons/Baron.vue'
import Dragon from '@renderer-shared/components/match-card/icons/Dragon.vue'
import RiftHerald from '@renderer-shared/components/match-card/icons/RiftHerald.vue'
import Tower from '@renderer-shared/components/match-card/icons/Tower.vue'
import VoidGrub from '@renderer-shared/components/match-card/icons/VoidGrub.vue'
import { TEAMFIGHT_OVERVIEW_RESOURCE_KINDS } from '@shared/shards/member-analysis/teamfight'

import { uiLocale } from '../ui-text'
import { overviewText as t } from './overview-copy'
import type {
  TeamfightOverviewFilters,
  TeamfightOverviewResourceCountKind
} from './overview-domain'

type TextKey = Parameters<typeof t>[0]

export const roleCopy = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MIDDLE: 'mid',
  BOTTOM: 'bottom',
  UTILITY: 'utility'
} satisfies Record<Exclude<TeamfightOverviewFilters['role'], 'all'>, TextKey>
export const timeCopy: Record<string, TextKey> = {
  early: 'early',
  middle: 'middle',
  late: 'late'
}
export const zoneCopy: Record<string, TextKey> = {
  'top-side': 'topSide',
  mid: 'midZone',
  'bottom-side': 'bottomSide',
  unknown: 'unknownZone'
}
export const resourceCopy = {
  any: 'resourceAny',
  dragon: 'resourceDragon',
  baron: 'resourceBaron',
  tower: 'resourceTower',
  herald: 'resourceHerald',
  voidGrub: 'resourceVoidGrub',
  atakhan: 'resourceAtakhan',
  other: 'resourceOther',
  unclassified: 'resourceUnclassified'
} satisfies Record<'any' | TeamfightOverviewResourceCountKind, TextKey>
export const resourceIcons = {
  dragon: Dragon,
  baron: Baron,
  tower: Tower,
  herald: RiftHerald,
  voidGrub: VoidGrub,
  atakhan: Atakhan,
  other: null,
  unclassified: null
} satisfies Record<TeamfightOverviewResourceCountKind, unknown>
/** Text stand-ins for kinds without a map icon. */
export const resourceSymbol = (kind: TeamfightOverviewResourceCountKind) =>
  kind === 'other' ? '…' : '?'
export const resourceKinds: readonly TeamfightOverviewResourceCountKind[] = [
  ...TEAMFIGHT_OVERVIEW_RESOURCE_KINDS,
  'unclassified'
]

const formats = new Map<string, ReturnType<typeof createFormats>>()
function createFormats(locale: string) {
  return {
    integer: new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    signed: new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      signDisplay: 'exceptZero'
    }),
    date: new Intl.DateTimeFormat(locale, { month: '2-digit', day: '2-digit', timeZone: 'UTC' })
  }
}
function format() {
  const locale = uiLocale()
  let value = formats.get(locale)
  if (!value) formats.set(locale, (value = createFormats(locale)))
  return value
}
export const integer = (value: number) => format().integer.format(value)
/** Axis ticks of the kill difference. Values that round to zero read as an unsigned zero, never
 *  as "+0.0" or "-0.0". Negatives use the minus sign U+2212 (design-spec §4.7). */
export const signed = (value: number | null) =>
  value === null
    ? t('missing')
    : format()
        .signed.format(Math.abs(value) < 0.05 ? 0 : value)
        .replace('-', '−')
/** No tone where the value, written with 2 decimals, reads as 0. */
export const tone = (value: number | null) =>
  value === null || Math.abs(value) < 0.005 ? undefined : value > 0 ? 'ma-positive' : 'ma-negative'
/** A calendar date from the match record, shown without a time zone shift. */
export function shortDate(date: string | null) {
  if (!date) return t('missing')
  const value = new Date(`${date}T00:00:00Z`)
  return Number.isNaN(value.getTime()) ? date : format().date.format(value)
}
export function clock(milliseconds: number, tenths = false) {
  const seconds = Math.floor(milliseconds / 1000)
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return tenths ? `${text}.${Math.floor((milliseconds % 1000) / 100)}` : text
}
