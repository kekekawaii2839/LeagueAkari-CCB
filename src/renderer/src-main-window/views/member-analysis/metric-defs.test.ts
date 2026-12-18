import { expect, test } from 'vitest'

import { formatAxisTick, formatDecimal, formatMetric } from './metric-defs'

test('time formatting carries rounded seconds into minutes', () => {
  expect(formatMetric(59.6, 'time')).toBe('1:00')
  expect(formatMetric(119.6, 'time')).toBe('2:00')
  expect(formatMetric(61, 'time')).toBe('1:01')
  expect(formatMetric(null, 'time')).toBe('—')
})

test('gold differences are whole gold with grouping, a sign, U+2212 and a bare zero', () => {
  expect(formatMetric(1580.4, 'goldDiff')).toBe('+1,580')
  expect(formatMetric(-1234567, 'goldDiff')).toBe('−1,234,567')
  expect(formatMetric(160, 'goldDiff')).toBe('+160')
  expect(formatMetric(66.67, 'goldDiff')).toBe('+67')
  expect(formatMetric(0, 'goldDiff')).toBe('0')
  // Rounding to zero never reads as a signed zero.
  expect(formatMetric(-0.4, 'goldDiff')).toBe('0')
  expect(formatMetric(null, 'goldDiff')).toBe('—')
  expect(formatMetric(Number.NaN, 'goldDiff')).toBe('—')
})

test('axis ticks use U+2212, no plus sign, and whole grouped gold', () => {
  expect(formatAxisTick(-250, '-250')).toBe('−250')
  expect(formatAxisTick(-0.5, '-0.50')).toBe('−0.50')
  expect(formatAxisTick(-1.33, '-1.33')).toBe('−1.33')
  expect(formatAxisTick(250, '250')).toBe('250')
  expect(formatAxisTick(25, '25.0%')).toBe('25.0%')
  expect(formatAxisTick(-1500, '-1500', 'goldDiff')).toBe('−1,500')
  expect(formatAxisTick(3000, '3000', 'goldDiff')).toBe('3,000')
  expect(formatAxisTick(-0.2, '-0', 'goldDiff')).toBe('0')
  expect(formatAxisTick(30, '30', 'minutes')).toBe('30:00')
})

test('an exact zero is a bare 0 in every format; a % stays with it and negatives use U+2212', () => {
  expect(formatMetric(0)).toBe('0')
  expect(formatMetric(0, 'pct')).toBe('0%')
  expect(formatMetric(0, 'pp')).toBe('0')
  expect(formatMetric(0, 'int')).toBe('0')
  expect(formatMetric(0.5, 'pct')).toBe('50.0%')
  expect(formatMetric(3.256)).toBe('3.26')
  expect(formatMetric(-15)).toBe('−15.00')
  expect(formatMetric(-0.031, 'pp')).toBe('−3.1')
  expect(formatDecimal(0, 3)).toBe('0')
  expect(formatDecimal(0.1234, 3)).toBe('0.123')
  expect(formatDecimal(-0.5, 1)).toBe('−0.5')
  expect(formatDecimal(undefined, 1)).toBe('—')
  expect(formatDecimal(50, 1, '%')).toBe('50.0%')
})

test('match durations held in minutes read 分:秒', () => {
  expect(formatMetric(30, 'minutes')).toBe('30:00')
  expect(formatMetric(31.8667, 'minutes')).toBe('31:52')
  expect(formatMetric(null, 'minutes')).toBe('—')
})
