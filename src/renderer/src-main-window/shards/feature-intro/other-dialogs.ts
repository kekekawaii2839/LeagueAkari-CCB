import { readonly, shallowRef } from 'vue'

// Naive UI keeps each modal / drawer container under <body>; its mask exists only while that
// dialog is open (until its leave animation ends). Watching the masks covers every dialog the
// app opens — 设置, startup notices and warnings, confirmations — without each one reporting in.
const CONTAINERS = '.n-modal-container, .n-drawer-container'
const MASKS = '.n-modal-mask, .n-drawer-mask'
const OWN_DIALOG = '.feature-intro-dialog'

const open = shallowRef(false)

/** True while a dialog other than 功能介绍 is open. */
export const otherDialogOpen = readonly(open)

function check() {
  open.value = [...document.body.querySelectorAll(CONTAINERS)].some(
    (container) => container.querySelector(MASKS) && !container.querySelector(OWN_DIALOG)
  )
}

let started = false

export function watchOtherDialogs() {
  if (started || typeof document === 'undefined') return
  started = true

  // Containers are direct children of <body>; only their own subtrees are watched.
  const insideContainers = new MutationObserver(check)
  const observed = new WeakSet<Element>()
  const observeContainers = () => {
    for (const container of document.body.querySelectorAll(`:scope > :is(${CONTAINERS})`)) {
      if (observed.has(container)) continue
      observed.add(container)
      insideContainers.observe(container, { childList: true, subtree: true })
    }
    check()
  }
  new MutationObserver(observeContainers).observe(document.body, { childList: true })
  observeContainers()
}
