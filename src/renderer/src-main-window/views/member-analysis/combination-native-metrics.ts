import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { aggregateNativeMetric } from '@shared/shards/member-analysis/native-metrics'

// Match context of a combination, not a sum of the two members' contributions.
// Damage per death belongs to individual analysis and is intentionally absent.
export const combinationNativeMetricKeys = [
  'gameDuration',
  'bloodiness',
  'firstDragonTime',
  'firstTowerTime',
  'teamDragonsPG',
  'teamBaronsPG',
  'teamDragonSoulsPG',
  'teamElderDragonsPG',
  'teamGoldDiffEnd'
] as const
export type CombinationNativeMetric = (typeof combinationNativeMetricKeys)[number]
export function aggregateCombinationNativeMetrics(games: MemberAnalysisGame[]) {
  return {
    values: Object.fromEntries(
      combinationNativeMetricKeys.map((key) => [key, aggregateNativeMetric(games, key).value])
    ) as Record<CombinationNativeMetric, number | null>
  }
}
