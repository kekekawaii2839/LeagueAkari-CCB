import { describe, expect, test } from 'vitest'

import { pinnedHeaderOffset } from './useStickyTableHeader'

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
