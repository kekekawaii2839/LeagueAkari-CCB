import { useInstance } from '@renderer-shared/shards'
import { ChampionDataRenderer } from '@renderer-shared/shards/champion-data'
import type {
  ChampionDataOverview,
  ChampionDataPosition,
  ChampionDataQuery
} from '@shared/data-adapter/champion-data'
import { toBasicInfo } from '@shared/data-adapter/match-history/match-basic'
import { toParticipants } from '@shared/data-adapter/match-history/participants'
import type { LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'
import type { DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { computed, ref, shallowReactive, watch } from 'vue'

import { type DraftDurationStatus, readDraftDuration } from './draft-duration'
import { draftRole } from './draft-session'

const positions: Record<DraftRole, ChampionDataPosition> = {
  TOP: 'top',
  JUNGLE: 'jungle',
  MID: 'middle',
  ADC: 'bottom',
  SUP: 'utility'
}
const query = (role: DraftRole): ChampionDataQuery => ({
  source: 'opgg',
  mode: 'ranked',
  // KR Emerald+ solo/duo. The patch is never fixed here: without a user choice the overview
  // resolves OP.GG's newest version for this population, and every detail request reuses the
  // patch the overview actually returned.
  region: 'kr',
  tier: 'emerald_plus',
  position: positions[role]
})

export interface DraftMetricTarget {
  championId: number
  role: DraftRole
  opponent: number | null
}

// Even band, in rate units: inside it (49.0%–51.0%) a rate keeps the neutral text colour. Every
// rate on the page uses the same band (design-spec §3.2), lane kill rate included.
export const WIN_RATE_EVEN_BAND = 0.01
export const LANE_KILL_EVEN_BAND = WIN_RATE_EVEN_BAND
export type RateTone = 'favorable' | 'unfavorable' | null

/**
 * Favorable above 50% + band, unfavorable below 50% − band. Sample size does not mute the
 * colour: the game count sits next to every rate, so the reader weighs it.
 */
export function rateTone(rate: number | null | undefined, band: number): RateTone {
  if (rate == null || !Number.isFinite(rate)) return null
  // Round to the displayed 0.1% so a value shown as 51.0% is never coloured as above 51%.
  const shown = Math.round(rate * 1000) / 1000
  if (shown > 0.5 + band + 1e-9) return 'favorable'
  if (shown < 0.5 - band - 1e-9) return 'unfavorable'
  return null
}

export type { DraftDurationStatus }

export function useDraftMetrics(
  targets: () => DraftMetricTarget[],
  enabled: () => boolean,
  showDuration: () => boolean,
  // null follows OP.GG's newest patch; a string pins one of the patches OP.GG still serves.
  patchChoice: () => string | null
) {
  const api = useInstance(ChampionDataRenderer)
  let overviewPatch: string | null = null
  const overview = shallowReactive(
    new Map<DraftRole, ChampionDataOverview | 'loading' | 'missing'>()
  )
  const kills = shallowReactive(new Map<string, number | 'loading' | 'missing' | 'failed'>())
  const durations = shallowReactive(new Map<string, DraftDurationStatus>())
  const retryCount = ref(0)
  // OP.GG serves only its newest patches (currently two). null: not loaded or unavailable.
  const patchList = ref<string[] | null>(null)
  watch(
    [enabled, () => patchList.value === null, retryCount],
    ([active, needed], _, cleanup) => {
      if (!active || !needed) return
      const controller = new AbortController()
      cleanup(() => controller.abort())
      void api
        .loadPatches(query('MID'), { signal: controller.signal })
        .then((response) => {
          if (controller.signal.aborted) return
          if (response.status === 'success' && response.effectiveSource === 'opgg')
            patchList.value = response.data.filter((item) => typeof item === 'string' && item)
        })
        .catch(() => undefined)
    },
    { immediate: true }
  )
  const rows = computed(targets)
  const roles = computed(() => [...new Set(rows.value.map((r) => r.role))].sort().join(','))
  watch(
    [enabled, roles, retryCount, patchChoice],
    ([active], _, cleanup) => {
      const controller = new AbortController()
      cleanup(() => {
        controller.abort()
        for (const [role, value] of overview) if (value === 'loading') overview.delete(role)
      })
      if (!active) return
      const choice = patchChoice()
      if (choice !== overviewPatch) {
        overview.clear()
        overviewPatch = choice
      }
      for (const role of new Set(rows.value.map((r) => r.role))) {
        if (overview.has(role)) continue
        overview.set(role, 'loading')
        void api
          .loadOverview(choice ? { ...query(role), patch: choice } : query(role), {
            signal: controller.signal
          })
          .then((response) => {
            if (controller.signal.aborted) return
            overview.set(
              role,
              response.status === 'success' &&
                response.effectiveSource === 'opgg' &&
                (!choice || response.data.metadata.patch === choice)
                ? response.data
                : 'missing'
            )
          })
          .catch(() => {
            if (!controller.signal.aborted) overview.set(role, 'missing')
          })
      }
    },
    { immediate: true }
  )

  function snapshot(role: DraftRole) {
    const value = overview.get(role)
    return value && typeof value !== 'string' ? value : null
  }
  function durationRequest(row: DraftMetricTarget) {
    const data = snapshot(row.role)
    const patch = data?.metadata.patch
    if (
      !data ||
      !patch ||
      !data.sections.champions.some(
        (item) => item.championId === row.championId && item.position === positions[row.role]
      )
    )
      return null
    return { ...row, patch, key: [row.role, patch, row.championId].join(':') }
  }
  const durationRequests = computed(() => [
    ...new Map(
      rows.value.flatMap((row) => {
        const item = durationRequest(row)
        return item ? [[item.key, item] as const] : []
      })
    ).values()
  ])
  watch(
    [
      () => enabled() && showDuration(),
      () =>
        durationRequests.value
          .map((r) => r.key)
          .sort()
          .join(','),
      retryCount
    ],
    ([active], _, cleanup) => {
      if (!active) return
      const controller = new AbortController()
      cleanup(() => {
        controller.abort()
        for (const [key, item] of durations) if (item.state === 'loading') durations.delete(key)
      })
      const pending = durationRequests.value.filter((row) => !durations.has(row.key))
      for (const row of pending) durations.set(row.key, { state: 'loading' })
      const worker = async () => {
        while (!controller.signal.aborted && pending.length) {
          const row = pending.shift()!
          try {
            // Reuse allowlisted details IPC. Never send the manually selected opponent here.
            const response = await api.loadDetails(
              { ...query(row.role), patch: row.patch },
              row.championId,
              { signal: controller.signal }
            )
            if (controller.signal.aborted) return
            if (response.status !== 'success' || response.effectiveSource !== 'opgg') {
              durations.set(row.key, { state: 'failed' })
              continue
            }
            const result = response.data
            durations.set(
              row.key,
              result.metadata.source === 'opgg' &&
                result.metadata.mode === 'ranked' &&
                result.metadata.patch === row.patch &&
                result.championId === row.championId &&
                result.summary.position === positions[row.role]
                ? readDraftDuration(result.sections.durations ?? [])
                : { state: 'missing' }
            )
          } catch {
            if (!controller.signal.aborted) durations.set(row.key, { state: 'failed' })
          }
        }
      }
      for (let i = 0; i < Math.min(2, pending.length); i++) void worker()
    },
    { immediate: true }
  )
  function request(row: DraftMetricTarget) {
    const patch = snapshot(row.role)?.metadata.patch
    if (!patch || !row.opponent || row.championId === row.opponent) return null
    return {
      ...row,
      patch,
      opponent: row.opponent,
      key: [row.role, patch, row.championId, row.opponent].join(':')
    }
  }
  const requests = computed(() => [
    ...new Map(
      rows.value.flatMap((row) => {
        const result = request(row)
        return result ? [[result.key, result] as const] : []
      })
    ).values()
  ])
  watch(
    [
      enabled,
      () =>
        requests.value
          .map((r) => r.key)
          .sort()
          .join(','),
      retryCount
    ],
    ([active], _, cleanup) => {
      const controller = new AbortController()
      cleanup(() => {
        controller.abort()
        kills.clear()
      })
      if (!active) return
      const pending = [...requests.value]
      for (const row of pending) kills.set(row.key, 'loading')
      const worker = async () => {
        while (!controller.signal.aborted && pending.length) {
          const row = pending.shift()!
          try {
            const response = await api.loadLaneKillRate(
              { ...query(row.role), patch: row.patch },
              row.championId,
              row.opponent,
              { signal: controller.signal }
            )
            if (!controller.signal.aborted) {
              kills.set(
                row.key,
                response.status === 'success' && response.effectiveSource === 'opgg'
                  ? (response.data ?? 'missing')
                  : 'failed'
              )
            }
          } catch {
            if (!controller.signal.aborted) kills.set(row.key, 'failed')
          }
        }
      }
      for (let i = 0; i < Math.min(3, pending.length); i++) void worker()
    },
    { immediate: true }
  )

  return {
    patches: () => patchList.value,
    retry() {
      if (patchList.value?.length === 0) patchList.value = null
      for (const [role, value] of overview) if (value === 'missing') overview.delete(role)
      for (const [key, item] of durations) if (item.state === 'failed') durations.delete(key)
      retryCount.value++
    },
    hasFailed: () =>
      [...overview.values()].includes('missing') ||
      [...kills.values()].includes('failed') ||
      (showDuration() &&
        durationRequests.value.some(({ key }) => durations.get(key)?.state === 'failed')),
    win(role: DraftRole, id: number) {
      return (
        snapshot(role)?.sections.champions.find((row) => row.championId === id)?.performance ?? null
      )
    },
    patch: (role: DraftRole) => snapshot(role)?.metadata.patch ?? null,
    loading: (role: DraftRole) => overview.get(role) === 'loading',
    failed: (role: DraftRole) => overview.get(role) === 'missing',
    duration(row: DraftMetricTarget): DraftDurationStatus {
      if (overview.get(row.role) === 'loading') return { state: 'loading' }
      if (overview.get(row.role) === 'missing') return { state: 'failed' }
      const item = durationRequest(row)
      return item ? (durations.get(item.key) ?? { state: 'loading' }) : { state: 'missing' }
    },
    laneKill(row: DraftMetricTarget) {
      const item = request(row)
      return item ? kills.get(item.key) : undefined
    }
  }
}

export function draftHistory(games: LcuOrSgpGameSummary[], puuid: string) {
  const results = new Map<string, { games: number; wins: number }>()
  const seen = new Set<number>()
  for (const game of games) {
    try {
      const basic = toBasicInfo(game)
      if (![420, 440].includes(basic.queueId) || basic.mapId !== 11 || seen.has(basic.gameId))
        continue
      const participant = toParticipants(game, basic).find((p) => p.puuid === puuid)
      const role = draftRole(participant?.position)
      if (
        !participant ||
        !role ||
        ['abort', 'remake'].includes(participant.winResult) ||
        typeof participant.win !== 'boolean'
      )
        continue
      seen.add(basic.gameId)
      const key = draftHistoryKey(role, participant.championId)
      const count = results.get(key) ?? { games: 0, wins: 0 }
      count.games++
      if (participant.win) count.wins++
      results.set(key, count)
    } catch {
      // A partial history response may omit the participant payload.
    }
  }
  return results
}

export const draftHistoryKey = (role: DraftRole, id: number) => `${role}:${id}`
