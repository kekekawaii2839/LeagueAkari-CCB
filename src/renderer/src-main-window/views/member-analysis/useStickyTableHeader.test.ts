import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { nativePinBox, nativePinnedHeaderTop, pinnedHeaderOffset } from './useStickyTableHeader'

// A 400 tall table with a 40 tall header, pinned under a sticky area ending at y = 100.
const table = (top: number) => ({ top, height: 400 })

describe('pinned table header offset', () => {
  test('stays in place while the whole table is below the sticky area', () => {
    expect(pinnedHeaderOffset(100, table(100), 40)).toBe(0)
    expect(pinnedHeaderOffset(100, table(260), 40)).toBe(0)
  })

  test('sits on the sticky area while the table passes under it', () => {
    expect(pinnedHeaderOffset(100, table(-50), 40)).toBe(150)
  })

  test('leaves with the last rows instead of covering what follows the table', () => {
    expect(pinnedHeaderOffset(100, table(-260), 40)).toBe(360)
    expect(pinnedHeaderOffset(100, table(-900), 40)).toBe(360)
  })

  test('never moves when the table is no taller than its header', () => {
    expect(pinnedHeaderOffset(100, { top: -20, height: 40 }, 40)).toBe(0)
    expect(pinnedHeaderOffset(100, { top: -20, height: 30 }, 40)).toBe(0)
  })
})

describe('header pinned by the browser in the box that scrolls its table', () => {
  test('sits on the line while the table passes under it, between its place and the last rows', () => {
    expect(nativePinnedHeaderTop({ top: 200, bottom: 600 }, 100, 40)).toBe(200)
    expect(nativePinnedHeaderTop({ top: -50, bottom: 350 }, 100, 40)).toBe(100)
    expect(nativePinnedHeaderTop({ top: -300, bottom: 120 }, 100, 40)).toBe(80)
  })

  // Tests run without a DOM: boxes carry the overflow and sizes a browser would compute.
  // `width` is [scrollWidth, clientWidth]; an 8 wide scrollbar gutter is part of offsetWidth.
  class Box {
    parentElement: Box | null = null
    attributes = new Set<string>()
    inline: Record<string, string> = {}
    style = {
      removeProperty: (name: string) =>
        delete this.inline[name === 'padding-right' ? 'paddingRight' : name]
    } as Record<string, unknown>
    constructor(
      public overflow: string,
      public scrollHeight = 0,
      public clientHeight = 0,
      public width: [number, number] = [0, 0],
      child?: Box
    ) {
      if (child) child.parentElement = this
      this.style = new Proxy(this.style, {
        set: (_, name: string, value: string) => ((this.inline[name] = value), true),
        get: (target, name: string) => target[name] ?? this.inline[name]
      })
    }
    get scrollWidth() {
      return this.width[0]
    }
    get clientWidth() {
      return this.width[1]
    }
    get offsetWidth() {
      return this.width[1] + 8
    }
    hasAttribute = (name: string) => this.attributes.has(name)
    setAttribute = (name: string) => this.attributes.add(name)
    removeAttribute = (name: string) => this.attributes.delete(name)
  }
  const box = (...args: ConstructorParameters<typeof Box>) => new Box(...args)
  const find = (table: Box, page: Box) =>
    nativePinBox(table as unknown as HTMLElement, page as unknown as HTMLElement) as Box | null

  beforeEach(() => {
    vi.stubGlobal('getComputedStyle', (element: Box) => {
      const [overflowX, overflowY = overflowX] = (
        element.inline.overflow ?? element.overflow
      ).split(' ')
      return {
        overflowX,
        overflowY,
        paddingRight: '4px',
        borderLeftWidth: '0px',
        borderRightWidth: '0px'
      }
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('a fixed-height list or detail pane that scrolls its table is where the header pins', () => {
    const table = box('visible')
    const list = box('auto', 1200, 560, [1116, 1116], table)
    const page = box('auto', 3000, 900, [0, 0], box('visible', 0, 0, [0, 0], list))
    expect(find(table, page)).toBe(list)
  })

  test('a table the page scrolls pins on the page', () => {
    const table = box('visible')
    const page = box('auto', 3000, 900, [0, 0], box('visible', 0, 0, [0, 0], table))
    expect(find(table, page)).toBe(page)
  })

  test('a box with nothing to scroll clips, keeping its gutter as padding, and the page pins', () => {
    const table = box('visible')
    const wrap = box('auto', 300, 300, [900, 900], table)
    const page = box('auto', 3000, 900, [0, 0], wrap)
    expect(find(table, page)).toBe(page)
    expect(wrap.inline).toEqual({ overflow: 'clip', paddingRight: '12px' })
    // Still nothing to scroll: stays clipped.
    expect(find(table, page)).toBe(page)
    // The window narrows: the box scrolls again and the page script takes the header.
    wrap.width = [1116, 900]
    expect(find(table, page)).toBeNull()
    expect(wrap.inline).toEqual({})
  })

  test('the page script keeps tables in boxes that scroll sideways or only hide overflow', () => {
    const wideTable = box('visible')
    // overflow-x: auto makes the other axis auto too; nothing to scroll up and down.
    const pane = box('auto', 1200, 560, [0, 0], box('auto', 400, 400, [1116, 900], wideTable))
    expect(find(wideTable, box('auto', 3000, 900, [0, 0], pane))).toBeNull()

    const hiddenTable = box('visible')
    const hidden = box('hidden', 300, 300, [900, 900], hiddenTable)
    expect(find(hiddenTable, box('auto', 3000, 900, [0, 0], hidden))).toBeNull()
    expect(hidden.inline).toEqual({})
  })

  test('a table that hides its own overflow clips instead, so the page pins its header', () => {
    const table = box('hidden', 400, 400, [900, 900])
    const page = box('auto', 3000, 900, [0, 0], box('visible', 0, 0, [0, 0], table))
    expect(find(table, page)).toBe(page)
    expect(table.inline).toEqual({ overflow: 'clip' })
  })

  test('boxes that clip without scrolling are passed over', () => {
    const table = box('visible')
    const list = box('auto', 1200, 560, [0, 0], box('clip', 0, 0, [0, 0], table))
    expect(find(table, box('auto', 3000, 900, [0, 0], list))).toBe(list)
  })
})
