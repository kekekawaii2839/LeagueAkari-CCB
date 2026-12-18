import type { JungleAggregate } from '../analytics'
import { formatMetricValue, metricBySource, metricHelp, metricName, metricSigned } from '../metrics'
import { type RoleTableSort, sortAnalysisTableRows } from '../role-table-sort'
import { uiText } from '../ui-text'
import { finiteOrNull } from '../visualization'
import {
  type JungleEvidence,
  type JungleGroup,
  campIds,
  campMetrics,
  metricPopulation,
  zoneMetrics
} from './analysis'

/** Below this many games the win-rate point is drawn hollow, as in the role table. */
export const jungleLowSample = 5

export type JungleCompositionId = 'ownership' | 'camps' | 'zones' | 'lanes'
export type JungleColumn =
  | { kind: 'winRate'; key: 'winRate' }
  | { kind: 'metric'; key: string }
  | { kind: 'composition'; key: JungleCompositionId }

const winRate: JungleColumn = { kind: 'winRate', key: 'winRate' }
const metric = (key: string): JungleColumn => ({ kind: 'metric', key })
const composition = (key: JungleCompositionId): JungleColumn => ({ kind: 'composition', key })

// Rings are reserved for mutually exclusive categories that together form the
// whole eligible sample. Level 3/4 ganks can co-occur, and objective or
// matchup columns mix units or signs, so they stay scalar columns.
export const jungleColumns: Record<JungleGroup, readonly JungleColumn[]> = {
  opening: [winRate, composition('ownership'), composition('camps')],
  gank: [
    winRate,
    metric('level3GankRate'),
    metric('level4GankRate'),
    composition('zones'),
    composition('lanes')
  ],
  objectives: [
    winRate,
    ...[
      'firstDragonRate',
      'firstDragonTime',
      'teamDragonsPG',
      'soloDragonsPG',
      'voidgrubsPG',
      'heraldsPG',
      'teamBaronsPG',
      'dragon15',
      'grub15',
      'objectiveFight15'
    ].map(metric)
  ],
  development: [
    winRate,
    ...['gd10', 'gd15', 'xpd15', 'cspm', 'gpm', 'objectiveDamagePM'].map(metric)
  ]
}

/** A member's details list every jungle metric once, in the table groups' order. */
export const jungleDetailMetrics = [
  'ownStartRate',
  'invadeStartRate',
  ...campMetrics,
  'level3GankRate',
  'level4GankRate',
  'topGanksPG',
  'midGanksPG',
  'botGanksPG',
  ...zoneMetrics,
  ...(['objectives', 'development'] as const).flatMap((group) =>
    jungleColumns[group].flatMap((column) => (column.kind === 'metric' ? [column.key] : []))
  )
] as const

export const compositionSegments = {
  ownership: ['own', 'invade'],
  camps: campIds,
  zones: ['top', 'mid', 'bot'],
  lanes: ['top', 'mid', 'bot']
} as const satisfies Record<JungleCompositionId, readonly string[]>

export type JungleSegment = {
  key: string
  /** Share of this ring's eligible denominator; null when unavailable. */
  share: number | null
  /** Games in this category, for rings that count games. */
  count: number | null
  /** Events per game, for lane ganks. */
  amount: number | null
}
export type JungleComposition = {
  segments: JungleSegment[]
  /**
   * Ring center: the eligible games behind the shares, or for lane ganks the
   * three-lane total per game. Null when the layer has no games at all.
   */
  center: number | null
  /** Games outside the ring's denominator; they stay visible beside it. */
  excluded: number
  /** Eligible games against the layer's game count, for coverage notes. */
  valid: number
  games: number
}

const sumCounts = (evidence: JungleEvidence, owner: number) =>
  evidence.counts.reduce((sum, counts) => sum + counts[owner], 0)

/**
 * Ring data for one member layer. Shares come from the existing aggregate
 * (authoritative formulas); evidence only supplies counts and denominators.
 */
