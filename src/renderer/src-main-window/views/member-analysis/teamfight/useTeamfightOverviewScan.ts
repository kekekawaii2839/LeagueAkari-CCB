import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type { TeamfightOverviewMatch } from '@shared/shards/member-analysis/teamfight'
import { onScopeDispose, shallowRef, triggerRef, watch } from 'vue'

type Entry = TeamfightOverviewMatch | { status: 'error' }
type ReadMatch = (gameId: number) => Promise<MemberAnalysisResult<TeamfightOverviewMatch>>
const RENDER_BATCH = 8

/** One compact read in flight. Cache entries within a publication, never across one. */
export function useTeamfightOverviewScan(
  gameIds: () => readonly number[],
  generation: () => number,
  enabled: () => boolean,
  read: ReadMatch
) {
  const entries = shallowRef<ReadonlyMap<number, Entry>>(new Map())
  let cache = new Map<number, Entry>()
  let publication = generation()
  let queue: readonly number[] = []
  let cursor = 0
  let completedSinceRender = 0
  let running = false
  let disposed = false
  entries.value = cache

  const render = () => {
    if (!completedSinceRender || disposed) return
    completedSinceRender = 0
    triggerRef(entries)
  }
  const resetQueue = () => {
    queue = gameIds()
    cursor = 0
  }
  async function pump() {
    if (running || disposed || !enabled()) return
    running = true
    try {
      while (!disposed && enabled() && publication === generation() && cursor < queue.length) {
        const gameId = queue[cursor++]
        if (cache.has(gameId)) continue
        const destination = cache
        let entry: Entry
        try {
          const result = await read(gameId)
          entry = result.ok ? result.value : { status: 'error' }
        } catch {
          entry = { status: 'error' }
        }
        if (disposed || publication !== generation() || destination !== cache) continue
        destination.set(gameId, entry)
        completedSinceRender++
        if (completedSinceRender >= RENDER_BATCH) render()
      }
    } finally {
      running = false
      render()
    }
  }

  watch(
    [gameIds, generation, enabled],
    () => {
      if (publication !== generation()) {
        publication = generation()
        completedSinceRender = 0
        cache = new Map()
        entries.value = cache
      }
      resetQueue()
      void pump()
    },
    { immediate: true, flush: 'sync' }
  )
  onScopeDispose(() => {
    disposed = true
  })

  function retryErrors() {
    for (const id of gameIds()) {
      if (cache.get(id)?.status === 'error') cache.delete(id)
    }
    completedSinceRender++
    render()
    resetQueue()
    void pump()
  }

  return { entries, retryErrors }
}
