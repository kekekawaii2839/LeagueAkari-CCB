import { formatMetric } from '../metric-defs'
import { formatSigned } from '../visualization'
import { metricById } from './catalog'

/**
 * A metric's value in its one site-wide format (design-spec §4.7): differences carry + or −,
 * decimals keep two places (whole numbers from 100 on), times read 分:秒, and no unit suffix.
 */
export function formatMetricValue(id: string, value: unknown) {
  const metric = metricById(id)
  if (!metric) return formatMetric(value)
  const signed = metric.direction === 'zero'
  const number = typeof value === 'number' && Number.isFinite(value) ? value : null
  if (signed && metric.format === 'num')
    return signedText(number, number !== null && Math.abs(number) >= 100 ? 0 : 2)
  if (signed && metric.format === 'pp') return signedText(number === null ? null : number * 100, 1)
  const text = formatMetric(value, metric.format)
  // Only a value still above zero once rounded gets the `+`: 0.4 s reads 0:00, not +0:00.
  if (metric.plusSign && number !== null && text !== formatMetric(0, metric.format) && number > 0)
    return `+${text}`
  return text
}

/** Round before signing: a value that rounds to zero reads "0", never "+0.00" or "−0.0". */
function signedText(value: number | null, digits: number) {
  if (value === null) return formatSigned(null, digits)
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return formatSigned(rounded === 0 ? 0 : rounded, digits)
}

/** Differences sit around zero: a zero line, bars from zero, and the own team's colour. */
export const metricSigned = (id: string) => metricById(id)?.direction === 'zero'
