import type { MemberAnalysisOverview } from '@shared/shards/member-analysis'
import { expect, test } from 'vitest'

import { resolveMemberProfileIcons } from './member-profile-icons'

const identity = (n: number) => n.toString(16).padStart(64, '0')
const overview = (rows: any[]): MemberAnalysisOverview =>
  ({
    publicationToken: 'A'.repeat(32),
    games: rows.map(([time, name, id, icon, accountRiotId], i) => ({
      gameId: i + 1,
      timestamp: time,
      players: [
        {
          player: name,
          accountRiotId,
          ...(id ? { profileIdentity: identity(id), profileIconId: icon } : {})
        }
      ]
    }))
  }) as MemberAnalysisOverview
test('newest valid match icon wins per exact identity; zero survives latest missing/invalid values', () => {
  const source = overview([
    [1, 'SYNTHETIC_SAME#TESTONLY', 1, 12],
    [2, 'SYNTHETIC_SAME#TESTONLY', 1, 0],
    [3, 'SYNTHETIC_SAME#TESTONLY', 1, null],
    [4, 'SYNTHETIC_SAME#TESTONLY', 1, -1],
    [5, 'SYNTHETIC_RENAMED#TESTONLY', 1, null]
  ])
  expect({ ...resolveMemberProfileIcons(source) }).toEqual({
    'SYNTHETIC_SAME#TESTONLY': 0,
    'SYNTHETIC_RENAMED#TESTONLY': 0
  })
})
test('same display label with distinct server/PUUID identities never picks either avatar', () => {
  expect(
    resolveMemberProfileIcons(
      overview([
        [1, 'SYNTHETIC_SAME#TESTONLY', 1, 22],
        [2, 'SYNTHETIC_SAME#TESTONLY', 2, 33]
      ])
    )['SYNTHETIC_SAME#TESTONLY']
  ).toBeNull()
  expect({
    ...resolveMemberProfileIcons(
      overview([
        [1, 'SYNTHETIC_SAME#TESTONLY1', 1, 22],
        [2, 'SYNTHETIC_SAME#TESTONLY2', 2, 33]
      ])
    )
  }).toEqual({ 'SYNTHETIC_SAME#TESTONLY1': 22, 'SYNTHETIC_SAME#TESTONLY2': 33 })
})
test('old payloads/unproved rows and absent snapshot token remain legitimate missing values', () => {
  expect(resolveMemberProfileIcons(overview([[1, 'Old', null, null]]))['Old']).toBeNull()
  expect(
    resolveMemberProfileIcons(
      overview([
        [1, 'Mixed', 1, 22],
        [2, 'Mixed', null, null]
      ])
    )['Mixed']
  ).toBeNull()
  const source = overview([[1, 'Old', 1, 22]])
  delete source.publicationToken
  expect({ ...resolveMemberProfileIcons(source) }).toEqual({})
  expect({ ...resolveMemberProfileIcons(null) }).toEqual({})
})

test('merged member uses only the primary icon even when the sample has only alternate matches', () => {
  const member = 'SYNTHETIC_MAIN#TESTONLY'
  const source = overview([
    [5, member, 1, 22],
    [6, member, 2, 33]
  ])
  const alternate = source.games[1].players[0]
  alternate.accountRiotId = 'SYNTHETIC_ALT#TESTONLY'
  expect(resolveMemberProfileIcons(source)[member]).toBe(22)
  const onlyAlternate = { ...source, games: [source.games[1]] }
  expect(resolveMemberProfileIcons(onlyAlternate)[member]).toBeNull()
  alternate.primaryProfile = { identity: identity(1), iconId: 0 }
  expect(resolveMemberProfileIcons(onlyAlternate)[member]).toBe(0)
  expect(resolveMemberProfileIcons(source)[member]).toBe(0)
  alternate.primaryProfile.identity = identity(3)
  expect(resolveMemberProfileIcons(source)[member]).toBeNull()
})

test('aggregate member avatar stays on the verified primary even if a newer alternate played', () => {
  const source = overview([
    [1, `Primary#TEST`, 1, 22],
    [2, `Primary#TEST`, 2, 33, `Alternate#TEST`],
    [3, `Primary#TEST`, null, null, `Alternate2#TEST`],
    [4, `NoPrimaryGames#TEST`, 3, 44, `Alternate3#TEST`]
  ])
  expect({ ...resolveMemberProfileIcons(source) }).toEqual({
    [`Primary#TEST`]: 22,
    [`NoPrimaryGames#TEST`]: null
  })
  expect(source.games[1].players[0].profileIconId).toBe(33)
})
