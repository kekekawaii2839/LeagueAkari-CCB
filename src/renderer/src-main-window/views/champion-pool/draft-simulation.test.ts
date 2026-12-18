import { DRAFT_ROLES } from '@shared/shards/member-analysis/champion-pool/scoring'
import { describe, expect, it } from 'vitest'

import {
  SIMULATION_SAMPLE_NAMES,
  canSimulateDraft,
  emptyDraftSimulation,
  parseRiotId,
  readSimulatedDraft,
  sampleDraftSimulation,
  simulatedPlayer,
  updateSimulationList,
  updateSimulationPick
} from './draft-simulation'

describe('the temporary draft simulator', () => {
  it('can open without LCU but not during real or spectated play', () => {
    expect(canSimulateDraft(false, null)).toBe(true)
    expect(canSimulateDraft(false, 'Lobby')).toBe(true)
    expect(canSimulateDraft(true, null)).toBe(false)
    for (const phase of [
      'ChampSelect',
      'GameStart',
      'InProgress',
      'Reconnect',
      'WatchInProgress'
    ]) {
      expect(canSimulateDraft(false, phase)).toBe(false)
    }
  })

  it('projects the same team model with no account before a teammate is looked up', () => {
    const { draft: simulation, enemyRoles, showDuration } = sampleDraftSimulation()
    const draft = readSimulatedDraft(simulation)
    expect(draft.assignment).toBeNull()
    expect(draft.allies.find((member) => member.self)).toMatchObject({
      championId: null,
      role: 'JUNGLE',
      puuid: ''
    })
    expect(draft.allies.every((member) => !member.puuid)).toBe(true)
    expect(simulation.allies).toEqual({ TOP: 126, MID: 134, ADC: 81, SUP: 43 })
    expect(draft.enemies).toEqual([23, 59, 61, 202, 111])
    expect(enemyRoles).toEqual({ 23: 'TOP', 59: 'JUNGLE', 61: 'MID', 202: 'ADC', 111: 'SUP' })
    expect([...draft.banned]).toEqual([])
    expect(showDuration).toBe(true)
    for (const id of [
      ...simulation.enemies,
      ...simulation.bans,
      ...Object.values(simulation.allies)
    ]) {
      expect(Object.hasOwn(SIMULATION_SAMPLE_NAMES, id)).toBe(true)
    }
  })

  it('allows picking and removing roles without duplicating a hero across picks and bans', () => {
    const initial = updateSimulationList(sampleDraftSimulation().draft, 'bans', [157])
    expect(updateSimulationPick(initial, 'JUNGLE', 59)).toBe(initial)
    expect(updateSimulationPick(initial, 'JUNGLE', 157)).toBe(initial)
    expect(updateSimulationList(initial, 'bans', [126, 59, 3]).bans).toEqual([3])
    const changed = updateSimulationPick(initial, 'JUNGLE', 254)
    expect(readSimulatedDraft(changed).allies.find((member) => member.self)?.championId).toBe(254)
    expect(initial.allies.JUNGLE).toBeUndefined()
    expect(updateSimulationPick(changed, 'JUNGLE', null).allies.JUNGLE).toBeUndefined()
  })

  it('loads screenshot example 2 with the bottom slot open and independent rosters', () => {
    const first = sampleDraftSimulation(1)
    const second = sampleDraftSimulation(2)
    expect(second.draft.role).toBe('ADC')
    expect(second.draft.allies).toEqual({ TOP: 799, JUNGLE: 62, MID: 112, SUP: 117 })
    for (const id of Object.values(second.draft.allies)) {
      expect(Object.hasOwn(SIMULATION_SAMPLE_NAMES, id)).toBe(true)
    }
    expect(readSimulatedDraft(second.draft).allies.find((member) => member.self)).toMatchObject({
      role: 'ADC',
      championId: null
    })
    expect(second.draft.enemies).toEqual(first.draft.enemies)
    expect(second.enemyRoles).toEqual(first.enemyRoles)
    expect(second.draft.bans).toEqual([])
    expect(second.showDuration).toBe(true)
    second.draft.enemies.pop()
    expect(first.draft.enemies).toHaveLength(5)
  })

  it('limits simulated selections and resets picks without changing the selected role', () => {
    const initial = sampleDraftSimulation().draft
    expect(
      updateSimulationList(initial, 'enemies', [3, 3, -1, 15, 16, 17, 18, 19]).enemies
    ).toEqual([3, 15, 16, 17, 18])
    expect(emptyDraftSimulation('MID')).toEqual({
      role: 'MID',
      allies: {},
      players: {},
      enemies: [],
      bans: []
    })
    initial.enemies.length = 0
    expect(sampleDraftSimulation().draft.enemies).toHaveLength(5)
  })

  it("names a real teammate in every lane but the user's own and reads them once resolved", () => {
    for (const example of [1, 2] as const) {
      const { draft } = sampleDraftSimulation(example)
      for (const lane of DRAFT_ROLES) {
        const player = simulatedPlayer(draft, lane)
        if (lane === draft.role) expect(player).toBeNull()
        else expect(parseRiotId(player ?? '')).not.toBeNull()
      }
    }

    const { draft: simulation } = sampleDraftSimulation(2)
    const top = simulatedPlayer(simulation, 'TOP')!
    const unresolved = readSimulatedDraft(simulation)
    expect(unresolved.allies.every((member) => !member.puuid)).toBe(true)
    const resolved = readSimulatedDraft(simulation, (riotId) =>
      riotId === top ? 'synthetic-top' : undefined
    )
    expect(resolved.allies.find((member) => member.role === 'TOP')?.puuid).toBe('synthetic-top')
    expect(resolved.allies.filter((member) => member.puuid)).toHaveLength(1)

    // Taking a teammate's lane as one's own never borrows their identity.
    const swapped = { ...simulation, role: 'TOP' as const }
    expect(simulatedPlayer(swapped, 'TOP')).toBeNull()
    expect(
      readSimulatedDraft(swapped, () => 'synthetic-any').allies.find((member) => member.self)
    ).toMatchObject({ role: 'TOP', puuid: '' })
  })

  it('splits a Riot ID at its last # and rejects incomplete ones', () => {
    expect(parseRiotId(' Name With Space #tag ')).toEqual({
      gameName: 'Name With Space',
      tagLine: 'tag'
    })
    expect(parseRiotId('a#b#c')).toEqual({ gameName: 'a#b', tagLine: 'c' })
    for (const value of ['', 'name', '#tag', 'name#', ' #tag']) {
      expect(parseRiotId(value)).toBeNull()
    }
  })
})
