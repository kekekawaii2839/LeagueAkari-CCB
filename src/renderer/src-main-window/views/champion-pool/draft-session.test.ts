import type {
  Action,
  ChampSelectSession,
  ChampSelectTeam
} from '@shared/types/league-client/champ-select'
import { describe, expect, it } from 'vitest'

import {
  enemyLaneForKey,
  laneKillOpponent,
  moveEnemy,
  placeEnemies,
  readDraft
} from './draft-session'
import { SIMULATION_SAMPLE_NAMES } from './draft-simulation'
import { draftTraits } from './draft-traits'

const member = (
  cellId: number,
  championId: number,
  assignedPosition: string,
  championPickIntent = 0
) => ({ cellId, championId, assignedPosition, championPickIntent, puuid: '' }) as ChampSelectTeam

const pick = (actorCellId: number, championId: number, isAllyAction: boolean, completed = true) =>
  ({ type: 'pick', actorCellId, championId, isAllyAction, completed }) as Action

const draft = (overrides: Partial<ChampSelectSession>) =>
  ({
    id: 'synthetic',
    gameId: 1,
    actions: [],
    localPlayerCellId: 0,
    myTeam: [],
    theirTeam: [],
    ...overrides
  }) as ChampSelectSession

describe('BP draft state', () => {
  it('reads the current cell including cell zero, handles swaps, and leaves missing assignment to the user', () => {
    const snapshot = draft({ myTeam: [member(1, 0, 'TOP'), member(0, 0, 'middle')] })
    expect(readDraft(snapshot).assignment).toBe('MID')
    expect(readDraft({ ...snapshot, myTeam: [member(0, 0, 'utility')] }).assignment).toBe('SUP')
    expect(readDraft({ ...snapshot, myTeam: [member(0, 0, 'constructor')] }).assignment).toBeNull()
    expect(readDraft({ ...snapshot, localPlayerCellId: 2 }).assignment).toBeNull()
    expect(readDraft(null).assignment).toBeNull()
  })

  it('exposes completed or revealed picks, never enemy positions or hover intent, and prefers current traded champions', () => {
    const snapshot = draft({
      myTeam: [member(0, 103, 'middle'), member(2, 58, 'top', 58)],
      theirTeam: [member(5, 238, 'top'), member(6, 0, 'middle', 99), member(7, 51, '', 51)],
      actions: [
        [
          pick(0, 61, true),
          pick(2, 58, true, false),
          pick(5, 157, false),
          pick(7, 51, false, false)
        ]
      ],
      bans: { myTeamBans: [86], theirTeamBans: [-1, 7], numBans: 2 }
    })
    const state = readDraft(snapshot)
    expect(state.enemies).toEqual([238])
    expect(state.allies.map((ally) => ally.championId)).toEqual([103, null])
    expect([...state.banned]).toEqual([86, 7])
    expect(readDraft({ ...snapshot, isSpectating: true }).enemies).toEqual([])
  })

  it('allows a user-selected unmarked matchup, never fetches a conflicting or jungle matchup', () => {
    expect(laneKillOpponent('MID', null, undefined)).toBeNull()
    expect(laneKillOpponent('MID', 238, undefined)).toBe(238)
    expect(laneKillOpponent('MID', 238, 'MID')).toBe(238)
    expect(laneKillOpponent('MID', 238, 'TOP')).toBeNull()
    expect(laneKillOpponent('JUNGLE', 238, 'JUNGLE')).toBeNull()
  })

  it('lays enemies out TOP to SUP, confirmed lanes first and the rest in pick order', () => {
    const slots = (marks: Parameters<typeof placeEnemies>[1]) =>
      placeEnemies([266, 238, 202], marks).map((s) => [s.lane, s.championId, s.confirmed])
    expect(slots({})).toEqual([
      ['TOP', 266, false],
      ['JUNGLE', 238, false],
      ['MID', 202, false],
      ['ADC', null, false],
      ['SUP', null, false]
    ])
    expect(slots({ 202: 'TOP', 266: 'MID' })).toEqual([
      ['TOP', 202, true],
      ['JUNGLE', 238, false],
      ['MID', 266, true],
      ['ADC', null, false],
      ['SUP', null, false]
    ])
  })

  it('confirms a dragged enemy, swaps two confirmed ones and releases a displaced confirmation', () => {
    const enemies = [266, 238, 202]
    // Dropping a placeholder on its own slot confirms it in place.
    expect(moveEnemy(enemies, {}, 238, 'JUNGLE')).toEqual({ 238: 'JUNGLE' })
    // Two confirmed enemies swap.
    expect(moveEnemy(enemies, { 266: 'TOP', 238: 'MID' }, 238, 'TOP')).toEqual({
      266: 'MID',
      238: 'TOP'
    })
    // A placeholder dropped on a confirmed lane takes it; the other returns to pick order.
    const next = moveEnemy(enemies, { 266: 'MID' }, 202, 'MID')
    expect(next).toEqual({ 202: 'MID' })
    expect(placeEnemies(enemies, next)[2]).toEqual({
      lane: 'MID',
      championId: 202,
      confirmed: true
    })
    // Departed enemies and unknown ids are ignored.
    expect(moveEnemy(enemies, { 999: 'TOP' }, 266, 'ADC')).toEqual({ 266: 'ADC' })
    expect(moveEnemy(enemies, {}, 999, 'TOP')).toEqual({})
  })

  it('moves an enemy by keyboard from its grip like a drop on the chosen lane', () => {
    // Arrows step to the neighbouring lane; there is nothing beyond either edge.
    expect(enemyLaneForKey('MID', 'ArrowLeft')).toBe('JUNGLE')
    expect(enemyLaneForKey('MID', 'ArrowUp')).toBe('JUNGLE')
    expect(enemyLaneForKey('MID', 'ArrowRight')).toBe('ADC')
    expect(enemyLaneForKey('MID', 'ArrowDown')).toBe('ADC')
    expect(enemyLaneForKey('TOP', 'ArrowLeft')).toBeNull()
    expect(enemyLaneForKey('SUP', 'ArrowRight')).toBeNull()
    expect(enemyLaneForKey('ADC', 'Home')).toBe('TOP')
    expect(enemyLaneForKey('JUNGLE', 'End')).toBe('SUP')
    // Enter and Space keep the lane, which confirms a pick-order placeholder where it stands.
    expect(enemyLaneForKey('JUNGLE', 'Enter')).toBe('JUNGLE')
    expect(enemyLaneForKey('JUNGLE', ' ')).toBe('JUNGLE')
    expect(enemyLaneForKey('JUNGLE', 'Tab')).toBeUndefined()
    const enemies = [266, 238, 202]
    const marks = moveEnemy(enemies, {}, 238, enemyLaneForKey('JUNGLE', 'ArrowRight')!)
    expect(placeEnemies(enemies, marks)[2]).toEqual({
      lane: 'MID',
      championId: 238,
      confirmed: true
    })
  })
})

