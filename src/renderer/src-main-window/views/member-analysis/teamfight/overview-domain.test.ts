import type {
  TeamfightOverviewMatch,
  TeamfightOverviewWave
} from '@shared/shards/member-analysis/teamfight'
import { describe, expect, test } from 'vitest'

import {
  TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS,
  type TeamfightOverviewEntry,
  type TeamfightOverviewFilters,
  availableTeamfightGroups,
  buildTeamfightOverview,
  defaultTeamfightGroup,
  teamfightOverviewMatchIds
} from './overview-domain'

type Game = Parameters<typeof buildTeamfightOverview>[0][number]
type Player = Game['players'][number]

const game = (gameId: number, props: Partial<Omit<Game, 'gameId'>> = {}): Game => ({
  gameId,
  side: 'Blue',
  duration: 1800,
  players: [],
  ...props
})
const player = (
  name: string,
  role: Player['role'],
  champion: string,
  participantId?: number
): Player => ({ player: name, role, champion, participantId })
const wave = (props: Partial<TeamfightOverviewWave> = {}): TeamfightOverviewWave => ({
  startMs: 800_000,
  zone: 'mid',
  participantIds: [1, 3, 6, 7, 8],
  blueKills: 2,
  redKills: 1,
  unattributedKills: 0,
  resources: [],
  ...props
})
const ready = (
  waves: TeamfightOverviewWave[] = [],
  skippedKillEvents = 0
): TeamfightOverviewMatch => ({
  status: 'ready',
  blueParticipantIds: [1, 2, 3, 4, 5],
  redParticipantIds: [6, 7, 8, 9, 10],
  skippedKillEvents,
  waves
})
function getOverview(
  games: Game[],
  entries: [number, TeamfightOverviewEntry][],
  changes: Partial<TeamfightOverviewFilters> = {},
  order?: string[]
) {
  return buildTeamfightOverview(
    games,
    new Map(entries),
    { ...TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS, ...changes },
    order
  )
}

