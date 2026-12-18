import {
  canonicalPatchExpression,
  combinePatchDirections,
  comparePatchExpressions
} from './patch-change-metrics'

const decimal = /(?:\d+(?:\.\d+)?|\.\d+)/.source
const compare = (a: string, b: string, sign = 1) =>
  comparePatchExpressions(canonicalPatchExpression(a), canonicalPatchExpression(b), sign, false)
const scalar = (a: number, b: number, sign = 1) =>
  [a, b].every(Number.isFinite)
    ? Math.abs(a - b) <= 4 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b))
      ? 'unchanged'
      : (b - a) * sign > 0
        ? 'buff'
        : 'nerf'
    : 'unknown'

/** Restricted recurring formula shapes with named, aligned dimensions.
 * A partial match is not evidence: finish matching both sides and their units. */
export function comparePatchComponents(label: string, before: string, after: string) {
  if (label === 'cooldown') {
    const targets = new RegExp(
      '^(' +
        decimal +
        ')\\s*s when used on (non-champions|champions) and (' +
        decimal +
        ')\\s*s?\\s*when used on (non-champions|champions)$',
      'i'
    ).exec(before)
    const common = new RegExp('^(' + decimal + ')\\s*s at all points$', 'i').exec(after)
    if (targets && common && targets[2].toLowerCase() !== targets[4].toLowerCase())
      return combinePatchDirections([
        scalar(Number(targets[1]), Number(common[1]), -1),
        scalar(Number(targets[3]), Number(common[1]), -1)
      ])
  }

  if (label === 'armor and magic resistance') {
    const anchored = new RegExp('^(' + decimal + ')\\s*\\(\\+(' + decimal + ')% bonus\\)$', 'i')
    const a = anchored.exec(before),
      b = anchored.exec(after)
    if (a && b) return combinePatchDirections([scalar(+a[1], +b[1]), scalar(+a[2], +b[2])])
  }

  if (label === 'health') {
    const relative = new RegExp(
      '^(' + decimal + ')% of (melee minion|ranged minion)(?: health)?$',
      'i'
    )
    const a = relative.exec(before),
      b = relative.exec(after)
    if (a && b && a[2].toLowerCase() === b[2].toLowerCase()) return scalar(+a[1], +b[1])
  }

  if (label === 'crit increase') {
    const conditioned = new RegExp(
      '^(' + decimal + ')% \\(\\+(' + decimal + ")% from ([a-z][a-z '’-]{0,60})\\)$",
      'i'
    )
    const a = conditioned.exec(before),
      b = conditioned.exec(after)
    if (a && b && a[3].toLowerCase() === b[3].toLowerCase())
      return combinePatchDirections([scalar(+a[1], +b[1]), scalar(+a[2], +b[2])])
  }

  if (/^(?:physical |magic |true )?damage$/.test(label)) {
    // Independent base and count-scaled contribution; compare coefficients
    // within each term, not against another term with the same AD basis.
    const perUnit = /^(.+\))\s+\+\s+(\d.+)\s+per (packmate|summon|turret)$/i
    const a = perUnit.exec(before),
      b = perUnit.exec(after)
    if (a && b && a[3].toLowerCase() === b[3].toLowerCase())
      return combinePatchDirections([compare(a[1], b[1]), compare(a[2], b[2])])
  }

  if (/^(?:on-hit|on-attack)\s*\/\s*(?:poison|burn|bleed) per tick scaling$/.test(label)) {
    const terms = new RegExp(
      '^\\(\\s*\\+(' +
        decimal +
        ')% (bonus AD|total AD|AP)\\s*/\\s*\\+(' +
        decimal +
        ')% (bonus AD|total AD|AP)\\s*\\)$',
      'i'
    )
    const a = terms.exec(before),
      b = terms.exec(after)
    if (
      a &&
      b &&
      a[2].toLowerCase() === b[2].toLowerCase() &&
      a[4].toLowerCase() === b[4].toLowerCase()
    )
      return combinePatchDirections([scalar(+a[1], +b[1]), scalar(+a[3], +b[3])])
  }

  if (/^(?:bonus )?(?:magic |physical |true )?damage on [qwer]$/.test(label)) {
    const unscaled = new RegExp('^(' + decimal + ')% of (passive stacks|stacks)$', 'i')
    const critScaled = new RegExp(
      '^(' +
        decimal +
        ')%\\s*\\*\\s*\\(1\\s*\\+\\s*\\(Crit Chance\\s*\\*\\s*(' +
        decimal +
        ')\\s*\\*\\s*\\(1\\s*\\+\\s*Bonus Crit Damage\\)\\)\\)? of (passive stacks|stacks)$',
      'i'
    )
    const a = unscaled.exec(before),
      b = critScaled.exec(after)
    if (
      a &&
      b &&
      a[2].toLowerCase() === b[3].toLowerCase() &&
      [+a[1], +b[1], +b[2]].every(Number.isFinite)
    ) {
      // Crit chance is 0–100%. At zero bonus crit damage these two inputs
      // can prove mixed direction. They cannot establish a blanket nerf:
      // other builds may have an unreported bonus-crit-damage ceiling.
      const zeroCrit = scalar(+a[1], +b[1])
      const fullCrit = scalar(+a[1], +b[1] * (1 + +b[2]))
      if (zeroCrit === 'nerf' && fullCrit === 'buff') return 'adjusted'
      if (zeroCrit === 'buff' || (zeroCrit === 'unchanged' && fullCrit === 'buff')) return 'buff'
    }
  }

  if (/^(?:[\w ]+ - )?omnivamp per stack$/.test(label)) {
    const capped = new RegExp(
      '^(' + decimal + ')% per (takedown|kill|hit), up to (\\d+) stacks max$',
      'i'
    )
    const a = capped.exec(before),
      b = capped.exec(after)
    if (a && b && a[2].toLowerCase() === b[2].toLowerCase() && +a[3] > 0 && +b[3] > 0) {
      // Piecewise-linear with a common zero and at most two breakpoints.
      return combinePatchDirections(
        [1, +a[3], +b[3]].map((count) =>
          scalar(+a[1] * Math.min(count, +a[3]), +b[1] * Math.min(count, +b[3]))
        )
      )
    }
  }

  // Shared triggered effect -> explicitly scoped ranged/melee change with the
  // other branch unchanged. Only compare known beneficial movement/attack speed.
  const speedBundle = new RegExp(
    '^On ulting, (' +
      decimal +
      ')% bonus AS and (' +
      decimal +
      ')% bonus MS for (' +
      decimal +
      ')\\s*(?:s|seconds?)$',
    'i'
  )
  const scopedSpeedBundle = new RegExp(
    '^(ranged|melee): (' +
      decimal +
      ')% bonus AS and (' +
      decimal +
      ')% bonus MS for (' +
      decimal +
      ')\\s*(?:s|seconds?) \\(unchanged for (ranged|melee)\\)$',
    'i'
  )
  const shared = speedBundle.exec(before)
  const scoped = scopedSpeedBundle.exec(after)
  if (shared && scoped && scoped[1].toLowerCase() !== scoped[5].toLowerCase())
    return combinePatchDirections([
      scalar(+shared[1], +scoped[2]),
      scalar(+shared[2], +scoped[3]),
      scalar(+shared[3], +scoped[4])
    ])

  if (label === 'move speed' || label === 'movement speed') {
    const timedBranches = new RegExp(
      '^\\[(' +
        decimal +
        ')% (melee|ranged)\\s*\\|{1,2}\\s*(' +
        decimal +
        ')% (melee|ranged)\\] for (' +
        decimal +
        ')\\s*(?:s|seconds?)$',
      'i'
    )
    const a = timedBranches.exec(before),
      b = timedBranches.exec(after)
    if (
      a &&
      b &&
      a[2].toLowerCase() !== a[4].toLowerCase() &&
      b[2].toLowerCase() !== b[4].toLowerCase()
    ) {
      const [first, second] =
        a[2].toLowerCase() === b[2].toLowerCase() ? [b[1], b[3]] : [b[3], b[1]]
      return combinePatchDirections([
        scalar(+a[1], +first),
        scalar(+a[3], +second),
        scalar(+a[5], +b[5])
      ])
    }
  }
  return null
}
