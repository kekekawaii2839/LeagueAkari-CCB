import { expect, test } from 'vitest'

import { assessPatchChange, patchChange } from './patch-change'

test.each([
  ['AR', '+4/Level', '+5/Level', 'Base Stats', 'buff'],
  ['AS', '3%/Level', '2%/Level', 'Base Stats', 'nerf'],
  ['First Stack Damage Against Minions', '50% Less', '40% Less', 'Passive - Synthetic', 'buff'],
  ['Slow Amount', '30%', '20 / 30 / 40%', 'E - Synthetic', 'adjusted'],
  ['Explosion Damage', '10 (+30% AP)', '20 (+20% AP)', 'W - Synthetic', 'adjusted'],
  ['Total Magic Damage', '10 (+20% AP) over 5s', '20 (+20% AP) over 5s', 'E - Synthetic', 'buff'],
  [
    'Total Magic Damage',
    '10 (+20% AP) over 5s',
    '20 (+20% AP) over 3s',
    'E - Synthetic',
    'unknown'
  ],
  ['AR', '10', '20', 'Q - Synthetic', 'unknown']
])('reviewed metric normalization: %s %s -> %s', (label, before, after, ability, expected) => {
  expect(patchChange({ text: '', label, before, after, ability }, 'champion')).toBe(expected)
})

test.each([
  ['Mana', '60 / 65 / 70 / 75 / 80', '50 / 55 / 60 / 65 / 70', 'E - Nevermove', 'buff'],
  ['Mana', '30 / 35 / 40 / 45 / 50', '15 / 20 / 25 / 30 / 35', 'Q - Rapid Fire', 'buff'],
  ['Mana', '65 / 70 / 75 / 80 / 85', '75 / 80 / 85 / 90 / 95', 'W - Soul Furnace', 'nerf'],
  ['Mana', '300', '350', 'Base Stats', 'buff'],
  ['Damage', '100 (+ 60% AP)', '100 (+ 70% AP)', 'Q - Synthetic', 'buff'],
  ['Cooldown', '9', '8 seconds', 'Q - Synthetic', 'buff'],
  ['Cooldown', '120 / 100 / 80', '130 / 115 / 100 seconds', 'R - Synthetic', 'nerf'],
  ['Mana Cost', '45 / 50 / 55 / 60 / 65', '50', 'Q - Synthetic', 'adjusted'],
  ['Damage', '10 (+20% AP)', '12 (+10% AP)', 'Q - Synthetic', 'adjusted'],
  ['Duration', '2.5s', '2.5 / 2.75 / 3s', 'Self Stun', 'unknown'],
  [
    'Slow Stacking',
    'Stacks with other slows',
    'No longer stacks with other slows',
    'W - Arc of Judgement',
    'nerf'
  ],
  [
    'Slow Stacking',
    'No longer stacks with other slows',
    'Stacks with other slows',
    'W - Arc of Judgement',
    'buff'
  ],
  [
    'Slow Stacking',
    'Stacks with other slows',
    'Removed under some conditions',
    'W - Arc of Judgement',
    'unknown'
  ],
  ['Passive On Hit Damage', '5 / 10 (+20% AP)', '3 / 8 (+25% AP)', 'Q - Synthetic', 'adjusted'],
  [
    'Ranged Mod',
    '70% of Value (35% Attack Speed, 14% Move Speed)',
    '50% of Value (25% Attack Speed, 20% Move Speed)',
    null,
    'adjusted'
  ]
])('%s: %s -> %s (%s) is %s', (label, before, after, ability, expected) => {
  const entry = { text: '', label, before, after, ability }
  expect(patchChange(entry, 'champion')).toBe(expected)
})

test('bare Mana needs skill context; item Mana remains a resource', () => {
  const entry = { text: '', label: 'Mana', before: '100', after: '80', ability: null }
  expect(patchChange(entry, 'item')).toBe('nerf')
  expect(patchChange({ ...entry, ability: 'W - Soul Furnace' }, 'champion')).toBe('buff')
})

test.each([
  ['100', '100 (+0% AP)'],
  ['100', '100 (+-20% AP)'],
  ['100 (+20% AP)', '100 (+30% AP - 40% AD)'],
  ['100', '100 (+20% AP / 40 AD)'],
  ['100 (+20% AP)', '100 (+20% AD)'],
  ['100', '100 against monsters'],
  ['100 (+20% AP)', '100 (+20% AP) (+0% AD)'],
  ['100 (+20% AP)', '110 (+20% AD) (+10% bonus Health)'],
  ['10% of his Max HP', "12% of target's missing health"]
])('rejects unsupported/zero added terms %s -> %s', (before, after) => {
  expect(patchChange({ text: '', label: 'Damage', ability: null, before, after }, 'champion')).toBe(
    'unknown'
  )
})

