// sort-imports-ignore
import '../test-i18n'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { describe, expect, test } from 'vitest'

import { aggregateJungle } from '../analytics'
import { emptyEvidence, evidenceKey, jungleEvidence } from './analysis'
import { jungleColumns, jungleComposition, sortJungleRows } from './table'

type Jungle = NonNullable<MemberAnalysisGame['jungle']>
function game(player: string, jungle: Partial<Jungle> = {}, side = 'Blue'): MemberAnalysisGame {
  return {
    side,
    win: false,
    dragon15Diff: 0,
    grub15Diff: 0,
    objectiveFight15Diff: 0,
    players: [{ player, role: 'JUNGLE', minutes: 30, cs: 0, gold: 0, objectiveDamage: 0 }],
    jungle: {
      player,
      startCamp: 'red',
      startCampOwn: true,
      level3Gank: false,
      level4Gank: false,
      topGanks: 0,
      midGanks: 0,
      botGanks: 0,
      topZoneWeight: 0,
      midZoneWeight: 0,
      botZoneWeight: 0,
      totalZoneWeight: 0,
      gotFirstDragon: null,
      firstDragonTimeSec: null,
      dragons: 0,
      soloDragons: 0,
      voidgrubs: 0,
      heralds: 0,
      barons: 0,
      ...jungle
    }
  } as MemberAnalysisGame
}
function member(games: MemberAnalysisGame[], player = 'A') {
  const row = aggregateJungle(games).find((r) => r.player === player && r.sideLabel === '总计')!
  const evidence = jungleEvidence(games).get(evidenceKey(player, '总计'))!
  return { row, evidence }
}

describe('jungle compositions', () => {
  test('ownership ring uses known owners only; unknown owners stay outside with their count', () => {
    const { row, evidence } = member([
      game('A', { startCamp: 'red', startCampOwn: true }),
      game('A', { startCamp: 'blue', startCampOwn: false }),
      game('A', { startCamp: 'gromp', startCampOwn: true }),
      game('A', { startCamp: 'krugs', startCampOwn: null }),
      game('A', { startCamp: null, startCampOwn: null })
    ])
    const ring = jungleComposition('ownership', row, evidence)
    expect(ring.center).toBe(3)
    expect(ring.excluded).toBe(1)
    expect(ring.segments.map((s) => [s.key, s.count])).toEqual([
      ['own', 2],
      ['invade', 1]
    ])
    expect(ring.segments[0].share).toBeCloseTo(2 / 3)
    expect(ring.segments[0].share).toBe(row.ownStartRate)
  })

  test('camp ring divides by identified camps and reports unidentified ones', () => {
    const { row, evidence } = member([
      game('A', { startCamp: 'red' }),
      game('A', { startCamp: 'red' }),
      game('A', { startCamp: 'wolves' }),
      game('A', { startCamp: null })
    ])
    const ring = jungleComposition('camps', row, evidence)
    expect(ring.center).toBe(3)
    expect(ring.excluded).toBe(1)
    expect(ring.segments.find((s) => s.key === 'red')).toMatchObject({ count: 2 })
    expect(ring.segments.find((s) => s.key === 'red')!.share).toBeCloseTo(2 / 3)
    // A genuine zero category is zero, not missing.
    expect(ring.segments.find((s) => s.key === 'krugs')).toMatchObject({ count: 0, share: 0 })
  })

  test('zone ring keeps games without observations outside its denominator', () => {
    const { row, evidence } = member([
      game('A', { topZoneWeight: 3, midZoneWeight: 1, totalZoneWeight: 4 }),
      game('A', { totalZoneWeight: null })
    ])
    const ring = jungleComposition('zones', row, evidence)
    expect(ring).toMatchObject({ center: 1, excluded: 1, valid: 1, games: 2 })
    expect(ring.segments.map((s) => s.share)).toEqual([0.75, 0.25, 0])
  })

  test('lane ring shows per-game amounts, a total center and no direction for a true zero', () => {
    const active = member([
      game('A', { topGanks: 2, midGanks: 1, botGanks: 1 }),
      game('A', { topGanks: 0, midGanks: 1, botGanks: 1 })
    ])
    const ring = jungleComposition('lanes', active.row, active.evidence)
    expect(ring.center).toBe(3)
    expect(ring.segments.map((s) => s.amount)).toEqual([1, 1, 1])
    expect(ring.segments.map((s) => s.share)).toEqual([1 / 3, 1 / 3, 1 / 3])

    const quiet = member([game('A')])
    const zero = jungleComposition('lanes', quiet.row, quiet.evidence)
    expect(zero.center).toBe(0)
    expect(zero.segments.map((s) => [s.amount, s.share])).toEqual([
      [0, null],
      [0, null],
      [0, null]
    ])
  })

  test('a side without games has no ring center instead of a fabricated zero', () => {
    for (const id of ['ownership', 'camps', 'zones', 'lanes'] as const)
      expect(jungleComposition(id, undefined, emptyEvidence()).center).toBeNull()
  })

  test('only mutually exclusive compositions become rings; co-occurring gank rates stay scalar', () => {
    const rings = Object.values(jungleColumns)
      .flat()
      .filter((column) => column.kind === 'composition')
      .map((column) => column.key)
    expect(rings).toEqual(['ownership', 'camps', 'zones', 'lanes'])
    expect(
      jungleColumns.gank.filter((column) => column.kind === 'metric').map((c) => c.key)
    ).toEqual(['level3GankRate', 'level4GankRate'])
  })
})

describe('jungle row sorting', () => {
  const games = [
    game('A', { startCamp: 'red', topGanks: 1, midGanks: 0, botGanks: 0 }),
    game('B', { startCamp: 'blue', topGanks: 3, midGanks: 1, botGanks: 0 }),
    game('C', { startCamp: null, topGanks: null, midGanks: null, botGanks: null }),
    game('D', { startCamp: 'red', topGanks: 1, midGanks: 0, botGanks: 0 })
  ]
  const items = ['A', 'B', 'C', 'D'].map((player) => member(games, player))
  const order = (sort: Parameters<typeof sortJungleRows>[1]) =>
    sortJungleRows(items, sort).map((item) => item.row.player)

  test('segment shares sort members, ties keep configured order and missing stays last', () => {
    expect(order({ key: 'camps:red', direction: 'descending' })).toEqual(['A', 'D', 'B', 'C'])
    expect(order({ key: 'camps:red', direction: 'ascending' })).toEqual(['B', 'A', 'D', 'C'])
  })

  test('lane totals and single lanes sort by events per game', () => {
    expect(order({ key: 'lanes:total', direction: 'descending' })).toEqual(['B', 'A', 'D', 'C'])
    expect(order({ key: 'lanes:mid', direction: 'ascending' })).toEqual(['A', 'D', 'B', 'C'])
  })

  test('no sort keeps the configured input order', () => {
    expect(order(null)).toEqual(['A', 'B', 'C', 'D'])
  })
})