export function jungleComposition(
  id: JungleCompositionId,
  row: JungleAggregate | undefined,
  evidence: JungleEvidence
): JungleComposition {
  const games = evidence.games
  const share = (key: string) => finiteOrNull(row?.[key])
  if (id === 'ownership')
    return {
      segments: [
        { key: 'own', share: share('ownStartRate'), count: sumCounts(evidence, 0), amount: null },
        {
          key: 'invade',
          share: share('invadeStartRate'),
          count: sumCounts(evidence, 1),
          amount: null
        }
      ],
      center: games ? evidence.ownership : null,
      excluded: evidence.unknownOwnership,
      valid: evidence.ownership,
      games: evidence.camps
    }
  if (id === 'camps')
    return {
      segments: campIds.map((key, index) => ({
        key,
        share: share(campMetrics[index]),
        count: evidence.counts[index].reduce((sum, count) => sum + count, 0),
        amount: null
      })),
      center: games ? evidence.camps : null,
      excluded: evidence.missingCamps,
      valid: evidence.camps,
      games
    }
  if (id === 'zones')
    return {
      segments: compositionSegments.zones.map((key, index) => ({
        key,
        share: share(zoneMetrics[index]),
        count: null,
        amount: null
      })),
      center: games ? evidence.zoneGames : null,
      excluded: games - evidence.zoneGames,
      valid: evidence.zoneGames,
      games
    }
  const keys = ['topGanksPG', 'midGanksPG', 'botGanksPG'] as const
  const amounts = keys.map((key) => finiteOrNull(row?.[key]))
  const total = amounts.every((value) => value !== null)
    ? amounts.reduce<number>((sum, value) => sum + value!, 0)
    : null
  const valid = games ? Math.min(...keys.map((key) => metricPopulation(evidence, key))) : 0
  return {
    segments: compositionSegments.lanes.map((key, index) => ({
      key,
      // A true zero total has no direction; it is not a missing observation.
      share: total && amounts[index] !== null ? amounts[index]! / total : null,
      count: null,
      amount: amounts[index]
    })),
    center: total,
    excluded: games - valid,
    valid,
    games
  }
}

export const compositionSortKey = (id: JungleCompositionId, segment: string) => `${id}:${segment}`
export const laneTotalSortKey = 'lanes:total'

const scalarKeys = [
  ...new Set(
    Object.values(jungleColumns).flatMap((columns) =>
      columns.filter((column) => column.kind === 'metric').map((column) => column.key)
    )
  )
]

function sortRecord(row: JungleAggregate, evidence: JungleEvidence) {
  const record: Record<string, string | number | null> = {
    player: row.player,
    games: row.games,
    winRate: finiteOrNull(row.winRate)
  }
  for (const key of scalarKeys) record[key] = finiteOrNull(row[key])
  for (const id of Object.keys(compositionSegments) as JungleCompositionId[]) {
    const ring = jungleComposition(id, row, evidence)
    for (const segment of ring.segments)
      record[compositionSortKey(id, segment.key)] = id === 'lanes' ? segment.amount : segment.share
    if (id === 'lanes') record[laneTotalSortKey] = ring.center
  }
  return record
}

/** Configured order is the input order; ties and missing values follow sortAnalysisTableRows. */
export function sortJungleRows<T extends { row: JungleAggregate; evidence: JungleEvidence }>(
  items: readonly T[],
  sort: RoleTableSort
): T[] {
  if (!sort) return [...items]
  const records = items.map((item) => ({ ...sortRecord(item.row, item.evidence), item }))
  return sortAnalysisTableRows(records, sort).map((record) => record.item)
}

// Columns hold `aggregateJungle` keys; the name, i and format are the catalog metric's.
const jungleMetricId = (key: string) => metricBySource('jungle', key)?.id ?? key
export const jungleMetricName = (key: string) => metricName(jungleMetricId(key))
/**
 * The win-rate cell draws the interval: its i says how it is computed, then how to read the dot
 * and line, as in 成员分路 (user decision 2026-12-18).
 */
export const jungleMetricHelp = (key: string) =>
  key === 'winRate'
    ? uiText('rateColumnHelp', {
        definition: metricHelp(jungleMetricId(key)),
        legend: uiText('rateLegend')
      })
    : metricHelp(jungleMetricId(key))
export const isSignedJungleMetric = (key: string) => metricSigned(jungleMetricId(key))
export const formatJungleMetric = (key: string, value: unknown) =>
  formatMetricValue(jungleMetricId(key), value)
