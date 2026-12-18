import type { QueueRank, RankValue } from '@shared/shards/member-analysis/opponent-ranks'
import { expect, test } from 'vitest'

import {
  collapseUnchangedRuns,
  markerIndices,
  observationSeries,
  rankProgressCoordinate,
  rankProgressDomain,
  rankProgressTick
} from './observation-series'

const ranked = (
  tier: RankValue['tier'],
  division: RankValue['division'],
  leaguePoints: number | null
): QueueRank => ({
  status: 'ranked',
  rank: { tier, division, leaguePoints }
})

test('promotion uses stable rank progress without pretending to measure LP earned', () => {
  expect(rankProgressCoordinate(ranked('BRONZE', 'I', 99).rank!)).toBe(799)
  expect(rankProgressCoordinate(ranked('SILVER', 'IV', 10).rank!)).toBe(810)
  expect(rankProgressCoordinate(ranked('BRONZE', 'I', 100).rank!)).toBe(800)
  expect(rankProgressTick(800)).toBe('白银 IV')
})

test('top tiers share actual LP, without invented tier offsets or a 100 LP ceiling', () => {
  for (const tier of ['MASTER', 'GRANDMASTER', 'CHALLENGER'] as const) {
    expect(rankProgressCoordinate({ tier, division: null, leaguePoints: 1420 })).toBe(4220)
    expect(rankProgressCoordinate({ tier, division: null, leaguePoints: 0 })).toBe(2800)
  }
})

test('missing and anomalous facts remain available, never clamped or converted to zero', () => {
  const original = [
    { fetchedAt: '2026-10-13T01:00:00Z', rank: ranked('GOLD', 'IV', 0) },
    { fetchedAt: '2026-10-13T02:00:00Z', rank: ranked('GOLD', 'IV', null) },
    { fetchedAt: '2026-10-13T03:00:00Z', rank: ranked('GOLD', 'IV', 120) },
    { fetchedAt: '2026-10-13T04:00:00Z', rank: { status: 'missing', rank: null } as QueueRank },
    { fetchedAt: '2026-10-13T05:00:00Z', rank: ranked('GOLD', 'IV', -1) }
  ]
  const points = observationSeries(original)
  expect(points.map((point) => point.y)).toEqual([1200, null, null, null, null])
  expect(points[2].observation).toBe(original[2])
  expect(points[4].observation).toBe(original[4])
})

test('uses actual observation time, preserves gaps, and determines a common all-member domain', () => {
  const one = observationSeries([
    { fetchedAt: '2026-10-13T03:00:00Z', rank: ranked('SILVER', 'IV', 10) },
    { fetchedAt: '2026-10-13T01:00:00Z', rank: ranked('BRONZE', 'I', 99) }
  ])
  const two = observationSeries([
    { fetchedAt: '2026-10-13T02:00:00Z', rank: ranked('MASTER', null, 1200) }
  ])
  expect(one.map((point) => point.x)).toEqual([
    Date.parse('2026-10-13T01:00:00Z'),
    Date.parse('2026-10-13T03:00:00Z')
  ])
  expect(rankProgressDomain([one, two])).toMatchObject({ min: 400, max: 4000 })
  expect(rankProgressDomain([])).toBeNull()
})

test('repeated unchanged observations keep only run endpoints, never bridging a missing fact', () => {
  const hour = (h: number) => `2026-10-13T${String(h).padStart(2, '0')}:00:00Z`
  const points = observationSeries([
    { fetchedAt: hour(1), rank: ranked('GOLD', 'IV', 20) },
    { fetchedAt: hour(2), rank: ranked('GOLD', 'IV', 20) },
    { fetchedAt: hour(3), rank: ranked('GOLD', 'IV', 20) },
    { fetchedAt: hour(4), rank: ranked('GOLD', 'IV', 20) },
    { fetchedAt: hour(5), rank: { status: 'missing', rank: null } as QueueRank },
    { fetchedAt: hour(6), rank: ranked('GOLD', 'IV', 20) },
    { fetchedAt: hour(7), rank: ranked('GOLD', 'IV', 40) },
    { fetchedAt: hour(8), rank: ranked('MASTER', null, 40) },
    { fetchedAt: hour(9), rank: ranked('GRANDMASTER', null, 40) },
    { fetchedAt: hour(10), rank: ranked('GRANDMASTER', null, 40) },
    { fetchedAt: hour(11), rank: ranked('GRANDMASTER', null, 40) }
  ])
  const kept = collapseUnchangedRuns(points)
  expect(kept.map((point) => new Date(point.x).getUTCHours())).toEqual([1, 4, 5, 6, 7, 8, 9, 11])
  expect(kept.map((point) => point.y)).toEqual([1220, 1220, null, 1220, 1240, 2840, 2840, 2840])
  expect(kept[0].observation).toBe(points[0].observation)
  expect(collapseUnchangedRuns([])).toEqual([])
})

test('markers keep the latest and unconnected points and never stack within the pixel gap', () => {
  const project = (point: { x: number; y: number }) => [point.x, point.y] as const
  const points = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 8, y: 3 },
    { x: 40, y: 0 },
    { x: 60, y: Number.NaN },
    { x: 70, y: 5 },
    { x: 80, y: Number.NaN },
    { x: 90, y: 0 },
    { x: 92, y: 1 }
  ]
  expect([...markerIndices(points, project, Infinity)].sort((a, b) => a - b)).toEqual([5, 8])
  expect([...markerIndices(points, project, 18)].sort((a, b) => a - b)).toEqual([2, 3, 5, 8])
  expect(markerIndices([{ x: 0, y: Number.NaN }], project, 18).size).toBe(0)
})
