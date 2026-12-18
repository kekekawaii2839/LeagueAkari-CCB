export type VisualTone = 'blue' | 'red' | 'positive' | 'negative' | 'neutral'

export const finiteOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

export const formatSigned = (value: unknown, digits = 0) => {
  const number = finiteOrNull(value)
  if (number === null) return '—'
  const formatted = Math.abs(number).toFixed(digits)
  // An exact zero is written 0 without decimals and without a sign.
  return number > 0 ? `+${formatted}` : number < 0 ? `−${formatted}` : '0'
}

export const percentWidth = (value: unknown, max = 1) => {
  const number = finiteOrNull(value)
  return number === null || max <= 0
    ? 0
    : Math.min(100, Math.max(0, (Math.abs(number) / max) * 100))
}

export const metricTone = (value: unknown): VisualTone => {
  const number = finiteOrNull(value)
  return number === null || number === 0 ? 'neutral' : number > 0 ? 'positive' : 'negative'
}

/**
 * Win-rate colour (design-spec §3.2 neutral band): judged on the displayed one-decimal
 * percentage, so the colour always agrees with the text. 49.0%–51.0% inclusive is neutral;
 * above is positive (green), below is negative (red). Not for 同队偏差 or series colours.
 */
export const winRateTone = (rate: unknown): VisualTone => {
  const number = finiteOrNull(rate)
  if (number === null) return 'neutral'
  const shown = Number((number * 100).toFixed(1))
  return shown > 51 ? 'positive' : shown < 49 ? 'negative' : 'neutral'
}

/** The page class for {@link winRateTone}: ma-positive, ma-negative or none. */
export const winRateClass = (rate: unknown) => {
  const tone = winRateTone(rate)
  return tone === 'positive' ? 'ma-positive' : tone === 'negative' ? 'ma-negative' : ''
}

// Game win rates (overall or within a role pair, champion, patch, tier or rank group) and the
// 资源团 fight win rate, with or without a `scope:` prefix. 同队偏差's baseline is not one.
const WIN_RATE_KEY =
  /(^|:)(winRate|objectiveFightWinRate|rolePairWinRate|championWinRate|versionWinRate|tierWinRate|rankTierWinRate)$/
/** Whether a metric key names a win rate, which takes {@link winRateTone}. */
export const isWinRateKey = (key: string) => WIN_RATE_KEY.test(key)

const RATE_MARK = '\u0001'
/**
 * Splits a translated phrase around its rate, keeping the locale's word order, so only the
 * number takes the win-rate colour: `{{ p.before }}<span :class>{{ p.value }}</span>{{ p.after }}`.
 */
export const rateSegments = (phrase: (rate: string) => string, value: string) => {
  const [before = '', after = ''] = phrase(RATE_MARK).split(RATE_MARK)
  return { before, value, after }
}

export const wilsonInterval = (wins: number, games: number, z = 1.96) => {
  if (!Number.isFinite(wins) || !Number.isFinite(games) || games <= 0) return null
  const boundedWins = Math.min(games, Math.max(0, wins))
  const rate = boundedWins / games
  const z2 = z * z
  const denominator = 1 + z2 / games
  const center = (rate + z2 / (2 * games)) / denominator
  const margin = (z * Math.sqrt((rate * (1 - rate) + z2 / (4 * games)) / games)) / denominator
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) }
}

export const scatterDomain = (values: unknown[]) => {
  const valid = values.map(finiteOrNull).filter((value): value is number => value !== null)
  if (!valid.length) return { min: 0, max: 1 }
  const min = Math.min(...valid)
  const max = Math.max(...valid)
  if (min === max) {
    const padding = Math.abs(min) * 0.1 || 1
    return { min: min - padding, max: max + padding }
  }
  const padding = (max - min) * 0.08
  return { min: min - padding, max: max + padding }
}

// Win rates are fractions. Bound only the display domain, never the observations.
// Retain scatter padding inside [0, 1]; wholly out-of-range input must not
// create an inverted/zero-span axis or be repaired into valid endpoint points.
export const scatterWinRateDomain = (values: unknown[]) => {
  const domain = scatterDomain(values)
  const min = Math.max(0, domain.min)
  const max = Math.min(1, domain.max)
  return min < max ? { min, max } : { min: 0, max: 1 }
}

export const scatterPosition = (
  value: unknown,
  domain: { min: number; max: number },
  start: number,
  size: number,
  invert = false
) => {
  const number = finiteOrNull(value)
  const ratio = number === null ? 0.5 : (number - domain.min) / (domain.max - domain.min || 1)
  return start + (invert ? 1 - ratio : ratio) * size
}

const fixedRoles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
export const fixedFiveRoster = <T extends { role: string }>(players: T[]) =>
  fixedRoles
    .map((role) => players.find((player) => player.role === role))
    .filter((player): player is T => Boolean(player))
    .slice(0, 5)

export const memberOrder = (names: string[], members: { gameName: string; tagLine: string }[]) => {
  const order = new Map(
    members.map((member, index) => [`${member.gameName}#${member.tagLine}`, index])
  )
  return [...names].sort(
    (a, b) =>
      (order.get(a) ?? members.length) - (order.get(b) ?? members.length) ||
      a.localeCompare(b, 'zh-CN')
  )
}

export const identicalRosters = (games: { players: { player: string }[] }[]) => {
  if (!games.length) return false
  const roster = (game: (typeof games)[number]) =>
    JSON.stringify([...new Set(game.players.map((p) => p.player))].sort())
  return games.every((game) => roster(game) === roster(games[0]))
}

// Group coincident marks without moving their measured coordinates.
export const groupScatterPoints = <T extends { x: number; y: number }>(points: T[]) => {
  const groups: { x: number; y: number; rows: T[] }[] = []
  for (const point of points) {
    const found = groups.find(
      (group) => Math.hypot(group.x - point.x, group.y - point.y) < 0.000001
    )
    if (found) found.rows.push(point)
    else groups.push({ x: point.x, y: point.y, rows: [point] })
  }
  return groups
}
