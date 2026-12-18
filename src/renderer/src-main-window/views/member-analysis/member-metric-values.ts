import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'

import { type RoleAggregate, aggregateJungle, aggregateRoles } from './analytics'
import { metricById } from './metrics/catalog'
import { isSignalMetric } from './signal-metrics'
import { aggregateTeamMetric, teamMetricByKey, teamMetricKnown } from './team-metric-domain'

type Role = MemberAnalysisPlayerGame['role']
const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/**
 * One member's value of a catalog metric over matches they played in one role, read with the
 * computation each value already has: the member table's for their own numbers, the jungle
 * table's for jungle numbers (打野 only), the team table's for whole-team numbers, one
 * observation per match the member played. A single match gives that match's value.
 * `aggregate` is a member-table row already built over the same matches (with signal means
 * when a signal is asked for).
 */
export function memberMetricValue(
  games: readonly MemberAnalysisGame[],
  player: string,
  role: Role,
  id: string,
  aggregate?: RoleAggregate
): number | null {
  const metric = metricById(id)
  if (!metric) return null
  const { role: roleKey, jungle, team } = metric.sources
  if (metric.level === 'jungle')
    return role === 'JUNGLE' && jungle
      ? finite(aggregateJungle([...games], 'all', player)[0]?.[jungle])
      : null
  if (roleKey && metric.level !== 'event') {
    const row = aggregate ?? aggregateRoles([...games], role, player, isSignalMetric(roleKey))[0]
    return finite((row as Record<string, unknown> | undefined)?.[roleKey])
  }
  const definition = team === undefined ? undefined : teamMetricByKey.get(team)
  if (!definition) return null
  const played = games.filter(
    (game) =>
      game.players.some((row) => row.player === player && row.role === role) &&
      teamMetricKnown(game, definition)
  )
  return finite(aggregateTeamMetric(played, definition).value)
}

/** Whether one match has the member's value of a metric: the 「N 场」 under each value. */
export const memberMetricKnown = (
  game: MemberAnalysisGame,
  player: string,
  role: Role,
  id: string
) => memberMetricValue([game], player, role, id) !== null
