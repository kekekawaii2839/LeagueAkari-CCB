import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'

import {
  type FeatureIntroCardId,
  type FeatureIntroSession,
  composeFeatureIntroSession
} from './cards'

export const useFeatureIntroStore = defineStore('shard:feature-intro-renderer', () => {
  // False until the shard has read what was already seen: nothing opens before that (and never
  // in Storybook or unit tests that do not hydrate the store).
  const ready = ref(false)
  const seen = shallowRef<ReadonlySet<string>>(new Set())
  const session = shallowRef<FeatureIntroSession | null>(null)
  // The overview has not shown yet (first start, or after 重新显示): page cards wait for it.
  const overviewDue = ref(false)
  let save: (seenIds: string[]) => void = () => {}

  function hydrate(seenIds: readonly string[], persist: (seenIds: string[]) => void) {
    seen.value = new Set(seenIds)
    overviewDue.value = !seen.value.has('overview')
    save = persist
    ready.value = true
  }

  function hasSeen(id: string) {
    return seen.value.has(id)
  }

  function markSeen(ids: readonly string[]) {
    if (ids.every((id) => seen.value.has(id))) return
    const next = new Set(seen.value)
    for (const id of ids) next.add(id)
    seen.value = next
    save([...next])
  }

  /** Opens a card once. Counts as seen as soon as it shows. */
  function request(cardId: FeatureIntroCardId) {
    if (!ready.value || session.value || seen.value.has(cardId)) return false
    const next = composeFeatureIntroSession(cardId, seen.value)
    markSeen(next.cardIds)
    if (cardId === 'overview') overviewDue.value = false
    session.value = next
    return true
  }

  function advance() {
    const current = session.value
    if (!current) return
    session.value =
      current.index < current.pages.length - 1 ? { ...current, index: current.index + 1 } : null
  }

  function close() {
    session.value = null
  }

  /**
   * 设置 →「重新显示」: every card and the champ-select hint show once more, starting with the
   * overview as soon as 设置 is closed.
   */
  function reset() {
    session.value = null
    seen.value = new Set()
    overviewDue.value = true
    save([])
  }

  return {
    ready,
    seen,
    session,
    overviewDue,
    hydrate,
    hasSeen,
    markSeen,
    request,
    advance,
    close,
    reset
  }
})
