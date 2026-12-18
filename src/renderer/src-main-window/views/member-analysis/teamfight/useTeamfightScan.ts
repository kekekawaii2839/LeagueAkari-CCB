import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type { TeamfightDiagnostics } from '@shared/shards/member-analysis/teamfight'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

type DiagnosticsRead = (gameId: number) => Promise<MemberAnalysisResult<TeamfightDiagnostics>>
type ScanEntry = TeamfightDiagnostics | { status: 'error' }

/** At most one IPC is in flight, including when a batch is superseded. */
export function useTeamfightScan(
  gameIds: () => readonly number[],
  generation: () => number,
  enabled: () => boolean,
  read: DiagnosticsRead
) {
  const scope = computed(() => [generation(), ...gameIds()].join(':'))
  const entries = shallowRef<ReadonlyMap<number, ScanEntry>>(new Map())
  const loadingId = ref<number | null>(null)
  let revision = 0
  let running = false
  let disposed = false

  async function pump() {
    if (running || !enabled() || disposed) return
    running = true
    try {
      while (enabled() && !disposed) {
        const gameId = gameIds().find((id) => !entries.value.has(id))
        if (gameId === undefined) break

        const startedRevision = revision
        loadingId.value = gameId
        let entry: ScanEntry
        try {
          const result = await read(gameId)
          entry = result.ok ? result.value : { status: 'error' }
        } catch {
          entry = { status: 'error' }
        }
        if (startedRevision !== revision || !enabled() || disposed) continue
        const next = new Map(entries.value)
        next.set(gameId, entry)
        entries.value = next
      }
    } finally {
      running = false
      loadingId.value = null
    }
  }

  watch(
    scope,
    () => {
      revision++
      entries.value = new Map()
      loadingId.value = null
      void pump()
    },
    { flush: 'sync' }
  )
  watch(
    enabled,
    (value) => {
      if (value) void pump()
      else {
        revision++
        loadingId.value = null
      }
    },
    { immediate: true, flush: 'sync' }
  )
  onScopeDispose(() => {
    disposed = true
  })

  function retryErrors() {
    entries.value = new Map([...entries.value].filter(([, entry]) => entry.status !== 'error'))
    void pump()
  }

  return { entries, loadingId, retryErrors }
}
