import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'

import { isIdentifiedChampion } from './champion-pools'
import { memberOrder } from './visualization'

/** Metrics shown for a selected champion. Formulas match `aggregateRoles`:
 * KDA pools kills, assists and deaths; per-minute rates pool value and minutes;
 * shares and 15-minute differences average known per-game values; first-blood
 * participation counts known booleans. Missing observations never become zero. */
export const CHAMPION_DETAIL_CORE_METRICS = [
  'kda',
  'kp',
  'damageShare',
  'cspm',
  'vspm',
  'takenShare'
] as const
export const CHAMPION_DETAIL_EARLY_METRICS = ['gd15', 'csd15', 'fbRate'] as const
export const CHAMPION_DETAIL_MEMBER_METRICS = ['kda', 'gd15'] as const
export type ChampionDetailMetric =
  (typeof CHAMPION_DETAIL_CORE_METRICS)[number] | (typeof CHAMPION_DETAIL_EARLY_METRICS)[number]
/** `validGames` is the metric's own known population; `events` is set for event rates. */
export type ChampionMetricSummary = { value: number | null; validGames: number; events?: number }
export type ChampionMetricSet = Record<ChampionDetailMetric, ChampionMetricSummary>

const known = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0)
function meanOf(
  rows: MemberAnalysisPlayerGame[],
  pick: (row: MemberAnalysisPlayerGame) => unknown
) {
  const values = rows.map(pick).filter(known)
  return { value: values.length ? total(values) / values.length : null, validGames: values.length }
}
function perMinute(
  rows: MemberAnalysisPlayerGame[],
  pick: (row: MemberAnalysisPlayerGame) => unknown
) {
  const valid = rows.filter((row) => known(pick(row)) && known(row.minutes))
  const minutes = total(valid.map((row) => row.minutes))
  return {
    value: minutes > 0 ? total(valid.map((row) => pick(row) as number)) / minutes : null,
    validGames: valid.length
  }
}

export function summarizeChampionRows(rows: MemberAnalysisPlayerGame[]): ChampionMetricSet {
  const combat = rows.filter((row) => known(row.kills) && known(row.deaths) && known(row.assists))
  const firstBlood = rows.filter((row) => typeof row.fbPart === 'boolean')
  const firstBloodEvents = firstBlood.filter((row) => row.fbPart).length
  return {
    kda: {
      value: combat.length
        ? (total(combat.map((row) => row.kills!)) + total(combat.map((row) => row.assists!))) /
          Math.max(1, total(combat.map((row) => row.deaths!)))
        : null,
      validGames: combat.length
    },
    kp: meanOf(rows, (row) => row.kp),
    damageShare: meanOf(rows, (row) => row.damageShare),
    cspm: perMinute(rows, (row) => row.cs),
    vspm: perMinute(rows, (row) => row.vision),
    takenShare: meanOf(rows, (row) => row.takenShare),
    gd15: meanOf(rows, (row) => row.gd15),
    csd15: meanOf(rows, (row) => row.csd15),
    fbRate: {
      value: firstBlood.length ? firstBloodEvents / firstBlood.length : null,
      validGames: firstBlood.length,
      events: firstBloodEvents
    }
  }
}

const uniqueGames = (input: MemberAnalysisGame[]) => [
  ...new Map(input.map((game) => [game.gameId, game])).values()
]
const matchesRole = (row: MemberAnalysisPlayerGame, role: string) =>
  role === 'all' || row.role === role
