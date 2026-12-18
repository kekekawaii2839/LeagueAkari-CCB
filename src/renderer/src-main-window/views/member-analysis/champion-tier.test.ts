import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { describe, expect, it } from 'vitest'

import { aggregateRoles, selectMemberAnalysisSample } from './analytics'
import {
  aggregateChampionDetail,
  aggregateChampionMembers,
  aggregateChampionTiers
} from './champion-tier'

function game(
  id: number,
  win = true,
  bans: MemberAnalysisGame['bans'] = { own: [1], enemy: [1, 2] }
) {
  return {
    gameId: id,
    win,
    bans,
    players: [
      { champion: 'Alpha', role: 'TOP' },
      { champion: 'Beta', role: 'MIDDLE' }
    ]
  } as unknown as MemberAnalysisGame
}
const ids: Record<string, number> = { Alpha: 1, Beta: 2 }
const resolve = (name: string) => ids[name] ?? null

describe('local champion tiers', () => {
  function population(wins: number[], role = 'TOP', offset = 0) {
    return wins.flatMap((count, hero) =>
      Array.from({ length: 20 }, (_, index) => ({
        ...game(offset * 20 + hero * 20 + index, index < count, { own: [], enemy: [] }),
        players: [{ champion: `Hero${offset + hero + 1}`, role }]
      }))
    ) as MemberAnalysisGame[]
  }
  const populationId = (name: string) => Number(name.replace('Hero', '')) || null

  it('uses raw win rate and logarithmic pick rate independently of legacy bans', () => {
    const data = Array.from({ length: 100 }, (_, index) => ({
      ...game(index, index < 6 || (index >= 10 && index < 54), { own: [], enemy: [] }),
      players: [{ champion: index < 10 ? 'Alpha' : 'Beta', role: 'TOP' }]
    })) as MemberAnalysisGame[]
    const result = aggregateChampionTiers(data, 'TOP', resolve)
    expect(result.baseWinRate).toBe(0.5)
    expect(result.rows[0]).toMatchObject({
      champion: 'Alpha',
      key: 'TOP:Alpha',
      role: 'TOP',
      games: 10,
      wins: 6,
      tier: 2
    })
    expect(result.rows[0].score).toBeCloseTo(60 + 1.9 * Math.log(0.1))
    expect(result.rows[0].zScore).toBeCloseTo(1)
    expect(result.rows[1].score).toBeCloseTo(100 * (44 / 90) + 1.9 * Math.log(0.9))
    expect(result.rows[1].tier).toBe(5)
    const banned = data.map((row) => ({ ...row, bans: { own: [1], enemy: [] } }))
    const missing = data.map((row) => ({ ...row, bans: undefined }))
    expect(aggregateChampionTiers(banned, 'TOP', resolve)).toEqual(result)
    expect(aggregateChampionTiers(missing, 'TOP', resolve)).toEqual(result)
  })

  it('leaves zero variation and a sole eligible champion ungraded rather than forcing tiers', () => {
    for (const count of [1, 2, 5, 21]) {
      const data = population(Array(count).fill(10))
      const result = aggregateChampionTiers(data, 'TOP', populationId)
      expect(result.rows).toHaveLength(count)
      expect(
        result.rows.every(
          (row) =>
            row.tier === null &&
            row.zScore === null &&
            row.unratedReason === 'no-variation' &&
            row.score !== null
        )
      ).toBe(true)
      expect(aggregateChampionTiers([...data].reverse(), 'TOP', populationId)).toEqual(result)
    }
  })

  it('promotes only a separated top outlier to OP without forcing any other tier to exist', () => {
    const result = aggregateChampionTiers(population([20, 10, 10, 10, 10]), 'TOP', populationId)
    expect(result.rows[0]).toMatchObject({ champion: 'Hero1', tier: 0, zScore: 2 })
    expect(result.rows.slice(1).map((row) => row.tier)).toEqual([4, 4, 4, 4])
    for (const row of result.rows.slice(1)) expect(row.zScore).toBeCloseTo(-0.5)
    const tiedTop = aggregateChampionTiers(
      population([20, 20, 10, 10, 10, 10, 10]),
      'TOP',
      populationId
    )
    expect(tiedTop.rows[0].tier).toBe(tiedTop.rows[1].tier)
    expect(tiedTop.rows.every((row) => row.tier !== 0)).toBe(true)
  })

  it('preserves same-score ties, population z-scale and deterministic input order', () => {
    const data = population([20, 18, 16, 14, 12, 10, 8, 6, 4, 2, 0])
    const result = aggregateChampionTiers(data, 'TOP', populationId)
    expect(new Set(result.rows.map((row) => row.tier))).toEqual(new Set([1, 2, 3, 4, 5]))
    expect(result.rows.reduce((sum, row) => sum + row.zScore!, 0)).toBeCloseTo(0)
    expect(
      result.rows.reduce((sum, row) => sum + row.zScore! ** 2, 0) / result.rows.length
    ).toBeCloseTo(1)
    expect(aggregateChampionTiers([...data].reverse(), 'TOP', populationId).rows).toEqual(
      result.rows
    )
  })

  it('all roles merges independent role rows, preserving a champion in multiple roles', () => {
    const top = population([20, 10, 10, 10, 10])
    const mid = population([0, 10, 10, 10, 10], 'MIDDLE', 5).map((row) => ({
      ...row,
      players: row.players.map((p) => ({
        ...p,
        champion: `Hero${Number(p.champion.replace('Hero', '')) - 5}`
      }))
    }))
    const data = [...top, ...mid]
    const result = aggregateChampionTiers(data, 'all', populationId)
    expect(result.games).toBe(200)
    expect(result.rows).toHaveLength(10)
    expect(new Set(result.rows.map((row) => row.key)).size).toBe(10)
    expect(result.rows.find((row) => row.key === 'TOP:Hero1')?.tier).toBe(0)
    expect(result.rows.find((row) => row.key === 'MIDDLE:Hero1')?.tier).toBe(5)
    for (const role of ['TOP', 'MIDDLE']) {
      expect(
        result.rows.filter((row) => row.role === role).sort((a, b) => a.key.localeCompare(b.key))
      ).toEqual(
        aggregateChampionTiers(data, role, populationId).rows.sort((a, b) =>
          a.key.localeCompare(b.key)
        )
      )
    }
  })

  it('low sample and unknown identities never change the eligible score population', () => {
    const data = population([20, 10, 10, 10, 10])
    const extra = population([10], 'TOP', 5).slice(0, 4)
    const unknown = population([10], 'TOP', 6)
    const result = aggregateChampionTiers([...data, ...extra, ...unknown], 'TOP', (name) =>
      name === 'Hero7' ? null : populationId(name)
    )
    const baseline = aggregateChampionTiers(data, 'TOP', populationId)
    for (const row of result.rows.filter((row) => row.tier !== null)) {
      const original = baseline.rows.find((candidate) => candidate.champion === row.champion)!
      expect(row.tier).toBe(original.tier)
      expect(row.zScore).toBeCloseTo(original.zScore!)
    }
    expect(result.rows.find((row) => row.champion === 'Hero6')).toMatchObject({
      score: null,
      tier: null,
      unratedReason: 'low-sample'
    })
    expect(result.rows.find((row) => row.champion === 'Hero7')).toMatchObject({
      score: null,
      tier: null,
      unratedReason: 'unknown-champion'
    })
  })

  it('applies the patch inside the recent window and recomputes scores and eligibility', () => {
    const old = population([20, 16, 12, 8, 4]).map((row, index) => ({
      ...row,
      patch: '16.20',
      timestamp: 1000 + (index % 20) * 5 + Math.floor(index / 20),
      duration: 1800,
      date: '2026-10-01'
    }))
    const latest = population([20, 10, 10], 'TOP', 100).map((row, index) => ({
      ...row,
      patch: '16.21',
      timestamp: 2000 + index,
      duration: 1800,
      date: '2026-10-20',
      bans: { own: [1], enemy: [] }
    }))
    const filters = {
      patch: '16.20',
      outcome: 'all' as const,
      participant: 'all',
      matchRole: 'all' as const,
      champion: 'all',
      query: '',
      dateFrom: '',
      dateTo: '',
      durationMin: null,
      durationMax: null
    }
    // Newer 16.21 matches fill the recent 50; the patch filter cannot pull older matches in.
    expect(selectMemberAnalysisSample([...old, ...latest], filters, 'all', 50).sample).toEqual([])
    const selected = selectMemberAnalysisSample([...old, ...latest], filters, 'all', 110).sample
    expect(selected).toHaveLength(50)
    expect(selected.every((row) => row.patch === '16.20')).toBe(true)
    const result = aggregateChampionTiers(selected, 'TOP', populationId)
    expect(result.games).toBe(50)
    expect(result.rows).toHaveLength(5)
    expect(result.rows.every((row) => row.games === 10)).toBe(true)
    const empty = selectMemberAnalysisSample(
      [...old, ...latest],
      { ...filters, patch: '16.19' },
      'all',
      50
    ).sample
    expect(aggregateChampionTiers(empty, 'all', populationId).rows).toEqual([])
  })

  it('sorts valid negative scores before unavailable rows', () => {
    const data = population([0, 0, 1])
    const low = population([20], 'TOP', 3).slice(0, 4)
    const rows = aggregateChampionTiers([...data, ...low], 'TOP', populationId).rows
    expect(rows.slice(0, 3).every((row) => row.score !== null)).toBe(true)
    expect(rows.some((row) => row.score !== null && row.score < 0)).toBe(true)
    expect(rows.at(-1)).toMatchObject({ champion: 'Hero4', score: null })
  })

  const none = { value: null, validGames: 0 }
  it('counts champion appearances per member, deduplicates matches/players, filters roles, and follows configured order', () => {
    const first = {
      ...game(1),
      players: [
        { player: 'A#TESTONLY', champion: 'Alpha', role: 'TOP' },
        { player: 'A#TESTONLY', champion: 'Alpha', role: 'TOP' },
        { player: 'B#TESTONLY', champion: 'Alpha', role: 'MIDDLE' }
      ]
    } as MemberAnalysisGame
    const second = {
      ...game(2, false),
      players: [
        { player: 'A#TESTONLY', champion: 'Alpha', role: 'MIDDLE' },
        { player: 'B#TESTONLY', champion: 'Beta', role: 'TOP' }
      ]
    } as MemberAnalysisGame
    expect(
      aggregateChampionMembers([first, first, second], 'Alpha', 'all', [
        { gameName: 'B', tagLine: 'TESTONLY' },
        { gameName: 'A', tagLine: 'TESTONLY' }
      ])
    ).toEqual([
      { player: 'B#TESTONLY', games: 1, wins: 1, losses: 0, winRate: 1, kda: none, gd15: none },
      { player: 'A#TESTONLY', games: 2, wins: 1, losses: 1, winRate: 0.5, kda: none, gd15: none }
    ])
    expect(aggregateChampionMembers([first, second], 'Alpha', 'TOP')).toEqual([
      { player: 'A#TESTONLY', games: 1, wins: 1, losses: 0, winRate: 1, kda: none, gd15: none }
    ])
    expect(aggregateChampionMembers([first, second], 'Missing', 'all')).toEqual([])
    expect(aggregateChampionMembers([game(3)], 'Alpha', 'all')).toEqual([])
  })
  it('uses own-team incidence, deduplicates input matches, and keeps exact raw rates', () => {
    const result = aggregateChampionTiers([game(1), game(1), game(2, false)], 'all', resolve)
    expect(result.games).toBe(2)
    expect(result.rows).toHaveLength(2)
    expect(result.rows[0]).toMatchObject({
      games: 2,
      wins: 1,
      winRate: 0.5,
      pickRate: 1,
      tier: null
    })
    expect(result.rows.reduce((sum, row) => sum + row.pickRate, 0)).toBe(2)
  })
  it('restricts champion picks by role', () => {
    const result = aggregateChampionTiers([game(1), game(2)], 'TOP', resolve)
    expect(result.rows.map((row) => row.champion)).toEqual(['Alpha'])
    expect(aggregateChampionTiers([game(1)], 'JUNGLE', resolve).rows).toEqual([])
  })
  it('keeps minimum samples and does not invent a tier without score variation', () => {
    const data = Array.from({ length: 10 }, (_, index) =>
      game(index, index < 6, { own: [], enemy: [] })
    )
    const result = aggregateChampionTiers(data, 'TOP', resolve)
    expect(result.rows[0]).toMatchObject({
      winRate: 0.6,
      pickRate: 1,
      score: 60,
      tier: null,
      unratedReason: 'no-variation'
    })
    expect(aggregateChampionTiers(data.slice(0, 4), 'TOP', resolve).rows[0].tier).toBeNull()
  })
})

