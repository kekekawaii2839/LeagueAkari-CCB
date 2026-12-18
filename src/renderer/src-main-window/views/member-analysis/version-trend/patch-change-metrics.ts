// Explicit output metrics reviewed against Riot's public patch notes.
// Do not infer polarity from a suffix such as "damage" (self damage exists).
export const positivePatchMetrics = new Set([
  'all out charge time damage increase',
  'champion damage',
  'maximum single target damage',
  'mega damage',
  'mini damage',
  'on hit / ad ratio',
  'retaliation',
  'subsequent bolt damage',
  'tibbers attack damage',
  'tibbers aura damage per second',
  'tibbers health',
  'big one damage',
  'stack bonus damage',
  'maximum stack damage',
  'bonus damage per bolt',
  'first hit damage',
  'multi-hit damage',
  'maximum damage ability power ratio',
  'explosion damage',
  'conjure damage',
  'slow amount',
  'sweet spot bonus damage',
  'ability power healing ratio',
  'ability power ratio',
  'ability power slow ratio',
  'armor and magic resistance',
  'attack speed ratio',
  'attack speed to ability haste conversion',
  'bonus ad and ap',
  'base ability power ratio',
  'base damage (x3 attacks)',
  'base damage - nail',
  'base damage per snip',
  'basic attack damage modifier',
  'bonus armor and magic resistance',
  'bonus attack damage ratio',
  'bonus resistances',
  'caustic wounds',
  'critical strike damage modifier',
  'damage increase per stack',
  'damage increase while above 50% maximum health',
  'damage per hit',
  'damage per meep',
  'damage reduction ability power ratio',
  'damage taken grey health cap',
  'empowered on-hit damage',
  'enhanced ability power ratio',
  'evolved range bonus',
  'evolved slow duration',
  'fervor move speed',
  'first lash damage',
  'flux bonus damage',
  'grey health base value',
  'heal amount',
  'heal per bonus health',
  'heal per tick',
  'heal range',
  'healing on champions',
  'healing, shielding, and regeneration increase while below 50% maximum health',
  'health heal ratio',
  'initial damage',
  'life steal',
  'lifesteal',
  'lightning on-hit damage',
  'magic penetration',
  'mark / root damage',
  'mark base bonus damage',
  'maximum epic monster stacks',
  'maximum heal',
  'min damage',
  'minion / monster modifier',
  'minion damage modifier',
  'minion/monster maximum health cap',
  'monster bonus physical damage',
  'monster cap',
  'monster damage',
  'monster damage cap',
  'monster damage modifier',
  'moonshot damage',
  'move speed bonus',
  'nail damage',
  'nail recast hold time',
  'on champ kill ad and ap',
  'on non-champ kill ad and ap',
  'on non-champ kill as',
  'outer cone bonus damage',
  'overheat attack speed',
  'passive magic damage on-hit',
  'passive mark damage',
  'passive true damage',
  'q2 damage',
  'qe slow',
  'qq damage',
  'qw damage',
  'remaining recharge time reduction from autos',
  'reset time window',
  'return damage',
  'return damage ability power ratio',
  'rift duration',
  'rq1 / re1 damage',
  'rw damage',
  'seething strike stack duration',
  'sleep duration',
  'slow',
  'soul drop chance (ally kill)',
  'soul drop chance (senna kill)',
  'splinter mana',
  'stat steal',
  'stolen stats',
  't3 attack speed',
  'target max health damage',
  'target maximum health monster cap',
  'three nails damage',
  'total armor and magic resistance',
  'unique - command',
  'unique - control',
  'unique - shadow',
  'wall damage',
  "wind's fury bolt damage",
  'attack speed buff',
  'attack speed duration',
  'bleed damage per stack',
  'clone damage',
  'damage per 0.25 seconds',
  'health regeneration per 5',
  'maximum bleed damage',
  'maximum evolved single target damage',
  'maximum non-evolved single target damage',
  'minimum root duration',
  'multi-target ability power ratio',
  'on-hit and on-attack effects',
  'self on-hit damage',
  'single-target ability power ratio',
  'two-shiv poison bonus damage',
  'damage per attack',
  'damage per second',
  'damage reduction',
  'healing percentage',
  'healing effectiveness vs monsters',
  'clone duration',
  'vision duration',
  'crit increase',
  'excess attack speed conversion to ad',
  'damage to permanent health conversion rate',
  'missile speed',
  'max health shield',
  'root duration'
])

export const negativePatchMetrics = new Set([
  'active cooldown',
  'duskwave cooldown',
  'mana cost per second',
  'attack cast time',
  'time between casts',
  'post-cast lockout'
])

/** Recurring names and scope qualifiers for the same unit/metric. Do not
 * strip arbitrary prefixes: self damage, enemy healing, etc. are different. */
