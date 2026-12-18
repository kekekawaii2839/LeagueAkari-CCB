import type { ChampSelectSession, ChampSelectTeam } from '@shared/types/league-client/champ-select'
import { describe, expect, it } from 'vitest'

import { keepDraft } from './store'

const session = (id: string, owner = 'self', isSpectating = false) =>
  ({
    id,
    gameId: 1,
    isSpectating,
    actions: [],
    localPlayerCellId: 0,
    myTeam: [{ cellId: 0, puuid: owner } as ChampSelectTeam],
    theirTeam: []
  }) as unknown as ChampSelectSession

describe('kept BP draft', () => {
  it('keeps the last own draft after champ select ends until the next one replaces it', () => {
    const first = session('first')
    expect(keepDraft(null, first, 'self')).toBe(first)
    expect(keepDraft(first, null, 'self')).toBe(first)
    // Disconnected clients have no account yet; the draft is still the user's last one.
    expect(keepDraft(first, null, undefined)).toBe(first)
    const next = session('next')
    expect(keepDraft(first, next, 'self')).toBe(next)
  })

  it('ignores a spectated draft and drops the kept one when another account signs in', () => {
    const own = session('own')
    expect(keepDraft(own, session('watched', 'other', true), 'self')).toBe(own)
    expect(keepDraft(null, session('watched', 'other', true), 'self')).toBeNull()
    expect(keepDraft(own, null, 'other')).toBeNull()
  })
})
