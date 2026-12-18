import { describe, expect, test } from 'vitest'

import { TABLE_BAR_MAX, barGrowth, fitTableColumns } from './table-columns'

const sum = (widths: number[]) => widths.reduce((total, width) => total + width, 0)

describe('table column widths (design-spec §5 数据表)', () => {
  const columns = [{ min: 184, grow: barGrowth(28) }, { min: 184 }, { min: 324 }]

  test('a box narrower than the content keeps every column at its content width', () => {
    expect(fitTableColumns(columns, 500)).toEqual([184, 184, 324])
    expect(fitTableColumns(columns, Number.NaN)).toEqual([184, 184, 324])
  })

  test('spare width goes only to bar columns, never to names or numbers', () => {
    const widths = fitTableColumns(columns, sum([184, 184, 324]) + 100)
    expect(widths).toEqual([284, 184, 324])
    expect(sum(widths)).toBe(792)
  })

  test('a bar stops at its longest length and the rest stays outside the table', () => {
    const widths = fitTableColumns(columns, 4000)
    expect(widths[0] - 184 + 28).toBe(TABLE_BAR_MAX)
    expect(sum(widths)).toBe(184 + barGrowth(28) + 184 + 324)
  })

  test('several bar columns share the spare width in proportion to what each can still grow', () => {
    const widths = fitTableColumns(
      [
        { min: 100, grow: 300 },
        { min: 100, grow: 100 }
      ],
      400
    )
    expect(widths).toEqual([250, 150])
  })

  test('a table without bars stays at its content width at any size', () => {
    expect(fitTableColumns([{ min: 148 }, { min: 176 }], 2000)).toEqual([148, 176])
  })
})