export function canonicalPatchMetric(label: string) {
  return label
    .replace(/\bmr\b/g, 'magic resistance')
    .replace(/\bmagic resist\b/g, 'magic resistance')
    .replace(/\b(?:hp|health) regen\b/g, 'health regeneration')
    .replace(/\bmana regen\b/g, 'mana regeneration')
    .replace(/^shielding$/, 'shield')
    .replace(/^ap ratio$/, 'ability power ratio')
    .replace(
      /^healing effectiveness (?:against|versus) monsters$/,
      'healing effectiveness vs monsters'
    )
    .replace(/^movespeed$/, 'move speed')
    .replace(/^bonus monster damage$/, 'monster damage')
    .replace(/^(?:maximum|max) health damage$/, 'target max health damage')
    .replace(
      /^(?:minimum |maximum )?(?:base |bonus |explosion )(magic|physical|true) damage$/,
      '$1 damage'
    )
    .replace(/^(?:blue|green|purple|red|yellow) bubble (damage(?: reduction)?)$/, '$1')
    .replace(/^summoned [a-z][a-z -]{0,30} (?:hp|health)$/, 'health')
    .replace(/^vision of (?:the )?target location$/, 'vision duration')
    .replace(/^flat cooldown$/, 'cooldown')
    .replace(/^(?:turret|clone|pet) (attack|vision) range$/, '$1 range')
    .replace(/^per[- ](?:target|enemy|champion) cooldown$/, 'cooldown')
    .replace(
      /^damage per (?:tick|hit|strike|bolt|attack)(?:,\s*per [a-z][a-z -]{0,24})?$/,
      'damage'
    )
}

