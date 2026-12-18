import { metricSigned } from './metrics/format'
import { type ScatterMetric, scatterMetricKeys } from './scatter-analysis'
import type { ScatterRange, ScatterViewport } from './scatter-viewport'

// The differences of the metric catalog (own minus enemy, centred on zero) take zero as parity.
export const scatterDifferenceMetrics: readonly ScatterMetric[] =
  scatterMetricKeys.filter(metricSigned)
const differences: ReadonlySet<ScatterMetric> = new Set(scatterDifferenceMetrics)
const containsZero = (range: ScatterRange) =>
  Number.isFinite(range.min) &&
  Number.isFinite(range.max) &&
  range.min < range.max &&
  range.min <= 0 &&
  range.max >= 0

export function scatterZeroReferenceAxes(
  xMetric: ScatterMetric,
  yMetric: ScatterMetric,
  view: ScatterViewport
) {
  return {
    x: differences.has(xMetric) && containsZero(view.x),
    y: differences.has(yMetric) && containsZero(view.y)
  }
}

// Keep labels inside the plot, at the line endpoints rather than the crossing.
// At the lower-right corner retain only the horizontal label (0 or existing
// 50%), instead of stacking a second zero over that same endpoint.
export function scatterZeroLabels(
  x: number | null,
  y: number | null,
  y50: number | null,
  plot: { left: number; top: number; width: number; height: number }
) {
  const right = plot.left + plot.width,
    bottom = plot.top + plot.height
  const textY = (line: number) => Math.max(plot.top + 12, Math.min(bottom - 5, line - 5))
  const labels: { axis: 'x' | 'y'; x: number; y: number; anchor: 'start' | 'end' }[] = []
  if (y !== null) labels.push({ axis: 'y', x: right - 4, y: textY(y), anchor: 'end' })
  if (x !== null) {
    const labelX = Math.max(plot.left + 4, Math.min(right - 4, x + 4))
    const horizontal = y ?? y50
    const collides =
      horizontal !== null &&
      Math.abs(labelX - (right - 4)) < 28 &&
      Math.abs(bottom - 5 - textY(horizontal)) < 18
    if (!collides)
      labels.push({ axis: 'x', x: labelX, y: bottom - 5, anchor: x > right - 20 ? 'end' : 'start' })
  }
  return labels
}
