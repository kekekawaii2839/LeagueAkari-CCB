/**
 * Column widths of the tables that size their columns in script (design-spec §5 数据表): every
 * column starts at its content width; spare width goes only to columns that hold a bar, until
 * each bar is `TABLE_BAR_MAX` long; anything left stays empty on the table's right.
 * `TABLE_BAR_MAX` is `--ma-bar-max` in member-analysis-visuals.css.
 */
export const TABLE_BAR_MAX = 320

export interface TableColumnFit {
  /** Content width: the narrowest the column may be. */
  min: number
  /** How much wider the column may grow (its bar's growth up to `TABLE_BAR_MAX`); 0 for none. */
  grow?: number
}

/** Widths for `columns` in `available` px; their sum is the table's width (never below the mins). */
export function fitTableColumns(columns: readonly TableColumnFit[], available: number): number[] {
  const widths = columns.map((column) => column.min)
  const spare = available - widths.reduce((sum, width) => sum + width, 0)
  const growth = columns.reduce((sum, column) => sum + Math.max(0, column.grow ?? 0), 0)
  if (!(spare > 0) || growth <= 0) return widths
  const share = Math.min(1, spare / growth)
  return columns.map((column) => column.min + Math.max(0, column.grow ?? 0) * share)
}

/** Growth that lets a bar of `barAtMin` px (its length at the column's min) reach `TABLE_BAR_MAX`. */
export function barGrowth(barAtMin: number) {
  return Math.max(0, TABLE_BAR_MAX - barAtMin)
}
