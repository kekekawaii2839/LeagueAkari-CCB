import type { MemberAnalysisOverview, MemberAnalysisSettings } from '@shared/shards/member-analysis'

type PoolAccount = { riotId: string; iconId: number | null }
type MatchIcon = { timestamp: number; gameId: number; iconId: number }
type Alternate = { identities: Set<string | null>; latest?: MatchIcon }

export function resolveChampionPoolAlternates(
  overview: MemberAnalysisOverview | null,
  members: MemberAnalysisSettings['members']
): Map<string, PoolAccount[]> {
  const configured = new Map<string, string[] | null>()
  const label = ({ gameName, tagLine }: { gameName: string; tagLine: string }) =>
    `${gameName}#${tagLine}`
  // While results are stale, show the published account grouping, not new settings.
  if (!overview?.accountBindingsOutdated)
    for (const member of members) {
      const id = label(member)
      configured.set(id, configured.has(id) ? null : (member.alternateAccounts?.map(label) ?? []))
    }

  const current = new Map<string, Map<string, number>>()
  if (overview?.publicationToken && !overview.accountBindingsOutdated)
    for (const { member, account, iconId } of overview.alternateProfileIcons ?? []) {
      if (!configured.get(member)?.includes(account)) continue
      let accounts = current.get(member)
      if (!accounts) current.set(member, (accounts = new Map()))
      accounts.set(account, iconId)
    }

  const observed = new Map<string, Map<string, Alternate>>()
  for (const { players, timestamp, gameId } of overview?.games ?? [])
    for (const { player, accountRiotId, profileIdentity, profileIconId } of players) {
      if (!accountRiotId || accountRiotId === player) continue
      let accounts = observed.get(player)
      if (!accounts) observed.set(player, (accounts = new Map()))
      let account = accounts.get(accountRiotId)
      if (!account) accounts.set(accountRiotId, (account = { identities: new Set() }))
      if (!overview?.publicationToken) continue
      account.identities.add(profileIdentity ?? null)
      if (
        !profileIdentity ||
        profileIconId == null ||
        !Number.isSafeInteger(profileIconId) ||
        profileIconId < 0
      )
        continue
      const previous = account.latest
      if (
        !previous ||
        timestamp > previous.timestamp ||
        (timestamp === previous.timestamp && gameId > previous.gameId)
      )
        account.latest = { timestamp, gameId, iconId: profileIconId }
    }

  const result = new Map<string, PoolAccount[]>()
  for (const player of new Set([...configured.keys(), ...observed.keys()])) {
    const matches = observed.get(player)
    const ids = new Set([...(configured.get(player) ?? []), ...(matches?.keys() ?? [])])
    ids.delete(player)
    if (!ids.size) continue
    result.set(
      player,
      [...ids].map((riotId) => {
        const account = matches?.get(riotId)
        // A label alone cannot prove the avatar belongs to this account.
        const matchIcon =
          account?.identities.size === 1 && !account.identities.has(null)
            ? (account.latest?.iconId ?? null)
            : null
        return { riotId, iconId: current.get(player)?.get(riotId) ?? matchIcon }
      })
    )
  }
  return result
}
