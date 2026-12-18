import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

import { parseOfficialPatchNotes } from '../../../../../main/shards/member-analysis/patch-notes-parser'
import { patchChange, sectionChange } from './patch-change'

// Source: https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-23-notes/
const notes = parseOfficialPatchNotes(
  readFileSync(
    new URL(
      '../../../../../../test-fixtures/riot-patch-notes/patch-change.26-23.html',
      import.meta.url
    ),
    'utf8'
  )
)!

const reviewed = [
  ['Team Voice Chat', ['adjusted', 'adjusted', 'adjusted']],
  ['Annie', ['buff', 'buff', 'buff']],
  ['Azir', ['buff', 'buff']],
  ['Bard', ['buff']],
  ['Ezreal', ['buff', 'buff']],
  ['Galio', ['buff']],
  ['Gnar', ['buff', 'buff']],
  ["K'Sante", ['buff', 'buff', 'nerf']],
  ['LeBlanc', ['nerf']],
  ['Master Yi', ['nerf', 'nerf']],
  ['Mel', ['buff', 'buff', 'buff', 'buff']],
  ['Syndra', ['nerf', 'nerf']],
  ["Vel'Koz", ['buff']],
  ['Vi', ['buff']],
  ['Voltaic Cyclosword', ['nerf']],
  ['Replay Download Limit', ['adjusted']],
  ['DJ Sona Interactive Music', ['adjusted', 'adjusted']],
  ['Bugfixes & QoL Changes', ['adjusted', 'adjusted']]
] as const

test('26.23 retains the reviewed SR objects and excludes alternate modes and skins', () => {
  expect(notes.truncated).toBe(false)
  expect(notes.sections.map((section) => section.title)).toEqual(reviewed.map(([name]) => name))
})

test.each(reviewed)('26.23 %s: preserves the direction of each change', (title, expected) => {
  const section = notes.sections.find((candidate) => candidate.title === title)!
  expect(
    section?.entries.map((entry) => patchChange(entry, section.category, section.section))
  ).toEqual(expected)
})

test('retains mixed directions, source formula terms and missing baselines', () => {
  const section = (name: string) => notes.sections.find((candidate) => candidate.title === name)!
  expect(sectionChange(section("K'Sante"))).toBe('buff-nerf')
  expect(section('Annie').entries[0].after).toContain('(+150% Bonus HP)')
  expect(section('Replay Download Limit').entries[0]).toMatchObject({
    text: expect.stringContaining('10 per hour to 50 per day'),
    before: null,
    after: null
  })
})
