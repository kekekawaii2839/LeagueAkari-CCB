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
 * The rule (design-spec §5 数据表): wherever the browser can pin a header row, it does
 * (`position: sticky`, set here on the marked table's header row, so no view has to remember
 * it): in a box that scrolls the table up and down (a fixed-height list, a detail pane), or on
 * the page. The browser moves it in step with the scroll; a header that only a script moves
 * follows a frame late and looks loose.
 *
 * A scroll box around the table with nothing to scroll (a wide window) is set to clip, so the
 * browser can pin through it. A table in a box that does scroll sideways is the exception: such
 * a box cannot also pin a header to the page. So the header row itself is moved down by `--ma-table-header-offset`, set on each table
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

/**
 * Where the browser draws a sticky header row whose box pins it at `line` (viewport y): there
 * while the table passes under that line, never above its own place, never below the table's
 * last rows.
 */
export function nativePinnedHeaderTop(
  table: { top: number; bottom: number },
  line: number,
  headerHeight: number
): number {
  return Math.max(table.top, Math.min(line, table.bottom - headerHeight))
}

/** Marks a scroll box with nothing to scroll that clips instead, so the page can pin. */
export const IDLE_BOX_ATTRIBUTE = 'data-pinned-header-idle'

const overflows = (box: HTMLElement) =>
  box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1

/**
 * Lets a scroll box with nothing to scroll clip instead (`overflow: clip` is no scroll box), so
 * a header inside can stick to the box around it. Its scrollbar gutter becomes padding: the
 * layout stays as it was.
 */
function idleBox(box: HTMLElement, gutter: boolean) {
  const style = getComputedStyle(box)
  const width = gutter
    ? box.offsetWidth -
      box.clientWidth -
      (parseFloat(style.borderLeftWidth) || 0) -
      (parseFloat(style.borderRightWidth) || 0)
    : 0
  box.setAttribute(IDLE_BOX_ATTRIBUTE, '')
  box.style.overflow = 'clip'
  if (width > 0) box.style.paddingRight = `${(parseFloat(style.paddingRight) || 0) + width}px`
}

function wakeBox(box: HTMLElement) {
  box.removeAttribute(IDLE_BOX_ATTRIBUTE)
  box.style.removeProperty('overflow')
  box.style.removeProperty('padding-right')
}

/**
 * The box in which the browser can pin `table`'s header: the nearest scroll box around it (where
 * a sticky header sticks) when that box scrolls up and down (a fixed-height list, a detail
 * pane), or the page scroller. A scroll box on the way with nothing to scroll is set to clip
 * (`idleBox`) and passed over; it scrolls again as soon as its content outgrows it. Null for a
 * table in a box that scrolls sideways, or one that only hides its overflow: the header row then
 * moves by `--ma-table-header-offset`.
 */
export function nativePinBox(table: HTMLElement, scroller: HTMLElement): HTMLElement | null {
  // The table itself first: a table that hides its overflow (Naive's tables) would hold its
  // own header.
  for (let node: HTMLElement | null = table; node && node !== scroller; node = node.parentElement) {
    if (node.hasAttribute(IDLE_BOX_ATTRIBUTE)) {
      if (!overflows(node)) continue
      wakeBox(node)
      return null
    }
    const { overflowX, overflowY } = getComputedStyle(node)
    const axes = [overflowX, overflowY]
    if (axes.every((value) => value === 'visible' || value === 'clip')) continue
    if (node !== table && node.scrollHeight > node.clientHeight + 1) return node
    // Only boxes meant to scroll, and the table's own clip: another box that hides its
    // overflow may be scrolled by its view.
    const scrolls = axes.some((value) => value === 'auto' || value === 'scroll')
    if (overflows(node) || !(scrolls || node === table)) return null
    idleBox(node, scrolls)
  }
  return scroller
}

/** Marks a header row the browser pins: `position: sticky` set here, not by the view. */
export const NATIVE_PINNED_ATTRIBUTE = 'data-pinned-header-native'

function pinNatively(header: HTMLElement, top: number | null) {
  if (top === null) {
    header.removeAttribute(NATIVE_PINNED_ATTRIBUTE)
    for (const property of ['position', 'top', 'z-index']) header.style.removeProperty(property)
    return
  }
  header.setAttribute(NATIVE_PINNED_ATTRIBUTE, '')
  header.style.position = 'sticky'
  header.style.top = `${top}px`
  // Above positioned body cells (sticky first columns, hovered rows).
  header.style.zIndex = '3'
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
   * Viewport y under which this table's header stays while pinned: the line it stops at, not
   * where it is now. `line` is the default: below the page's sticky area, or the top of the box
   * that scrolls the table.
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
    const natives: [HTMLElement, number | null][] = []
    for (const marked of element.querySelectorAll<HTMLElement>(`[${PINNED_HEADER_ATTRIBUTE}]`)) {
      const { box, header } = tableParts(marked)
      if (!header || !box.getClientRects().length) continue
      watchSize(marked)
      const tableRect = box.getBoundingClientRect()
      const headerHeight = header.getBoundingClientRect().height
      const pinBox = marked.tagName === 'TABLE' ? nativePinBox(box, scroller) : null
      if (pinBox) {
        // The browser pins the header in the box that scrolls the table, in step with the
        // scroll: under the page tabs (and the view's own sticky rows) when that is the page,
        // at the top of the box otherwise. For a box inside the page only the page's part is
        // left, for when the page pushes the box under its tabs.
        const onPage = pinBox === scroller
        const boxTop = onPage ? scrollerTop : pinBox.getBoundingClientRect().top + pinBox.clientTop
        const base = onPage ? stickyBottom : boxTop
        const top = Math.max(0, (options.pinTop?.(marked, base, context) ?? base) - boxTop)
        natives.push([header, top])
        if (onPage) {
          moves.push([marked, 0])
          continue
        }
        const drawnTop = nativePinnedHeaderTop(tableRect, boxTop + top, headerHeight)
        const rest = { top: drawnTop, height: tableRect.bottom - drawnTop }
        moves.push([marked, pinnedHeaderOffset(stickyBottom, rest, headerHeight)])
        continue
      }
      if (header.hasAttribute(NATIVE_PINNED_ATTRIBUTE)) natives.push([header, null])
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
      moves.push([marked, pinnedHeaderOffset(line, tableRect, headerHeight)])
    }
    for (const [header, top] of natives) pinNatively(header, top)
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