export function canonicalPatchExpression(value: string) {
  return value
    .replace(/(\d)(s|g)\b/gi, '$1 $2')
    .replace(/\bAttack Damage\b/gi, 'AD')
    .replace(/\bAbility Power\b/gi, 'AP')
    .replace(/\btAD\b/g, 'total AD')
    .replace(/\b(?:Max HP|Max Health)\b/gi, 'Maximum Health')
    .replace(/\bHP\b/gi, 'Health')
    .replace(/\bbonus attack speed\b/gi, 'bonus AS')
    .replace(/\bseconds?\b/gi, 's')
    .replace(/(?:\/\s*|\s+per\s+)(?:lvl|level)\b/gi, '/Level')
    .replace(/%\s*([/–—-])\s*(?=\d)/g, '$1')
    .replace(/^\+\s*(?=\d)/, '')
    .replace(/\(\s*\+/g, '(+')
    .replace(/\(\s*(?=\d)/g, '(+')
    .replace(/per (\d+)% per Crit Chance/gi, 'per $1% Crit Chance')
    .replace(/\b(minimum(?: damage)?)\s*\/\s*(?=\d)/gi, '$1 + ')
    .replace(
      /\s*\+\s*((?:\d+(?:\.\d+)?|\.\d+)%\s+(?:(?:bonus|total|base) )?(?:AD|AP|AS|Health|Mana|Armor|Magic Resistance))(?=\s*(?:\+|\(|$))/gi,
      ' (+$1)'
    )
    .replace(/^((?:\d+(?:\.\d+)?|\.\d+)%\s+(?:(?:bonus|total|base) )?(?:AD|AP|AS))$/i, '(+$1)')
    .trim()
}

type FormulaDirection = 'buff' | 'nerf' | 'adjusted' | 'unchanged' | 'unknown'

export function combinePatchDirections(directions: FormulaDirection[]): FormulaDirection {
  if (directions.includes('unknown') || !directions.length) return 'unknown'
  if (directions.includes('adjusted')) return 'adjusted'
  return directionOf(directions.map((value) => (value === 'buff' ? 1 : value === 'nerf' ? -1 : 0)))
}

function directionOf(changes: number[]): FormulaDirection {
  if (!changes.every(Number.isFinite)) return 'unknown'
  const up = changes.some((delta) => delta > 0)
  const down = changes.some((delta) => delta < 0)
  return up && down ? 'adjusted' : up ? 'buff' : down ? 'nerf' : 'unchanged'
}

/** Split a base/rank expression from additive scaling. Do not conflate
 * different bases (e.g. bonus AD vs. total AD) or units. */
function scalingTerms(value: string) {
  const term =
    /\s*\(\+\s*((?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*(?:\d+(?:\.\d+)?|\.\d+))*)%\s+((?:(?:bonus|total|base) )?(?:AD|AP|AS|Health|Mana|Armor|Magic Resistance))\s*\)$/i
  const terms = new Map<string, string>()
  let base = value
  for (let match = term.exec(base); match; match = term.exec(base)) {
    const basis = match[2].toLowerCase()
    if (terms.has(basis)) return null
    terms.set(basis, match[1])
    base = base.slice(0, match.index).trimEnd()
  }
  if (terms.size) {
    const rankShape = /^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+\b/.exec(base)
    const rankCounts = new Set([
      ...(rankShape ? [rankShape[0].split('/').length] : []),
      ...[...terms.values()].map((ranks) => ranks.split('/').length).filter((count) => count > 1)
    ])
    if (rankCounts.size > 1) return null
  }
  return { base, terms }
}

/** Same non-negative inputs and same units, componentwise dominance only.
 * Shared conditions are held fixed; denominators never become output values.
 * No arbitrary prose, negative coefficients, products, changed bases or guessed
 * conversions. A successful parse alone is not a claim of an overall win-rate effect.
 */
export function comparePatchExpressions(
  before: string,
  after: string,
  sign: number,
  uniform: boolean
): FormulaDirection {
  if (!sign) return 'unknown'
  // A shared positive multiplier preserves direction regardless of the skill.
  // Do not discard a changed multiplier or a different scaling input.
  const multiplier =
    /\s*[x×*]\s*\(\s*\+?1\s*\+\s*(\d+(?:\.\d+)?|\.\d+)\s+per\s+(\d+(?:\.\d+)?|\.\d+)%\s+bonus AS\s*\)$/i
  const aFactor = multiplier.exec(before),
    bFactor = multiplier.exec(after)
  if (aFactor || bFactor) {
    if (
      !aFactor ||
      !bFactor ||
      ![aFactor[1], aFactor[2], bFactor[1], bFactor[2]].map(Number).every(Number.isFinite) ||
      Number(aFactor[2]) <= 0 ||
      Number(aFactor[1]) !== Number(bFactor[1]) ||
      Number(aFactor[2]) !== Number(bFactor[2])
    )
      return 'unknown'
    return comparePatchExpressions(
      before.slice(0, aFactor.index),
      after.slice(0, bFactor.index),
      sign,
      uniform
    )
  }
  const numeric = /\d+(?:\.\d+)?|\.\d+/g
  const stripSharedNotes = (left: string, right: string) => {
    // These are explanatory level/source annotations, not formula operands.
    const notes =
      /\s*\((?:Levels?\s+\d+(?:\s*[/–—-]\s*\d+)+|(?:Scaling with )?Champion Level|based on critical strike chance|Halved for Magic Damage|reduced to 75% value for Magic Damage in Arena)\)/gi
    return left.replace(notes, (note) =>
      right.toLowerCase().includes(note.toLowerCase()) ? '' : note
    )
  }
  const rawBefore = before,
    rawAfter = after
  before = stripSharedNotes(rawBefore, rawAfter)
  after = stripSharedNotes(rawAfter, rawBefore)
  // A fixed condition or multiplier is not an independently changed output.
  for (const suffix of [
    ', twice',
    ', doubled below 40% Maximum Health',
    ", increased by up to 100% based on Sylas' missing health",
    ' of his Maximum Health',
    " target's current Health"
  ]) {
    if (
      before.toLowerCase().endsWith(suffix.toLowerCase()) &&
      after.toLowerCase().endsWith(suffix.toLowerCase())
    ) {
      before = before.slice(0, -suffix.length)
      after = after.slice(0, -suffix.length)
    }
  }
  if (before.endsWith(' for 2 s') && after.endsWith(' for 2 s')) {
    before = before.slice(0, -8)
    after = after.slice(0, -8)
    if (/^\d+$/.test(before) && /^\[\d+ Melee \|\| \d+ Ranged\]$/.test(after))
      before = `[${before} Melee || ${before} Ranged]`
  }
  const safe = (value: string) => {
    if (/^\s*-|\b(?:undefined|NaN|Infinity)\b/.test(value)) return false
    // Level bounds are input domains. Only identical annotations were removed
    // above; a changed/unpaired level horizon must never count as extra output.
    if (/\bLevels?\s+\d/i.test(value)) return false
    // Minus is only a range delimiter, never unary negation/subtraction.
    const withoutRanges = value
      .replace(/post-mitigation/gi, '')
      .replace(/(\d+(?:\.\d+)?|\.\d+)\s*[-–—]\s*(\d+(?:\.\d+)?|\.\d+)/g, '$1 $2')
    if (/[-–—]/.test(withoutRanges)) return false
    // Slash is a rank-list separator or the /Level growth unit, not division
    // of an output by a changed operand (e.g. "20% AP / 2").
    const withoutRanks = value
      .replace(/(?:\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*(?:\d+(?:\.\d+)?|\.\d+))+/g, 'RANK')
      .replace(/\/\s*Level\b/gi, '')
    if (withoutRanks.includes('/')) return false
    // Ordered phrases, not free-form words: every remaining number is a
    // non-negative output coefficient or a fixed "per N" input denominator.
    const rest = value.replace(
      /\b(?:Kicked Champion's Health|Sylas' Bonus Health|Target Maximum Health|Target Missing Health|Maximum Health|Missing Health|current health|bonus AD|total AD|base AD|bonus Health|bonus mana|total armor|base armor|bonus armor|total magic resistance|base magic resistance|bonus magic resistance|magic resistance|AD|AP|AS|armor|health|mana|lethality|Melee|Ranged|Level|per prior stack|per (?:\d+(?:\.\d+)?%?\s+)?(?:bonus AD|bonus health|AP|AS|Chimes|Crit Chance|Bonus Crit Damage)|per Feast|increased damage|Dmg per attack|post-mitigation|capped to|increased to(?: up to)?|to|minimum damage|maximum damage|minimum|maximum|of his Total AS|of Base AD|of target's missing health|true damage|Minion|Monster|s|g|gold|Vulnerable|AH For Immobilizing Abilities|Base AD)\b/gi,
      ''
    )
    return /^[\d\s.%+()\[\]|/,–—-]+$/.test(rest)
  }
  if (!safe(before) || !safe(after)) return 'unknown'
  const leftTerms = scalingTerms(before),
    rightTerms = scalingTerms(after)
  if (!leftTerms || !rightTerms) return 'unknown'
  if (leftTerms.terms.size || rightTerms.terms.size) {
    const added = [...rightTerms.terms.keys()].filter((key) => !leftTerms.terms.has(key))
    const removed = [...leftTerms.terms.keys()].filter((key) => !rightTerms.terms.has(key))
    // A substituted basis is not an added ratio. A missing base is not zero.
    if ((added.length && removed.length) || Boolean(leftTerms.base) !== Boolean(rightTerms.base))
      return 'unknown'
    if (
      added.some(
        (key) =>
          !rightTerms.terms
            .get(key)!
            .split('/')
            .some((part) => Number(part) > 0)
      ) ||
      removed.some(
        (key) =>
          !leftTerms.terms
            .get(key)!
            .split('/')
            .some((part) => Number(part) > 0)
      )
    )
      return 'unknown'
    const base = leftTerms.base
      ? comparePatchExpressions(leftTerms.base, rightTerms.base, sign, true)
      : 'unchanged'
    if (base === 'unknown' || base === 'adjusted') return base
    const keys = new Set([...leftTerms.terms.keys(), ...rightTerms.terms.keys()])
    const components = [
      base,
      ...[...keys].map((key) =>
        comparePatchExpressions(
          leftTerms.terms.get(key) ?? '0',
          rightTerms.terms.get(key) ?? '0',
          sign,
          true
        )
      )
    ]
    return combinePatchDirections(components)
  }
  const denominators = (value: string) =>
    [...value.matchAll(/\bper\s+(\d+(?:\.\d+)?)/gi)].map((m) => m[1])
  if (JSON.stringify(denominators(before)) !== JSON.stringify(denominators(after)))
    return 'unknown' as const
  const descending = (value: string) =>
    [...value.matchAll(/(\d+(?:\.\d+)?|\.\d+)\s*[-–—]\s*(\d+(?:\.\d+)?|\.\d+)/g)].some(
      (m) => Number(m[1]) > Number(m[2])
    )
  if (descending(before) || descending(after)) {
    // Cooldown can decrease with level on both sides.
    if (!(sign < 0 && uniform && descending(before) && descending(after))) return 'unknown'
  }
  const group = /\d+(?:\.\d+)?|\.\d+/
  const groups = new RegExp(`(?:${group.source})(?:\\s*[/–—-]\\s*(?:${group.source}))*`, 'g')
  const skeleton = (value: string) => value.replace(groups, '#').replace(/\s+/g, '').toLowerCase()
  if (skeleton(before) !== skeleton(after)) return 'unknown'
  const left = [...before.matchAll(groups)].map((m) => m[0]),
    right = [...after.matchAll(groups)].map((m) => m[0])
  if (!left.length || left.length !== right.length) return 'unknown' as const
  const changes: number[] = []
  for (let i = 0; i < left.length; i++) {
    const a = (left[i].match(numeric) ?? []).map(Number),
      b = (right[i].match(numeric) ?? []).map(Number)
    const count = Math.max(a.length, b.length)
    const kind = (value: string) =>
      value.includes('/') ? 'rank' : /[-–—]/.test(value) ? 'range' : 'scalar'
    if (a.length > 1 && b.length > 1 && (a.length !== b.length || kind(left[i]) !== kind(right[i])))
      return 'unknown' as const
    if (a.length !== b.length && !(left.length > 1 || uniform)) return 'unknown' as const
    for (let j = 0; j < count; j++)
      changes.push((b[b.length === 1 ? 0 : j] - a[a.length === 1 ? 0 : j]) * sign)
  }
  return directionOf(changes)
}