describe('teamfight overview', () => {
  test('partitions the same matches without duplicating waves and uses eligible timed denominators', () => {
    const games = [
      game(1),
      game(2, { side: 'Red', duration: 1560 }),
      game(3, { duration: 600 }),
      game(4),
      game(5, { duration: 1200 }),
      game(6)
    ]
    const entries: [number, TeamfightOverviewEntry][] = [
      [
        1,
        ready(
          [
            wave({ startMs: 899_999, zone: 'top-side' }),
            wave({ startMs: 900_000, blueKills: 2, redKills: 2 }),
            wave({ startMs: 1_500_000, zone: 'bottom-side', unattributedKills: 1 })
          ],
          1
        )
      ],
      [2, ready([wave({ startMs: 1_499_999, zone: 'mid', blueKills: 4, redKills: 2 })])],
      [3, ready()],
      [4, { status: 'unavailable', reason: 'timeline-missing' }],
      [5, { status: 'error' }]
    ]
    const { coverage, rows } = getOverview(games, entries, { group: 'role' })
    expect(coverage).toEqual({
      total: 6,
      ready: 3,
      pending: 1,
      unavailable: 1,
      errors: 1,
      partial: 1,
      identityUnknown: 0,
      waves: 4
    })
    expect(rows).toMatchObject([
      { key: 'early', totalGames: 6, denominatorGames: 3, waves: 1, wavesPerGame: 1 / 3, ahead: 1 },
      {
        key: 'middle',
        totalGames: 5,
        denominatorGames: 2,
        waves: 2,
        even: 1,
        behind: 1,
        averageKillDiff: -1
      },
      {
        key: 'late',
        totalGames: 4,
        denominatorGames: 2,
        waves: 1,
        unknownKills: 1,
        averageKillDiff: null
      }
    ])
    const regional = getOverview(games, entries, { group: 'zone' })
    expect(
      regional.rows.map(({ key, waves, denominatorGames }) => [key, waves, denominatorGames])
    ).toEqual([
      ['top-side', 1, 3],
      ['mid', 2, 3],
      ['bottom-side', 1, 3]
    ])
    expect(rows.reduce((sum, row) => sum + row.waves, 0)).toBe(coverage.waves)
    expect(regional.rows.reduce((sum, row) => sum + row.waves, 0)).toBe(coverage.waves)
  })

  test('switches between single-member roles, the same role among members, and heroes', () => {
    const games = [
      game(10, { players: [player('A', 'JUNGLE', 'Vi'), player('B', 'TOP', 'Garen')] }),
      game(11, { players: [player('B', 'JUNGLE', 'Wukong'), player('A', 'TOP', 'Garen')] }),
      game(12, { players: [player('A', 'JUNGLE', 'LeeSin'), player('B', 'TOP', 'Garen')] })
    ]
    const entries: [number, TeamfightOverviewEntry][] = [
      [10, ready([wave()])],
      [11, ready([wave()])],
      [12, ready()]
    ]
    const sets: [Partial<TeamfightOverviewFilters>, [string, number, number][]][] = [
      [
        { member: 'A', group: 'role' },
        [
          ['TOP', 1, 1],
          ['JUNGLE', 2, 1]
        ]
      ],
      [
        { role: 'JUNGLE', group: 'member' },
        [
          ['B', 1, 1],
          ['A', 2, 1]
        ]
      ],
      [
        { member: 'A', role: 'JUNGLE', group: 'champion' },
        [
          ['LeeSin', 1, 0],
          ['Vi', 1, 1]
        ]
      ]
    ]
    for (const [filters, expected] of sets) {
      const { rows, coverage } = getOverview(games, entries, filters, ['B', 'A'])
      expect(rows.map(({ key, totalGames, waves }) => [key, totalGames, waves])).toEqual(expected)
      expect(rows.reduce((sum, row) => sum + row.waves, 0)).toBe(coverage.waves)
    }
    expect(defaultTeamfightGroup('all', 'all')).toBe('time')
    expect(availableTeamfightGroups('all', 'all')).toEqual(['time', 'zone'])
    expect(availableTeamfightGroups('A', 'all')).toContain('champion')
    expect(availableTeamfightGroups('all', 'JUNGLE')).not.toContain('role')
  })

  test('requires one exact known allied participant ID for involvement scope', () => {
    const games = [
      game(1, { players: [player('A', 'JUNGLE', 'Vi', 1)] }),
      game(2, { side: 'Red', players: [player('A', 'JUNGLE', 'Vi', 1)] }),
      game(3, { players: [player('A', 'JUNGLE', 'Vi')] }),
      game(4, { side: 'Red', players: [player('A', 'JUNGLE', 'Vi', 8)] }),
      game(5, { players: [player('A', 'JUNGLE', 'Vi', 1), player('B', 'TOP', 'Garen', 1)] }),
      game(6, { players: [player('A', 'JUNGLE', 'Vi', 1), player('A', 'JUNGLE', 'Vi', 2)] })
    ]
    const entries: [number, TeamfightOverviewEntry][] = [
      [1, ready([wave(), wave({ participantIds: [2, 3, 6, 7, 8] })])],
      [2, ready([wave()])],
      [3, ready([wave()])],
      [4, ready()],
      [5, ready([wave()])],
      [6, ready([wave()])]
    ]
    const { coverage, rows } = getOverview(games, entries, {
      member: 'A',
      role: 'JUNGLE',
      scope: 'involved',
      group: 'champion'
    })
    expect(coverage).toMatchObject({
      total: 6,
      ready: 5,
      unavailable: 1,
      identityUnknown: 3,
      waves: 1
    })
    expect(rows).toMatchObject([
      {
        key: 'Vi',
        totalGames: 5,
        readyGames: 5,
        denominatorGames: 2,
        identityUnknown: 3,
        waves: 1,
        wavesPerGame: 0.5
      }
    ])
    expect(getOverview(games, entries, { member: 'A', role: 'JUNGLE' }).coverage).toMatchObject({
      ready: 5,
      identityUnknown: 0,
      waves: 5
    })
  })

  test('does not combine ambiguous match IDs or substitute missing data with observed zero', () => {
    const games = [game(2), game(1), game(3), game(2, { side: 'Red' }), game(0)]
    expect(teamfightOverviewMatchIds(games)).toEqual([1, 3])
    const { coverage, rows } = getOverview(games, [
      [2, ready([wave()])],
      [1, ready()]
    ])
    expect(coverage).toMatchObject({ total: 4, ready: 1, unavailable: 2, pending: 1, waves: 0 })
    expect(rows[0]).toMatchObject({ denominatorGames: 1, wavesPerGame: 0, averageKillDiff: null })
    const waiting = getOverview([game(1)], [])
    expect(waiting.rows[0]).toMatchObject({ pending: 1, denominatorGames: 0, wavesPerGame: null })
  })

  test('lists every counted wave once under its row, newest match first, from the row team’s side', () => {
    const games = [
      game(1, { timestamp: 100, date: '2026-12-01', win: true }),
      game(2, { side: 'Red', timestamp: 200, date: '2026-12-02', win: false }),
      game(3)
    ]
    const entries: [number, TeamfightOverviewEntry][] = [
      [
        1,
        ready([
          wave({ startMs: 905_000, participantIds: [1, 2, 3, 6, 7] }),
          wave({
            startMs: 960_000,
            unattributedKills: 1,
            resources: [{ timestampMs: 990_000, kind: 'baron', team: 100 }]
          })
        ])
      ],
      [
        2,
        ready([
          wave({
            startMs: 950_000,
            blueKills: 3,
            redKills: 1,
            resources: [{ timestampMs: 962_000, kind: 'tower', team: 100 }]
          })
        ])
      ],
      [3, ready([wave({ startMs: 100_000 })])]
    ]
    const { rows } = getOverview(games, entries)
    const middle = rows.find((row) => row.key === 'middle')!
    expect(middle.fights.map(({ gameId, startMs }) => [gameId, startMs])).toEqual([
      [2, 950_000],
      [1, 905_000],
      [1, 960_000]
    ])
    expect(middle.fights[0]).toMatchObject({
      date: '2026-12-02',
      win: false,
      side: 'Red',
      ownParticipants: 3,
      enemyParticipants: 2,
      ownKills: 1,
      enemyKills: 3,
      trade: 'behind',
      resource: { owner: 'enemy', kind: 'tower', timestampMs: 962_000 }
    })
    expect(middle.fights[1]).toMatchObject({
      ownParticipants: 3,
      enemyParticipants: 2,
      trade: 'ahead',
      resource: { owner: 'none' }
    })
    expect(middle.fights[2]).toMatchObject({ trade: 'unknown', resource: { owner: 'own' } })
    // Callers that pass only identity fields keep an explicit absent date and result.
    expect(rows.find((row) => row.key === 'early')!.fights).toEqual([
      expect.objectContaining({ gameId: 3, timestamp: null, date: null, win: null })
    ])
    for (const group of ['time', 'zone'] as const)
      for (const row of getOverview(games, entries, { group }).rows)
        expect(row.fights).toHaveLength(row.waves)
    expect(
      getOverview(games, entries, { resource: 'dragon' })
        .rows.flatMap((row) => row.fights)
        .every((fight) => fight.resource.owner === 'none')
    ).toBe(true)
  })

  test('selects first matching post-fight resource and keeps unknown result distinct', () => {
    const entries: [number, TeamfightOverviewEntry][] = [
      [
        1,
        ready([
          wave({
            resources: [
              { timestampMs: 810_000, kind: 'dragon', team: 200 },
              { timestampMs: 805_000, kind: 'tower', team: 100 }
            ]
          }),
          wave({ resources: [{ timestampMs: 807_000, kind: 'dragon', team: null }] }),
          wave({
            resources: [
              { timestampMs: 804_000, kind: 'dragon', team: 100 },
              { timestampMs: 804_000, kind: 'tower', team: 200 }
            ]
          }),
          wave({
            resources: [
              { timestampMs: 804_000, kind: 'herald', team: 200 },
              { timestampMs: 804_000, kind: 'tower', team: 200 },
              { timestampMs: 805_000, kind: 'baron', team: 100 }
            ]
          }),
          wave()
        ])
      ]
    ]
    expect(getOverview([game(1)], entries).rows[0]).toMatchObject({
      waves: 5,
      ownResources: { tower: 1 },
      enemyResources: { unclassified: 1 },
      noResource: 1,
      unknownResource: 2
    })
    expect(
      getOverview([game(1, { side: 'Red' })], entries, { resource: 'dragon' }).rows[0]
    ).toMatchObject({
      waves: 5,
      ownResources: { dragon: 1 },
      enemyResources: { dragon: 1 },
      noResource: 2,
      unknownResource: 1
    })
    expect(getOverview([game(1)], entries, { resource: 'herald' }).rows[0]).toMatchObject({
      waves: 5,
      ownResources: {},
      enemyResources: { herald: 1 },
      noResource: 4,
      unknownResource: 0
    })
  })
})
