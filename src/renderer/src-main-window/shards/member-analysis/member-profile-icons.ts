import type { MemberAnalysisOverview } from '@shared/shards/member-analysis'

/** Prefer a verified current primary-account icon, then a valid primary match icon.
 * Display labels are never identity keys: collisions or unproved rows fail closed. */
export function resolveMemberProfileIcons(
  overview: MemberAnalysisOverview | null
): Record<string, number | null> {
  const result: Record<string, number | null> = Object.create(null)
  const labels = new Map<string, Set<string>>()
  const latest = new Map<string, { time: number; gameId: number; icon: number }>()
  const currentPrimary = new Map<string, number>()
  if (!overview?.publicationToken) return result
  for (const game of overview.games)
    for (const player of game.players) {
      result[player.player] = null
      // Alternate matches contribute only identity and icon projected from the primary account.
      const projected = player.accountRiotId ? player.primaryProfile : undefined
      if (player.accountRiotId && !projected) continue
      let identities = labels.get(player.player)
      if (!identities) labels.set(player.player, (identities = new Set()))
      if (projected) {
        identities.add(projected.identity)
        currentPrimary.set(projected.identity, projected.iconId)
        continue
      }
      // An unproved older row could be another identity with the same label.
      identities.add(player.profileIdentity ?? 'unproved')
      const icon = player.profileIconId
      if (!player.profileIdentity || !Number.isSafeInteger(icon) || icon! < 0) continue
      const previous = latest.get(player.profileIdentity)
      if (
        !previous ||
        game.timestamp > previous.time ||
        (game.timestamp === previous.time && game.gameId > previous.gameId)
      )
        latest.set(player.profileIdentity, {
          time: game.timestamp,
          gameId: game.gameId,
          icon: icon!
        })
    }
  for (const [label, identities] of labels) {
    if (identities.size !== 1 || identities.has('unproved')) continue
    const [identity] = identities
    result[label] = currentPrimary.get(identity) ?? latest.get(identity)?.icon ?? null
  }
  return result
}
