// Only geometry above the navigation can change this inset. Pane contents and
// their visibility classes must not synchronously flush a dense chart's layout.
export function observeNavigationScrollbarInset(
  owner: HTMLElement,
  navigation: HTMLElement,
  { anchoredAtTop = false } = {}
) {
  let frame = 0
  let disposed = false
  let lastInset: number | undefined
  const measure = () => {
    frame = 0
    if (disposed) return
    const bounds = navigation.getBoundingClientRect()
    const inset = anchoredAtTop
      ? bounds.height
      : Math.max(0, bounds.bottom - owner.getBoundingClientRect().top)
    if (inset !== lastInset) {
      owner.style.setProperty('--member-navigation-scrollbar-inset', `${inset}px`)
      lastInset = inset
    }
  }
  const queue = () => {
    if (disposed || frame) return
    if (typeof requestAnimationFrame === 'undefined') measure()
    else frame = requestAnimationFrame(measure)
  }
  const resize = new ResizeObserver(queue)
  const mutations =
    anchoredAtTop || typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver(() => {
          observeAboveNavigation()
          queue()
        })
  function observeAboveNavigation() {
    resize.disconnect()
    mutations?.disconnect()
    resize.observe(owner)
    resize.observe(navigation)
    // Track inserted/removed notices and their actual size, but never recurse
    // into the tab panes beneath the navigation.
    for (
      let child = navigation;
      child !== owner && child.parentElement;
      child = child.parentElement
    ) {
      const parent = child.parentElement
      mutations?.observe(parent, { childList: true })
      for (const sibling of parent.children) {
        if (sibling === child) break
        resize.observe(sibling)
        mutations?.observe(sibling, { attributes: true, attributeFilter: ['class', 'hidden'] })
      }
    }
  }
  // A leading nav stuck at top: 0 cannot change the inset by scrolling.
  if (anchoredAtTop) resize.observe(navigation)
  else {
    observeAboveNavigation()
    owner.addEventListener('scroll', queue, { passive: true })
  }
  queue()
  return () => {
    disposed = true
    resize.disconnect()
    mutations?.disconnect()
    if (frame) cancelAnimationFrame(frame)
    if (!anchoredAtTop) owner.removeEventListener('scroll', queue)
    owner.style.removeProperty('--member-navigation-scrollbar-inset')
  }
}
