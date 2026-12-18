import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { signalFields } from '@shared/shards/member-analysis/signal-fields'

export const signalMetricKeys = ['pingsPG', ...signalFields] as const
export type SignalMetric = (typeof signalMetricKeys)[number]

export function isSignalMetric(key: string): key is SignalMetric {
  return (signalMetricKeys as readonly string[]).includes(key)
}

export function signalValue(row: MemberAnalysisPlayerGame, key: SignalMetric) {
  return (key === 'pingsPG' ? row.pings : row.signalCounts?.[key]) ?? null
}

export function matchSignalMetrics(row: MemberAnalysisPlayerGame) {
  return Object.fromEntries(signalMetricKeys.map((key) => [key, signalValue(row, key)])) as Record<
    SignalMetric,
    number | null
  >
}

export function summarizeSignals(rows: readonly MemberAnalysisPlayerGame[]) {
  return Object.fromEntries(
    signalMetricKeys.map((key) => {
      let count = 0
      let total = 0
      for (const row of rows) {
        const value = signalValue(row, key)
        if (value === null) continue
        total += value
        count++
      }
      return [key, { total: count ? total : null, mean: count ? total / count : null, count }]
    })
  ) as Record<SignalMetric, { total: number | null; mean: number | null; count: number }>
}

export function signalMeans(summary: ReturnType<typeof summarizeSignals>) {
  return Object.fromEntries(signalMetricKeys.map((key) => [key, summary[key].mean])) as Record<
    SignalMetric,
    number | null
  >
}

export const memberRoleSignalKey = (name: string, role: string) => JSON.stringify([name, role])

export function groupSignalPlayers(
  games: readonly MemberAnalysisGame[],
  keyFor: (row: MemberAnalysisPlayerGame) => string | null
) {
  const groups = new Map<string, MemberAnalysisPlayerGame[]>()
  for (const game of games)
    for (const row of game.players) {
      const key = keyFor(row)
      if (key === null) continue
      const group = groups.get(key)
      if (group) group.push(row)
      else groups.set(key, [row])
    }
  return groups
}
