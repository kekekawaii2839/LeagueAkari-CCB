import {
  type MaybeRefOrGetter,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  toValue,
  watch
} from 'vue'

/**
 * Pinned table headers (design-spec §5 数据表): while a table scrolls past, its header row stays
 * under the page's sticky area (and under any box or panel title the table scrolls in), until
 * the table ends.
 *
 * Most tables sit in a box that scrolls sideways, and such a box cannot also pin a header to the
 * page. So the header row itself is moved down by `--ma-table-header-offset`, set on each table
 * marked with `data-pinned-header`. The view's CSS applies it to the header cells
 * (`transform: translateY(var(--ma-table-header-offset, 0px))`) and gives them an opaque fill of
 * the surface the table sits on. A marked Naive data table moves its header block, or its header
 * row when it draws header and body in one table.
 */
export const PINNED_HEADER_ATTRIBUTE = 'data-pinned-header'
const OFFSET_PROPERTY = '--ma-table-header-offset'

/**
 * How far the header row moves down so that it sits on `line` (viewport y) while its table passes
 * under that line. It never rises above its own place, and never leaves the table: with only its
 * own height of table left, it goes up with the last rows.
 */
export function pinnedHeaderOffset(
  line: number,
  table: { top: number; height: number },
  headerHeight: number
): number {
  return Math.max(0, Math.min(line - table.top, table.height - headerHeight))
}

export interface StickyTableHeaderFrame {
  /** Viewport y of the page scroller's top content edge. */
  scrollerTop: number
  /** Viewport y of the bottom of the page's sticky area (the page and section tabs). */
  stickyBottom: number
}

export interface StickyTableHeaderOptions {
  /** Pause while the view is hidden. */
  active?: MaybeRefOrGetter<boolean>
  /** Elements whose size changes move the tables or the line under which they pin. */
  observe?: () => (Element | null | undefined)[]
  /** Runs first in each frame, before any header moves (a view's own sticky stack). */
  beforeSync?: (frame: StickyTableHeaderFrame) => void
  /**
   * Viewport y under which this table's header stays. `line` is the default: below the page's
   * sticky area and below the top of every box between the table and the page that scrolls it.
   */
  pinTop?: (table: HTMLElement, line: number, frame: StickyTableHeaderFrame) => number
}

function tableParts(marked: HTMLElement) {
  if (marked.tagName === 'TABLE') return { box: marked, header: (marked as HTMLTableElement).tHead }
  const box = marked.querySelector<HTMLElement>('.n-data-table-base-table') ?? marked
  return {
    box,
    header:
      box.querySelector<HTMLElement>('.n-data-table-base-table-header') ??
      box.querySelector<HTMLElement>('thead')
  }
}

/**
 * Keeps the headers of the marked tables inside `root` pinned. Returns `queue`, which schedules
 * one update in the next frame; the views call it after changes that move their tables without
 * resizing anything.
 */
export function useStickyTableHeader(
  root: MaybeRefOrGetter<HTMLElement | null | undefined>,
  options: StickyTableHeaderOptions = {}
) {
  let scroller: HTMLElement | null = null
  let frame = 0
  let resizeObserver: ResizeObserver | null = null
  let mutationObserver: MutationObserver | null = null
  const observed = new Set<Element>()
  const active = () => toValue(options.active ?? true)

  const watchSize = (element: Element | null | undefined) => {
    if (!element || !resizeObserver || observed.has(element)) return
    observed.add(element)
    resizeObserver.observe(element)
  }

  function sync() {
    frame = 0
    const element = toValue(root)
    if (!scroller || !element?.isConnected || !element.getClientRects().length) return
    // Closed details take their tables with them.
    for (const target of observed)
      if (!target.isConnected) {
        resizeObserver?.unobserve(target)
        observed.delete(target)
      }
    const scrollerTop = scroller.getBoundingClientRect().top + scroller.clientTop
    const navigation = scroller.querySelector<HTMLElement>(':scope > .member-analysis-navigation')
    const stickyBottom = navigation?.getClientRects().length
      ? navigation.getBoundingClientRect().bottom
      : scrollerTop
    const context: StickyTableHeaderFrame = { scrollerTop, stickyBottom }
    options.beforeSync?.(context)
    // Measure every table first, then move the headers: one layout per frame.
    const moves: [HTMLElement, number][] = []
    for (const marked of element.querySelectorAll<HTMLElement>(`[${PINNED_HEADER_ATTRIBUTE}]`)) {
      const { box, header } = tableParts(marked)
      if (!header || !box.getClientRects().length) continue
      watchSize(marked)
      // A box that scrolls the table (a detail pane, a fixed-height list) pins it at its top.
      // Any other box starts at or above the table, so it never moves the line.
      let line = stickyBottom
      let parent = box.parentElement
      while (parent && parent !== scroller) {
        if (parent.scrollHeight > parent.clientHeight)
          line = Math.max(line, parent.getBoundingClientRect().top + parent.clientTop)
        parent = parent.parentElement
      }
      if (options.pinTop) line = options.pinTop(marked, line, context)
      const offset = pinnedHeaderOffset(
        line,
        box.getBoundingClientRect(),
        header.getBoundingClientRect().height
      )
      moves.push([marked, offset])
    }
    for (const [marked, offset] of moves) marked.style.setProperty(OFFSET_PROPERTY, `${offset}px`)
  }

  function queue() {
    if (frame || !scroller) return
    if (typeof requestAnimationFrame === 'undefined') sync()
    else frame = requestAnimationFrame(sync)
  }

  function start() {
    if (scroller || !active()) return
    const element = toValue(root)
    if (typeof window === 'undefined' || typeof HTMLElement === 'undefined') return
    if (!(element instanceof HTMLElement)) return
    const owner = element.closest<HTMLElement>('.member-analysis-scroll')
    if (!owner) return
    scroller = owner
    // Capture also hears the boxes inside the page that scroll a table (detail panes).
    scroller.addEventListener('scroll', queue, { capture: true, passive: true })
    window.addEventListener('resize', queue, { passive: true })
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(queue)
      watchSize(element)
      watchSize(scroller.querySelector(':scope > .member-analysis-navigation'))
      for (const extra of options.observe?.() ?? []) watchSize(extra)
    }
    // Tables that open later (details) may not change the size of anything observed.
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(queue)
      mutationObserver.observe(element, { childList: true, subtree: true })
    }
    queue()
  }

  function stop() {
    scroller?.removeEventListener('scroll', queue, { capture: true })
    if (typeof window !== 'undefined') window.removeEventListener('resize', queue)
    resizeObserver?.disconnect()
    mutationObserver?.disconnect()
    if (frame && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(frame)
    frame = 0
    scroller = null
    resizeObserver = null
    mutationObserver = null
    observed.clear()
  }

  onMounted(start)
  watch(
    [() => toValue(root), active],
    () => {
      stop()
      start()
    },
    { flush: 'post' }
  )
  onActivated(() => nextTick(start))
  onDeactivated(stop)
  onBeforeUnmount(stop)

  return { queue }
}