/** One row per member and match for the champion; duplicate member rows are ignored. */
function championRows(game: MemberAnalysisGame, champion: string, role: string) {
  const seen = new Set<string>()
  return game.players.filter((row) => {
    if (row.champion !== champion || !matchesRole(row, role)) return false
    const key = typeof row.player === 'string' ? row.player : ''
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Same public sample and local role as the list; one appearance per member/match. */
export function aggregateChampionMembers(
  input: MemberAnalysisGame[],
  champion: string,
  role: string,
  members: { gameName: string; tagLine: string }[] = []
) {
  const rows = new Map<
    string,
    { player: string; games: number; wins: number; rows: MemberAnalysisPlayerGame[] }
  >()
  for (const game of uniqueGames(input)) {
    for (const appearance of championRows(game, champion, role)) {
      const player = appearance.player
      if (typeof player !== 'string' || !player.trim()) continue
      const row = rows.get(player) ?? { player, games: 0, wins: 0, rows: [] }
      row.games++
      row.wins += Number(game.win)
      row.rows.push(appearance)
      rows.set(player, row)
    }
  }
  return memberOrder([...rows.keys()], members).map((player) => {
    const { rows: appearances, ...row } = rows.get(player)!
    const metrics = summarizeChampionRows(appearances)
    return {
      ...row,
      losses: row.games - row.wins,
      winRate: row.wins / row.games,
      kda: metrics.kda,
      gd15: metrics.gd15
    }
  })
}

export type ChampionRecentGame = {
  gameId: number
  timestamp: number
  date: string | null
  player: string
  kills: number | null
  deaths: number | null
  assists: number | null
  gd15: number | null
  side: MemberAnalysisGame['side'] | null
  win: boolean
}
export type ChampionDetail = {
  games: number
  wins: number
  metrics: ChampionMetricSet
  /** Every member row of the same role in the same sample, this champion included. */
  baseline: ChampionMetricSet
  sides: { side: MemberAnalysisGame['side']; games: number; wins: number }[]
  patches: { patch: string | null; games: number; wins: number }[]
  /** Other configured members' champions in these matches; non-members are not collected. */
  teammates: { champion: string; role: string; games: number; wins: number }[]
  recent: ChampionRecentGame[]
}

const patchParts = (patch: string | null) =>
  (patch ?? '').split('.').map((part) => Number.parseInt(part, 10))
const comparePatchesDescending = (a: string | null, b: string | null) => {
  if (a === null || b === null) return Number(a === null) - Number(b === null)
  const left = patchParts(a),
    right = patchParts(b)
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (right[index] || 0) - (left[index] || 0)
    if (difference) return difference
  }
  return b.localeCompare(a)
}
const finiteOrNull = (value: unknown) => (known(value) ? value : null)

/** Descriptive detail for one champion–role row of the local tier list.
 * Match counts follow the tier list (own-team incidence per match); metrics use
 * one row per member and match. Nothing here forecasts or ranks ability. */
export function aggregateChampionDetail(
  input: MemberAnalysisGame[],
  champion: string,
  role: string
): ChampionDetail {
  const games = uniqueGames(input)
  const appearances = games
    .map((game) => ({ game, rows: championRows(game, champion, role) }))
    .filter((entry) => entry.rows.length)
  const rowsOf = (entries: typeof appearances) => entries.flatMap((entry) => entry.rows)
  const winsOf = (entries: { game: MemberAnalysisGame }[]) =>
    entries.filter((entry) => entry.game.win).length
  const patches = new Map<string | null, { patch: string | null; games: number; wins: number }>()
  const teammates = new Map<
    string,
    { champion: string; role: string; games: number; wins: number }
  >()
  for (const { game } of appearances) {
    const patch = typeof game.patch === 'string' && game.patch.trim() ? game.patch : null
    const group = patches.get(patch) ?? { patch, games: 0, wins: 0 }
    group.games++
    group.wins += Number(game.win)
    patches.set(patch, group)
    const seen = new Set<string>()
    for (const row of game.players) {
      const isChampion = row.champion === champion && matchesRole(row, role)
      if (isChampion || !isIdentifiedChampion(row.champion)) continue
      const key = `${row.role}:${row.champion}`
      if (seen.has(key)) continue
      seen.add(key)
      const mate = teammates.get(key) ?? {
        champion: row.champion,
        role: row.role,
        games: 0,
        wins: 0
      }
      mate.games++
      mate.wins += Number(game.win)
      teammates.set(key, mate)
    }
  }

  return {
    games: appearances.length,
    wins: winsOf(appearances),
    metrics: summarizeChampionRows(rowsOf(appearances)),
    baseline: summarizeChampionRows(
      games.flatMap((game) => game.players.filter((row) => matchesRole(row, role)))
    ),
    sides: (['Blue', 'Red'] as const).map((side) => {
      const entries = appearances.filter((entry) => entry.game.side === side)
      return { side, games: entries.length, wins: winsOf(entries) }
    }),
    patches: [...patches.values()].sort((a, b) => comparePatchesDescending(a.patch, b.patch)),
    teammates: [...teammates.values()].sort(
      (a, b) =>
        b.games - a.games ||
        b.wins - a.wins ||
        a.role.localeCompare(b.role) ||
        a.champion.localeCompare(b.champion)
    ),
    recent: appearances
      .flatMap(({ game, rows }) =>
        rows.map((row) => ({
          gameId: game.gameId,
          timestamp: finiteOrNull(game.timestamp) ?? 0,
          date: typeof game.date === 'string' ? game.date : null,
          player: typeof row.player === 'string' ? row.player : '',
          kills: finiteOrNull(row.kills),
          deaths: finiteOrNull(row.deaths),
          assists: finiteOrNull(row.assists),
          gd15: finiteOrNull(row.gd15),
          side: game.side === 'Blue' || game.side === 'Red' ? game.side : null,
          win: game.win
        }))
      )
      .sort((a, b) => b.timestamp - a.timestamp || b.gameId - a.gameId)
  }
}

export const LOCAL_TIER_MIN_GAMES = 5
// Frozen research approximation approved for the local experimental view.
// Ratios are 0–1. These are not OP.GG's disclosed formula or calibrated local strength.
export const LOCAL_TIER_Z_THRESHOLDS = [
  1.0896779694143466, 0.7358214070323733, 0.14122038570662537, -0.9086324054830011
] as const
export const LOCAL_TIER_OP_MIN_Z = 1.723324584676854
export const LOCAL_TIER_OP_MIN_GAP_Z = 0.5320278458965939
const tierRoles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
export type LocalTierRow = {
  key: string
  role: string
  champion: string
  championId: number | null
  games: number
  wins: number
  winRate: number
  pickRate: number
  score: number | null
  tier: number | null
  zScore: number | null
  unratedReason: 'low-sample' | 'unknown-champion' | 'no-variation' | null
}

const compareScores = (a: LocalTierRow, b: LocalTierRow) =>
  Number(a.score === null) - Number(b.score === null) ||
  (b.score ?? -Infinity) - (a.score ?? -Infinity) ||
  b.games - a.games ||
  (a.championId ?? Infinity) - (b.championId ?? Infinity) ||
  a.key.localeCompare(b.key)

export type LocalTierResult = {
  rows: LocalTierRow[]
  games: number
  unknownGames: number
  baseWinRate: number
}

/** Descriptive local ranking, not OP.GG's proprietary algorithm or a forecast.
 * Picks count own-team match incidence (not 10-player slots); all-role rates
 * may sum above 100%. Duplicate input matches count once. Unmatched champion
 * identities are excluded from the tier population.
 * Score = 100 * raw WR + 1.9 * ln(pick rate), standardized across eligible
 * champions in the selected role/sample with population SD. Frozen z cutoffs
 * yield unequal tiers; only a sufficiently separated top score may become OP.
 * Equal scores share a tier; zero variation (including a sole eligible row)
 * remains ungraded. The all-role view merges independently rated role rows,
 * never pools different roles into an unsupported cross-role score population.
 */
export function aggregateChampionTiers(
  input: MemberAnalysisGame[],
  role: string,
  championId: (name: string) => number | null
): LocalTierResult {
  // Published renderer games have unique gameIds: main rejects cross-server
  // ambiguity before publication, and does not expose server identifiers here.
  const games = [...new Map(input.map((game) => [game.gameId, game])).values()].filter((game) =>
    game.players.some((row) => role === 'all' || row.role === role)
  )
  const baseWinRate = games.length ? games.filter((game) => game.win).length / games.length : 0
  if (role === 'all') {
    const groups = tierRoles.map((group) => aggregateChampionTiers(games, group, championId))
    return {
      rows: groups
        .flatMap((group) => group.rows)
        .sort((a, b) => (a.tier ?? 6) - (b.tier ?? 6) || compareScores(a, b)),
      games: games.length,
      unknownGames: games.filter((game) =>
        game.players.some((row) => !isIdentifiedChampion(row.champion))
      ).length,
      baseWinRate
    }
  }
  const rows = new Map<string, { champion: string; games: number; wins: number }>()
  let unknownGames = 0
  for (const game of games) {
    const matching = game.players.filter((row) => role === 'all' || row.role === role)
    if (matching.some((row) => !isIdentifiedChampion(row.champion))) unknownGames++
    for (const champion of new Set(
      matching.map((row) => row.champion).filter(isIdentifiedChampion)
    )) {
      const row = rows.get(champion) ?? { champion, games: 0, wins: 0 }
      row.games++
      row.wins += Number(game.win)
      rows.set(champion, row)
    }
  }
  const result: LocalTierRow[] = [...rows.values()].map((row) => {
    const id = championId(row.champion)
    const knownId = id !== null && Number.isSafeInteger(id) && id > 0 ? id : null
    const pickRate = row.games / games.length
    const unratedReason =
      row.games < LOCAL_TIER_MIN_GAMES ? 'low-sample' : knownId === null ? 'unknown-champion' : null
    const score =
      unratedReason === null ? 100 * (row.wins / row.games) + 1.9 * Math.log(pickRate) : null
    return {
      ...row,
      key: `${role}:${row.champion}`,
      role,
      championId: knownId,
      winRate: row.wins / row.games,
      pickRate,
      score,
      tier: null,
      zScore: null,
      unratedReason
    }
  })
  result.sort(compareScores)
  const eligible = result.filter((row) => row.score !== null)
  const mean = eligible.reduce((sum, row) => sum + row.score!, 0) / (eligible.length || 1)
  const variance =
    eligible.reduce((sum, row) => sum + (row.score! - mean) ** 2, 0) / (eligible.length || 1)
  const deviation = Math.sqrt(variance)
  if (deviation > 0 && eligible.some((row) => row.score !== eligible[0].score)) {
    for (const row of eligible) {
      row.zScore = (row.score! - mean) / deviation
      const band = LOCAL_TIER_Z_THRESHOLDS.findIndex((threshold) => row.zScore! >= threshold)
      row.tier = band < 0 ? 5 : band + 1
    }
    if (
      eligible.length > 1 &&
      eligible[0].zScore! >= LOCAL_TIER_OP_MIN_Z &&
      (eligible[0].score! - eligible[1].score!) / deviation >= LOCAL_TIER_OP_MIN_GAP_Z
    ) {
      eligible[0].tier = 0
    }
  } else {
    for (const row of eligible) row.unratedReason = 'no-variation'
  }
  return {
    rows: result,
    games: games.length,
    unknownGames,
    baseWinRate
  }
}
