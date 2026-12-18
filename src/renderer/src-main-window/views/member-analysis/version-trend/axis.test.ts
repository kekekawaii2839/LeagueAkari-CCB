import { expect, test } from 'vitest'

import { trendAxisExtent, trendValueInRange, trendValueRange } from './axis'
import { trendMetrics } from './domain'

const metric = (key: string) => trendMetrics.find((metric) => metric.key === key)!

test('every registered trend keeps a non-degenerate axis inside its semantic limits', () => {
  for (const item of trendMetrics) {
    const legal = trendValueRange(item)
    const low = Number.isFinite(legal.min) ? legal.min : -400
    const high = Number.isFinite(legal.max) ? legal.max : 1500
    const { min, max } = trendAxisExtent(item, [low, high, null])
    expect(min, item.key).toBeGreaterThanOrEqual(legal.min)
    expect(max, item.key).toBeLessThanOrEqual(legal.max)
    expect(min, item.key).toBeLessThanOrEqual(low)
    expect(max, item.key).toBeGreaterThanOrEqual(high)
    expect(max, item.key).toBeGreaterThan(min)
  }
})

test.each([
  'player:kp',
  'player:takenShare',
  'jungle:redStartRate',
  'jungle:ownStartRate',
  'jungle:topZoneRate',
  'team:highCostDeathRate',
  'squad:killConversionRate'
])('%s cannot show percentages above 100 or below 0', (key) => {
  const selected = metric(key)
  const legal = trendValueRange(selected)
  expect(legal).toEqual({ min: 0, max: 1 })
  expect(trendAxisExtent(selected, [0, 1])).toEqual({ min: 0, max: 1 })
  expect(trendValueInRange(-0.01, legal)).toBe(false)
  expect(trendValueInRange(1.01, legal)).toBe(false)
})

test('percent-formatted damage conversion is a ratio of shares and can exceed 100%', () => {
  const selected = metric('player:damageConversion')
  expect(trendValueInRange(1.4, trendValueRange(selected))).toBe(true)
  expect(trendAxisExtent(selected, [0.9, 1.4]).max).toBeGreaterThanOrEqual(1.4)
})

test('bounded signed values keep zero, but do not pad past their actual windows', () => {
  expect(trendAxisExtent(metric('player:counter'), [-0.5, 0.5])).toEqual({ min: -0.5, max: 0.5 })
  for (const key of ['team:tradeDelaySec', 'squad:tradeDelaySec'])
    expect(trendAxisExtent(metric(key), [-30, 90])).toEqual({ min: -30, max: 90 })
  const difference = trendAxisExtent(metric('squad:gold20'), [-2500, 2500])
  expect(difference.min).toBeLessThan(-2500)
  expect(difference.max).toBeGreaterThan(2500)
})

test('missing or invalid data does not drive the axis; flat and zero samples remain displayable', () => {
  const selected = metric('squad:crossMapTradeRate')
  expect(trendAxisExtent(selected, [null, -1, 1.5])).toEqual({ min: 0, max: 1 })
  expect(trendAxisExtent(selected, [0, null])).toEqual({ min: 0, max: 0.1 })
  expect(trendAxisExtent(selected, [1, 1, null])).toEqual({ min: 0.975, max: 1 })
})
