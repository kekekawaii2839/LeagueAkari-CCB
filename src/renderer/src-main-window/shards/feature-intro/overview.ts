import { watch } from 'vue'

import { useSimpleNotificationsStore } from '@main-window/shards/simple-notifications/store'

import { otherDialogOpen } from './other-dialogs'
import { useFeatureIntroStore } from './store'

// Leaves the original startup dialogs (declaration, notice, update, warnings) time to open first.
const STARTUP_DELAY_MS = 1500

/**
 * The overview card whenever it is due (first start, or 设置 →「重新显示」), as soon as no other
 * dialog is open.
 */
export function watchFeatureIntroOverview() {
  const store = useFeatureIntroStore()
  const notifications = useSimpleNotificationsStore()
  const free = () =>
    store.ready &&
    store.overviewDue &&
    !store.session &&
    !otherDialogOpen.value &&
    // Set before their dialogs render.
    !notifications.showDeclarationModal &&
    !notifications.showNoticeModal &&
    !notifications.showNewReleaseModal

  const startedAt = Date.now()
  let delayed: ReturnType<typeof setTimeout> | undefined
  watch(
    free,
    (isFree) => {
      clearTimeout(delayed)
      if (!isFree) return
      delayed = setTimeout(
        () => {
          if (free()) store.request('overview')
        },
        Math.max(0, startedAt + STARTUP_DELAY_MS - Date.now())
      )
    },
    { immediate: true }
  )
}
