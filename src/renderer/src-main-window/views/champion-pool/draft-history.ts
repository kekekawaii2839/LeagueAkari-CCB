import { useInstance } from '@renderer-shared/shards'
import { RiotClientRenderer } from '@renderer-shared/shards/riot-client'
import { SgpRenderer } from '@renderer-shared/shards/sgp'
import { useSgpStore } from '@renderer-shared/shards/sgp/store'
import { toBasicInfo } from '@shared/data-adapter/match-history/match-basic'
import type { LcuOrSgpGameSummary, SgpGameSummary } from '@shared/data-adapter/wrapper'
import type { DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { computed, markRaw, ref, shallowReactive, watch } from 'vue'

import { draftHistory, draftHistoryKey } from './draft-metrics'
import { parseRiotId } from './draft-simulation'

export const HISTORY_WINDOWS = [20, 30, 50, 100] as const
export type HistoryWindow = (typeof HISTORY_WINDOWS)[number]
// Ranked solo/duo and flex. Each queue is read separately with the same SGP query the
// member-analysis collector uses, then merged by start time.
const RANKED_TAGS = ['q_420', 'q_440'] as const
const PAGE_SIZE = 100

export type DraftHistoryCell =
  | { state: 'ready'; games: number; wins: number }
  | { state: 'none' | 'loading' | 'failed' | 'unavailable' | 'missing' }

/** The newest `count` ranked games across queues, newest first, each game once. */
export function recentRankedGames(lists: readonly LcuOrSgpGameSummary[][], count: number) {
  const games = new Map<number, { game: LcuOrSgpGameSummary; created: number }>()
  for (const game of lists.flat()) {
    if (games.has(game.gameId)) continue
    try {
      games.set(game.gameId, { game, created: toBasicInfo(game).gameCreation })
    } catch {
      // A summary without its payload cannot be dated; leave it out of the window.
    }
  }
  return [...games.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, count)
    .map(({ game }) => game)
}

// Ranked history is read through SGP, which needs a signed-in client on a supported server.
function useHistoryAvailable() {
  const sgps = useSgpStore()
  return computed(() => sgps.availability.serversSupported.matchHistory && sgps.isTokenReady)
}

export function useDraftHistory(
  puuids: () => string[],
  enabled: () => boolean,
  windowSize: () => HistoryWindow,
  // Changes when a new champ select starts, so each draft reads the latest games.
  generation: () => unknown
) {
  const sgp = useInstance(SgpRenderer)
  const games = shallowReactive(new Map<string, LcuOrSgpGameSummary[] | 'loading' | 'failed'>())
  const retryCount = ref(0)
  const available = useHistoryAvailable()
  watch(generation, () => games.clear())
  watch(
    [
      enabled,
      available,
      () => [...new Set(puuids().filter(Boolean))].sort().join(','),
      retryCount,
      generation
    ],
    ([active, ready, ids], _, cleanup) => {
      if (!active || !ready || !ids) return
      const controller = new AbortController()
      cleanup(() => {
        controller.abort()
        for (const [key, value] of games) if (value === 'loading') games.delete(key)
      })
      for (const puuid of ids.split(',')) {
        if (games.has(puuid)) continue
        games.set(puuid, 'loading')
        void Promise.all(
          RANKED_TAGS.map((tag) =>
            sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid(puuid, {
              startIndex: 0,
              count: PAGE_SIZE,
              tag,
              tagsQueryType: 'AND',
              signal: controller.signal
            })
          )
        )
          .then((responses) => {
            if (controller.signal.aborted) return
            games.set(
              puuid,
              markRaw(
                recentRankedGames(
                  responses.map(({ data }) =>
                    data.games
                      .filter((game) => game?.json)
                      .map(
                        (game) =>
                          ({
                            source: 'sgp',
                            data: game,
                            gameId: game.json.gameId
                          }) as SgpGameSummary
                      )
                  ),
                  PAGE_SIZE
                )
              )
            )
          })
          .catch(() => {
            if (!controller.signal.aborted) games.set(puuid, 'failed')
          })
      }
    },
    { immediate: true }
  )
  const stats = computed(() => {
    const result = new Map<string, ReturnType<typeof draftHistory>>()
    for (const [puuid, list] of games)
      if (typeof list !== 'string')
        result.set(puuid, draftHistory(list.slice(0, windowSize()), puuid))
    return result
  })
  return {
    cell(puuid: string, role: DraftRole | null, championId: number | null): DraftHistoryCell {
      if (!role || !championId || !puuid) return { state: 'missing' }
      if (!available.value) return { state: 'unavailable' }
      const value = games.get(puuid)
      if (value === undefined || value === 'loading') return { state: 'loading' }
      if (value === 'failed') return { state: 'failed' }
      const count = stats.value.get(puuid)?.get(draftHistoryKey(role, championId))
      return count ? { state: 'ready', ...count } : { state: 'none' }
    },
    hasFailed: () => [...games.values()].includes('failed'),
    retry() {
      for (const [key, value] of games) if (value === 'failed') games.delete(key)
      retryCount.value++
    }
  }
}

type PlayerAccount = { puuid: string } | 'loading' | 'failed' | 'none'

/**
 * Looks up simulated teammates by Riot ID through the Riot client, only while their match
 * history can be read. Each ID is looked up once per page; failures wait for `retry`.
 */
export function usePlayerAccounts(riotIds: () => string[], enabled: () => boolean) {
  const rc = useInstance(RiotClientRenderer)
  const accounts = shallowReactive(new Map<string, PlayerAccount>())
  const retryCount = ref(0)
  const available = useHistoryAvailable()
  watch(
    [enabled, available, () => [...new Set(riotIds())].sort().join('\n'), retryCount],
    ([active, ready, ids]) => {
      if (!active || !ready || !ids) return
      for (const riotId of ids.split('\n')) {
        if (accounts.has(riotId)) continue
        const parsed = parseRiotId(riotId)
        if (!parsed) {
          accounts.set(riotId, 'none')
          continue
        }
        accounts.set(riotId, 'loading')
        rc.api.playerAccount
          .getPlayerAccountAlias(parsed.gameName, parsed.tagLine)
          .then(({ data }) =>
            accounts.set(riotId, data[0]?.puuid ? { puuid: data[0].puuid } : 'none')
          )
          .catch(() => accounts.set(riotId, 'failed'))
      }
    },
    { immediate: true }
  )
  return {
    puuid(riotId: string) {
      const value = accounts.get(riotId)
      return typeof value === 'object' ? value.puuid : undefined
    },
    /** History state while a teammate's account is not known yet. */
    cell(riotId: string): DraftHistoryCell {
      if (!available.value) return { state: 'unavailable' }
      const value = accounts.get(riotId)
      return { state: value === 'failed' ? 'failed' : value === 'none' ? 'missing' : 'loading' }
    },
    hasFailed: () => [...accounts.values()].includes('failed'),
    retry() {
      for (const [key, value] of accounts) if (value === 'failed') accounts.delete(key)
      retryCount.value++
    }
  }
}
