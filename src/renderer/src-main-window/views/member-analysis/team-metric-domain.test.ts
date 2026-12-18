import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { expect, test } from 'vitest'

import {
  aggregateTeamMetric,
  teamMetricByKey,
  teamMetricKnown,
  teamObjectiveValue
} from './team-metric-domain'

type Jungle = Partial<NonNullable<MemberAnalysisGame['jungle']>>
// Typed by the contract, so a renamed team key fails here as well as in the worker tests.
type TeamMetrics = Partial<NonNullable<MemberAnalysisGame['teamMetrics']>>
const game = (teamMetrics: TeamMetrics | undefined, jungle: Jungle | null = null) =>
  ({
    side: 'Blue',
    win: true,
    duration: 1800,
    players: [],
    eventDecision: null,
    jungle,
    teamMetrics
  }) as unknown as MemberAnalysisGame

test('team objective control needs no configured jungler when the team record has it', () => {
  const games = [
    game({ firstDragon: true, voidgrubs: 3, heralds: 1 }),
    game({ firstDragon: false, voidgrubs: 0, heralds: 0 }),
    // No team took a dragon: the first-dragon rate leaves this game out; the counts keep it.
    game({ firstDragon: null, voidgrubs: 6, heralds: 0 })
  ]
  for (const [key, value, samples] of [
    ['firstDragonRate', 0.5, 2],
    ['voidgrubsPG', 3, 3],
    ['heraldsPG', 1 / 3, 3]
  ] as const) {
    const metric = teamMetricByKey.get(key)!
    const valid = games.filter((item) => teamMetricKnown(item, metric))
    expect(valid).toHaveLength(samples)
    expect(aggregateTeamMetric(valid, metric).value).toBeCloseTo(value)
  }
})

test('the team record wins over the jungler record, which still serves older results', () => {
  const jungle = { gotFirstDragon: false, voidgrubs: 6, heralds: 0 }
  const current = game({ firstDragon: true, voidgrubs: 2, heralds: 1 }, jungle)
  expect(teamObjectiveValue(current, 'firstDragonRate')).toBe(1)
  expect(teamObjectiveValue(current, 'voidgrubsPG')).toBe(2)
  expect(teamObjectiveValue(current, 'heraldsPG')).toBe(1)
  // Published before the worker derived the team keys.
  expect(teamObjectiveValue(game({ totalKills: 10 }, jungle), 'voidgrubsPG')).toBe(6)
  expect(teamObjectiveValue(game(undefined, jungle), 'firstDragonRate')).toBe(0)
  // Neither record: unknown, never zero.
  expect(teamObjectiveValue(game({ totalKills: 10 }), 'heraldsPG')).toBeNull()
})
