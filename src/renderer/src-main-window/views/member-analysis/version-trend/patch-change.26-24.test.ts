import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

import { parseOfficialPatchNotes } from '../../../../../main/shards/member-analysis/patch-notes-parser'
import { patchChange, sectionChange } from './patch-change'

// Source: https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/
const notes = parseOfficialPatchNotes(
  readFileSync(
    new URL(
      '../../../../../../test-fixtures/riot-patch-notes/patch-change.26-24.html',
      import.meta.url
    ),
    'utf8'
  )
)!

const reviewed = [
  ['Akshan', ['buff', 'buff', 'adjusted', 'buff']],
  ['Briar', ['nerf', 'nerf', 'nerf']],
  ['Darius', ['nerf', 'nerf']],
  ['Ekko', ['nerf', 'nerf']],
  ['Ivern', ['buff', 'buff', 'adjusted']],
  ["Kai'Sa", ['nerf', 'nerf', 'nerf']],
  ['Kennen', ['buff', 'buff', 'buff', 'buff']],
  ['Leona', ['nerf']],
  ['Neeko', ['buff', 'buff', 'buff']],
  ['Nocturne', ['buff', 'buff', 'buff']],
  ['Rumble', ['buff', 'buff']],
  ['Ryze', ['buff', 'buff']],
  ['Shaco', ['adjusted', 'nerf', 'nerf']],
  ['Vayne', ['buff']],
  ['Wukong', ['nerf', 'nerf']],
  ['Xayah', ['nerf']],
  ['Ziggs', ['adjusted', 'buff']],
  ['Iceborn Gauntlet', ['buff']],
  ['Bugfixes & QoL Changes', ['adjusted', 'adjusted', 'adjusted', 'adjusted']]
] as const

test('26.24 retains the reviewed SR objects and excludes alternate modes and skins', () => {
  expect(notes.truncated).toBe(false)
  expect(notes.sections.map((section) => section.title)).toEqual(reviewed.map(([name]) => name))
})

test.each(reviewed)('26.24 %s: preserves the direction of each change', (title, expected) => {
  const section = notes.sections.find((candidate) => candidate.title === title)!
  expect(
    section.entries.map((entry) => patchChange(entry, section.category, section.section))
  ).toEqual(expected)
})

test('retains trade-offs, the shared multiplier and the missing old value for a new mechanic', () => {
  const section = (title: string) => notes.sections.find((candidate) => candidate.title === title)!
  expect(sectionChange(section('Ivern'))).toBe('buff-adjusted')
  expect(sectionChange(section('Shaco'))).toBe('nerf-adjusted')
  expect(sectionChange(section('Ziggs'))).toBe('buff-adjusted')
  const [swing, , , bullets] = section('Akshan').entries
  expect(swing.before).toContain('x (1 + .3 per 100% bonus AS)')
  expect(swing.after).toContain('x (1 + .3 per 100% bonus AS)')
  expect(bullets).toMatchObject({ before: null, after: null })
})

test('does not discard a changed multiplier or generalize from an unreviewed new mechanic', () => {
  const akshan = notes.sections.find((section) => section.title === 'Akshan')!
  const [swing, , , bullets] = akshan.entries
  expect(
    patchChange({ ...swing, after: swing.after!.replace('.3 per', '.2 per') }, akshan.category)
  ).toBe('unknown')
  expect(patchChange({ ...bullets, text: 'NEW Bullets: Updated.' }, akshan.category)).toBe(
    'unknown'
  )
})
