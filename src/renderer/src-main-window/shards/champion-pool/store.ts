import type { ChampSelectSession } from '@shared/types/league-client/champ-select'
import { defineStore } from 'pinia'
import { shallowRef } from 'vue'

/**
 * The draft the BP page shows: the live own session, else the last one kept after champ select
 * ended. It stays until the next champ select replaces it or another account signs in.
 */
export function keepDraft(
  kept: ChampSelectSession | null,
  live: ChampSelectSession | null,
  account: string | null | undefined
): ChampSelectSession | null {
  if (live && !live.isSpectating) return live
  if (!kept || !account) return kept
  const owner = kept.myTeam.find((m) => m.cellId === kept.localPlayerCellId)?.puuid
  return owner && owner !== account ? null : kept
}

export const useChampionPoolStore = defineStore('shard:champion-pool-renderer', () => {
  const draftSession = shallowRef<ChampSelectSession | null>(null)
  return { draftSession }
})
