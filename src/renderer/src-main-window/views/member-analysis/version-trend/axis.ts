import type { TrendMetric } from './domain'

type ValueRange = { min: number; max: number }

/** Formatting as a percentage does not make a ratio a part of a whole. */
export function trendValueRange(metric: TrendMetric): ValueRange {
  // lane_kill_margin() in opgg.py centers a probability at 50%.
  if (metric.key === 'player:counter') return { min: -0.5, max: 0.5 }
  // analysis.py: CROSS_MAP_BEFORE_MS / CROSS_MAP_AFTER_MS bound each observed delay.
  if (metric.key === 'team:tradeDelaySec' || metric.key === 'squad:tradeDelaySec')
    return { min: -30, max: 90 }
  if (metric.format === 'pct' && metric.key !== 'player:damageConversion') return { min: 0, max: 1 }
  return { min: metric.referenceValue === 0 ? -Infinity : 0, max: Infinity }
}

export function trendValueInRange(value: number | null, { min, max }: ValueRange): value is number {
  return value !== null && Number.isFinite(value) && value >= min && value <= max
}

export function trendAxisExtent(metric: TrendMetric, observations: readonly (number | null)[]) {
  const legal = trendValueRange(metric)
  if (metric.referenceValue === 0.5) return { min: 0, max: 1 }
  let low = Infinity
  let high = -Infinity
  for (const value of observations) {
    if (!trendValueInRange(value, legal)) continue
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  if (low === Infinity) return { min: 0, max: 1 }

  let min: number
  let max: number
  if (metric.scope === 'squad' && metric.referenceValue === undefined) {
    const probability = legal.min === 0 && legal.max === 1
    if (low === 0 && high === 0) return { min: 0, max: probability ? 0.1 : 1 }
    const padding =
      low === high
        ? probability
          ? 0.025
          : metric.format === 'int'
            ? 1
            : Math.max(0.01, Math.abs(low) * 0.05)
        : Math.max(high * 0.08 - low * 0.08, Math.max(1, Math.abs(low), Math.abs(high)) * 1e-7)
    min = low - padding
    max = high + padding
  } else {
    min = Math.min(0, low)
    max = Math.max(0, high)
    const padding = max * 0.1 - min * 0.1 || 1
    if (min < 0) min -= padding
    max += padding
  }
  return {
    // Do not produce Infinity from padding a very large but finite observation.
    min: Math.max(legal.min, -Number.MAX_VALUE, min),
    max: Math.min(legal.max, Number.MAX_VALUE, max)
  }
}