test.each([
  ['100 (+20% AP / 2)', '100 (+20% AP / 3)'],
  ['100 (+20% AP) / 2', '100 (+20% AP) / 3']
])('changed divisors are not rank outputs: %s -> %s', (before, after) => {
  expect(patchChange({ text: '', label: 'Damage', ability: null, before, after }, 'champion')).toBe(
    'unknown'
  )
})

test('self damage is a cost, unlike self healing', () => {
  const entry = { text: '', before: '10', after: '20', ability: null, label: 'Self Damage' }
  expect(patchChange(entry, 'champion')).toBe('nerf')
  expect(patchChange({ ...entry, label: 'Self Heal' }, 'champion')).toBe('buff')
})

test('a changed level horizon is not a beneficial output coefficient', () => {
  expect(
    patchChange(
      {
        text: '',
        label: 'Damage',
        ability: null,
        before: '10 - 100 (Level 1 - 10)',
        after: '10 - 100 (Level 1 - 18)'
      },
      'champion'
    )
  ).toBe('unknown')
})

test('removing an already full minion multiplier does not add power', () => {
  expect(
    patchChange(
      {
        text: '',
        label: 'Minion Damage Modifier',
        ability: null,
        before: '100%',
        after: 'Removed'
      },
      'champion'
    )
  ).toBe('unchanged')
})

test('bugfix display policy precedes numeric comparison and reviewed directional mechanics', () => {
  const entry = {
    text: 'Bugfix: Damage: 10 ⇒ 20',
    label: 'Damage',
    before: '10',
    after: '20',
    ability: null
  }
  expect(patchChange(entry, 'champion')).toBe('adjusted')
  expect(
    patchChange({ ...entry, text: 'Damage: 10 ⇒ 20' }, 'system', 'Bugfixes & QoL Changes')
  ).toBe('adjusted')
  expect(patchChange({ ...entry, text: 'Damage: 10 ⇒ 20', label: 'Bugfix' }, 'champion')).toBe(
    'adjusted'
  )
  expect(patchChange({ ...entry, text: 'Damage: 10 ⇒ 20' }, 'champion', 'Champions')).toBe('buff')
})

test.each([
  ['Shielding', '45 + .5/lvl', '45 + .8 / Level', 'buff'],
  ['Armor Growth', '5.4 per level', '5.1 / lvl', 'nerf'],
  ['Armor and MR', '20', '25', 'buff'],
  ['Per-target Cooldown', '4s', '6 seconds', 'nerf'],
  ['Base Magic Damage', '10 (+20% AP)', '15 (+20% AP)', 'buff'],
  ['Pet Vision Range', '550', '600', 'buff'],
  ['Damage', '20 / 30 (+20 / 25 / 30% AP)', '21 / 31 (+21 / 26 / 31% AP)', 'unknown'],
  ['Damage', '40 (+20% AP) (+10% bonus AD)', '45 + 10% bonus AD + 20% AP', 'buff'],
  ['Shield', '80 + 30% AP', '70 (+30% AP) (+8% bonus Health)', 'adjusted'],
  ['Damage', '20 / 30 (+20% AP)', '25 / 35 (+15 / 30% AP)', 'adjusted'],
  [
    'Damage',
    '20 (+20% AP) x (1 + .4 per 100% bonus AS)',
    '30 (+20% AP) × (1 + 0.4 per 100% bonus AS)',
    'buff'
  ],
  [
    'Damage',
    '20 (+20% AP) × (1 + .4 per 100% bonus AS)',
    '30 (+20% AP) × (1 + .4 per 50% bonus AS)',
    'unknown'
  ],
  ['Cooldown', '160 - 120 seconds', '150 - 100 seconds', 'buff'],
  ['Damage', '20 (+20% AP)', '25 (+20% bonus AP)', 'unknown']
])('a new ability with %s compares %s -> %s as %s', (label, before, after, expected) => {
  expect(
    patchChange({ text: '', ability: 'Q - Synthetic', label, before, after }, 'champion')
  ).toBe(expected)
})

test('missing comparison and unsupported comparison have distinct diagnostic reasons', () => {
  const entry = { text: 'Damage change', ability: null, label: 'Damage', before: '50 (+30% AP)' }
  expect(assessPatchChange({ ...entry, after: null }, 'champion').reason).toBe('missing-baseline')
  expect(assessPatchChange({ ...entry, after: '(+70% AP)' }, 'champion').reason).toBe(
    'missing-baseline'
  )
  expect(assessPatchChange({ ...entry, after: '50 (+70% AD)' }, 'champion').reason).toBe(
    'unsupported-comparison'
  )
})

