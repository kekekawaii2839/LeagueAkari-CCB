import { onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'

import { FEATURE_INTRO_CARDS, type FeatureIntroCardId } from './cards'
import { otherDialogOpen } from './other-dialogs'
import { useFeatureIntroStore } from './store'

// The page paints first, and tabs passed through quickly do not open their cards.
const SETTLE_MS = 500

function isPageCardId(value: string): value is FeatureIntroCardId {
  return Object.hasOwn(FEATURE_INTRO_CARDS, value) && value !== 'overview'
}

/**
 * Opens a page's 功能介绍 card the first time the page is shown with something to explain.
 * `view` is the card for what is on screen (the page, or the 组排分析 sub-page); `ready` is
 * false while there is nothing to explain yet (no data, still loading).
 *
 * Never right after another dialog: a view that was on screen while any dialog was open (the
 * overview, another card, 设置, a startup notice) waits for the next visit — another tab, or
 * leaving the page and coming back.
 */
export function usePageFeatureIntro(view: () => string, ready: () => boolean = () => true) {
  const store = useFeatureIntroStore()
  const active = ref(true)
  onActivated(() => (active.value = true))
  onDeactivated(() => (active.value = false))

  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => {
    clearTimeout(timer)
    timer = undefined
  }
  onBeforeUnmount(() => {
    active.value = false
    cancel()
  })

  // The view that was on screen while a dialog was open; cleared when the view changes.
  let visitBehindDialog: string | null = null

  watch(
    [
      () => (active.value ? view() : null),
      () => active.value && store.ready && ready(),
      () => store.session !== null || store.overviewDue || otherDialogOpen.value
    ],
    ([id, isReady, blocked]) => {
      cancel()
      if (id !== visitBehindDialog) visitBehindDialog = null
      if (blocked) {
        visitBehindDialog = id
        return
      }
      if (!id || id === visitBehindDialog || !isReady) return
      if (!isPageCardId(id) || store.hasSeen(id)) return
      timer = setTimeout(() => {
        timer = undefined
        if (active.value && view() === id && ready() && !store.hasSeen(id)) store.request(id)
      }, SETTLE_MS)
    },
    { immediate: true }
  )
}