describe('champion detail', () => {
  const row = (
    values: Partial<MemberAnalysisPlayerGame> & Pick<MemberAnalysisPlayerGame, 'player'>
  ): MemberAnalysisPlayerGame =>
    ({
      role: 'JUNGLE',
      champion: 'Alpha',
      minutes: 30,
      kills: null,
      deaths: null,
      assists: null,
      teamKills: null,
      teamDeaths: null,
      damage: null,
      damageShare: null,
      gold: null,
      goldShare: null,
      cs: null,
      vision: null,
      wardsPlaced: null,
      wardsKilled: null,
      controlWards: null,
      damageTaken: null,
      takenShare: null,
      damageMitigated: null,
      objectiveDamage: null,
      turretDamage: null,
      healTeammates: null,
      shieldTeammates: null,
      ccSeconds: null,
      soloKills: null,
      fbPart: null,
      ftPart: null,
      kp: null,
      gd10: null,
      gd15: null,
      csd15: null,
      xpd15: null,
      damageDiff15: null,
      soloDiff15: null,
      counter: null,
      ...values
    }) as MemberAnalysisPlayerGame
  const match = (
    gameId: number,
    win: boolean,
    players: MemberAnalysisPlayerGame[],
    extra: Partial<MemberAnalysisGame> = {}
  ) =>
    ({
      gameId,
      timestamp: gameId * 1000,
      date: `2026-12-0${gameId}`,
      patch: '25.24',
      side: 'Blue',
      win,
      players,
      ...extra
    }) as MemberAnalysisGame
  const jungler = (values: Partial<MemberAnalysisPlayerGame> = {}) =>
    row({ player: 'A#TESTONLY', kills: 4, deaths: 2, assists: 6, ...values })
  const sample = () => [
    match(1, true, [
      jungler({ kp: 0.6, gd15: 300, cs: 150, fbPart: true }),
      row({ player: 'B#TESTONLY', role: 'MIDDLE', champion: 'Beta' }),
      row({ player: 'C#TESTONLY', role: 'UTILITY', champion: 'Gamma' })
    ]),
    match(
      2,
      true,
      [
        jungler({ kp: 0.8, gd15: null, cs: 180, fbPart: false }),
        row({ player: 'B#TESTONLY', role: 'MIDDLE', champion: 'Beta' })
      ],
      { side: 'Red', patch: '25.9' }
    ),
    match(
      3,
      false,
      [
        jungler({ kills: 1, deaths: 5, assists: 2, kp: 0.4, gd15: -500, cs: null }),
        row({ player: 'B#TESTONLY', role: 'MIDDLE', champion: 'unknown' })
      ],
      { patch: '25.10' }
    ),
    match(4, true, [
      row({ player: 'D#TESTONLY', champion: 'Delta', kills: 0, deaths: 0, assists: 0, gd15: 100 })
    ]),
    match(5, false, [row({ player: 'A#TESTONLY', role: 'TOP', champion: 'Alpha', gd15: 900 })])
  ]

  it('pools the selected champion with the same formulas as the role table', () => {
    const detail = aggregateChampionDetail(sample(), 'Alpha', 'JUNGLE')
    const role = aggregateRoles(
      sample().filter((game) =>
        game.players.some((p) => p.champion === 'Alpha' && p.role === 'JUNGLE')
      ),
      'JUNGLE',
      'A#TESTONLY'
    )[0]
    expect(detail).toMatchObject({ games: 3, wins: 2 })
    for (const key of ['kda', 'kp', 'cspm', 'gd15', 'fbRate'] as const)
      expect(detail.metrics[key].value).toBeCloseTo(role[key]!)
    expect(detail.metrics.kda.value).toBeCloseTo((9 + 14) / 9)
    // Unknown observations are excluded from the mean, never counted as zero.
    expect(detail.metrics.gd15).toEqual({ value: -100, validGames: 2 })
    expect(detail.metrics.cspm).toEqual({ value: 330 / 60, validGames: 2 })
    expect(detail.metrics.fbRate).toEqual({ value: 0.5, validGames: 2, events: 1 })
    expect(detail.metrics.damageShare).toEqual({ value: null, validGames: 0 })
  })

  it('compares with every same-role member row and splits sides and patches', () => {
    const detail = aggregateChampionDetail(sample(), 'Alpha', 'JUNGLE')
    // Same role includes other champions (Delta) but not Alpha played in another role.
    expect(detail.baseline.gd15).toEqual({ value: (300 - 500 + 100) / 3, validGames: 3 })
    expect(detail.sides).toEqual([
      { side: 'Blue', games: 2, wins: 1 },
      { side: 'Red', games: 1, wins: 1 }
    ])
    expect(detail.patches.map((patch) => patch.patch)).toEqual(['25.24', '25.10', '25.9'])
  })

  it('lists teammate members and recent games without unknown champions or duplicate matches', () => {
    const input = sample()
    const detail = aggregateChampionDetail([...input, input[0]], 'Alpha', 'JUNGLE')
    expect(detail.games).toBe(3)
    expect(detail.teammates).toEqual([
      { champion: 'Beta', role: 'MIDDLE', games: 2, wins: 2 },
      { champion: 'Gamma', role: 'UTILITY', games: 1, wins: 1 }
    ])
    expect(detail.recent.map((game) => [game.gameId, game.side, game.gd15])).toEqual([
      [3, 'Blue', -500],
      [2, 'Red', null],
      [1, 'Blue', 300]
    ])
    expect(detail.recent[0]).toMatchObject({ kills: 1, deaths: 5, assists: 2, win: false })
  })

  it('returns empty groups instead of zeros when the champion has no matches', () => {
    const detail = aggregateChampionDetail(sample(), 'Missing', 'JUNGLE')
    expect(detail).toMatchObject({ games: 0, wins: 0, teammates: [], recent: [], patches: [] })
    expect(detail.metrics.kda).toEqual({ value: null, validGames: 0 })
    expect(detail.baseline.gd15.validGames).toBeGreaterThan(0)
  })

  it('adds member KDA and laning difference with their own valid populations', () => {
    const [member] = aggregateChampionMembers(sample(), 'Alpha', 'JUNGLE')
    expect(member).toMatchObject({ player: 'A#TESTONLY', games: 3, wins: 2 })
    expect(member.kda.value).toBeCloseTo(23 / 9)
    expect(member.gd15).toEqual({ value: -100, validGames: 2 })
  })
})