describe('BP draft traits', () => {
  it('keeps an unknown champion or dimension unknown instead of guessing a tag', () => {
    expect(draftTraits(10000)).toBeNull()
    // Kayn's control depends on his form; reworked Shyvana's damage depends on an unsettled build.
    expect(draftTraits(141)).toMatchObject({ frontline: 'none', control: undefined })
    expect(draftTraits(102)).toMatchObject({ frontline: 'situational', damage: undefined })
  })

  it('tags every champion in the built-in simulation roster on all three dimensions', () => {
    for (const id of Object.keys(SIMULATION_SAMPLE_NAMES).map(Number)) {
      expect(draftTraits(id)).toEqual({
        frontline: expect.any(String),
        damage: expect.any(String),
        control: expect.any(String),
        carry: expect.any(Boolean)
      })
    }
  })

  it('counts control as reliable only when it locks onto the enemy champion', () => {
    // Pantheon W and Jayce's hammer E are targeted; Syndra E and Amumu R are areas that can miss.
    const control = (id: number) => draftTraits(id)?.control
    expect([80, 126].map(control)).toEqual(['reliable', 'reliable'])
    expect([134, 32].map(control)).toEqual(['unreliable', 'unreliable'])
  })

  it('marks the damage sources a team relies on as carries, not poke, split-pushers or tanks', () => {
    // Jinx, Azir, Syndra and Kindred carry; Xerath pokes, Fiora split-pushes, Leona deals little.
    expect([222, 268, 134, 203].map((id) => draftTraits(id)?.carry)).toEqual([
      true,
      true,
      true,
      true
    ])
    expect([101, 114, 89].map((id) => draftTraits(id)?.carry)).toEqual([false, false, false])
  })
})
