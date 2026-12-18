import type { MemberAnalysisSettings } from '@shared/shards/member-analysis'
import { createHash } from 'node:crypto'

/** No metadata change for single-account rosters or legacy publications. */
export function accountBindingFingerprint(members: MemberAnalysisSettings['members']) {
  if (!members.some((member) => member.alternateAccounts?.length)) return undefined
  return createHash('sha256')
    .update(
      JSON.stringify(
        members.map(({ serverId, gameName, tagLine, alternateAccounts }) => [
          serverId,
          gameName,
          tagLine,
          (alternateAccounts ?? [])
            .map((account) => JSON.stringify([account.gameName, account.tagLine]))
            .sort()
        ])
      )
    )
    .digest('hex')
}