test.each([
  ['AP ratio', '30% AP', '35% AP', 'buff'],
  ['Healing Effectiveness against Monsters', '70%', '60%', 'nerf'],
  ['Summoned Construct HP', '55% of Melee Minion', '80% of Melee Minion', 'buff'],
  ['Summoned Construct HP', '55% of Melee Minion', '80% of Ranged Minion', 'unknown'],
  ['Armor and MR', '25 (+90% bonus)', '45 (+70% bonus)', 'adjusted'],
  [
    'Flat Cooldown',
    '8s when used on champions and 4 when used on non-champions',
    '5s at all points',
    'adjusted'
  ],
  [
    'Flat Cooldown',
    '8s when used on champions and 4 when used on champions',
    '5s at all points',
    'unknown'
  ],
  [
    'Physical Damage',
    '25 / 50 (40% bonus AD) + 5 / 15 (+10% bonus AD) per summon',
    '40 / 70 (40% bonus AD) + 4 / 10 ( +10% bonus AD) per summon',
    'adjusted'
  ],
  [
    'Physical Damage',
    '25 / 50 (40% bonus AD) + 5 / 15 (+10% bonus AD) per summon',
    '40 / 70 (40% bonus AD) + 7 / 16 (+10% bonus AD) per turret',
    'unknown'
  ],
  [
    'On-hit/Burn per tick scaling',
    '(+15% bonus AD/+20% AP)',
    '(+20% bonus AD/+15% AP)',
    'adjusted'
  ],
  [
    'Omnivamp per Stack',
    '1% per kill, up to 3 stacks max',
    '.75% per kill, up to 5 stacks max',
    'adjusted'
  ],
  [
    'Omnivamp per Stack',
    '1% per kill, up to 3 stacks max',
    '.75% per hit, up to 4 stacks max',
    'unknown'
  ],
  [
    'Move Speed',
    '[35% Melee | 40% Ranged] for 3 seconds',
    '[42% Ranged | 38% Melee] for 4 seconds',
    'buff'
  ],
  [
    'Move Speed',
    '[35% Melee | 40% Ranged] for 3 seconds',
    '[42% Ranged | 38% Ranged] for 4 seconds',
    'unknown'
  ],
  [
    'Stat Effect',
    'On ulting, 35% bonus AS and 20% bonus MS for 8 seconds',
    'Melee: 25% bonus AS and 15% bonus MS for 8 seconds (unchanged for ranged)',
    'nerf'
  ],
  [
    'Stat Effect',
    'On ulting, 35% bonus AS and 20% bonus MS for 8 seconds',
    'Melee: 25% bonus AS and 15% bonus MS for 8 seconds (unchanged for melee)',
    'unknown'
  ],
  [
    'Bonus Physical Damage on W',
    '15% of stacks',
    '10% * (1 + (Crit Chance * .6 * (1 + Bonus Crit Damage))) of stacks',
    'adjusted'
  ],
  [
    'Bonus Physical Damage on W',
    '25% of stacks',
    '10% * (1 + (Crit Chance * .6 * (1 + Bonus Crit Damage))) of stacks',
    'unknown'
  ]
])(
  'compares reusable metric and formula shapes: %s, %s -> %s',
  (label, before, after, expected) => {
    expect(
      patchChange({ text: '', ability: 'W - Synthetic', label, before, after }, 'champion')
    ).toBe(expected)
  }
)

test.each([
  ['NEW Bonus Monster Damage: 25', 'buff'],
  ['NEW Health Cost: 25', 'unknown'],
  ['NEW Total Damage: Now scales with 15% bonus armor', 'buff'],
  ['NEW Total Damage: Now scales with 15% bonus armor instead of AP', 'unknown'],
  [
    'NEW Follow-through: The target will continue to fly, knock up, and do damage even if killed mid-flight',
    'buff'
  ],
  ['Bounces now prioritize targets in range', 'adjusted']
])(
  'distinguishes a new benefit, a targeting adjustment, and an incomparable change: %s',
  (text, expected) => {
    expect(
      patchChange(
        { text, ability: 'W - Synthetic', label: null, before: null, after: null },
        'champion'
      )
    ).toBe(expected)
  }
)

test('ignores a dash attached to an arrow, not subtraction inside a formula', () => {
  const entry = {
    text: 'Damage: 30 -⇒ 25',
    ability: null,
    label: 'Damage',
    before: '30 -',
    after: '25'
  }
  expect(patchChange(entry, 'champion')).toBe('nerf')
  expect(
    patchChange({ ...entry, text: 'Damage: 30 - 5 ⇒ 25', before: '30 - 5% AP' }, 'champion')
  ).toBe('unknown')
})
