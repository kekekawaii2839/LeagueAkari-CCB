import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { nativeGameMetrics, nativeMetricKeys } from '@shared/shards/member-analysis/native-metrics'
import {
  binaryPerformanceMetrics,
  performanceMetricKeys,
  playerPerformanceMetrics
} from '@shared/shards/member-analysis/performance-metrics'

import { memberMetricValue } from './member-metric-values'
import { metricById } from './metrics/catalog'
import { migrateMetricId } from './metrics/migrate'
import { metricIds } from './metrics/scopes'
import { matchSignalMetrics, signalMetricKeys } from './signal-metrics'

/** Both axes offer every metric about a member (design-spec §5 指标下拉): 112. */
export const scatterMetricKeys: readonly string[] = metricIds('member')
/** A catalog metric id. */
export type ScatterMetric = string
// Every row already carries these; the others are read only for the chosen axes.
const rowMetrics = new Set<string>([
  ...performanceMetricKeys,
  ...nativeMetricKeys,
  ...signalMetricKeys
])
/** Not on every scatter row: jungle, whole-team and event metrics, OP.GG and gank windows. */
export const isAddedScatterMetric = (id: string) => !rowMetrics.has(id)
/** Metrics whose value in one match is yes (1) or no (0): 每场散点 fits them as outcomes. */
export const scatterBinaryMetrics: ReadonlySet<string> = new Set([
  ...binaryPerformanceMetrics,
  'laneGankAffectedRate',
  'ownStartRate',
  'invadeStartRate',
  'redStartRate',
  'blueStartRate',
  'grompStartRate',
  'raptorsStartRate',
  'wolvesStartRate',
  'krugsStartRate',
  'level3GankRate',
  'level4GankRate',
  'firstDragonRate'
])
/** The metric's one format (design-spec §4.7). */
export const scatterMetricFormat = (id: string) => metricById(id)?.format ?? 'num'
/** An axis choice held before the catalog maps to its catalog metric; anything else falls back. */
export function scatterAxisMetric(value: unknown, fallback: string) {
  const id = migrateMetricId(value)
  return id !== null && scatterMetricKeys.includes(id) ? id : fallback
}

export function regressScatterGroups(
  rows: { player: string; x: number; y: number }[],
  perMember: boolean,
  binary: boolean
) {
  const groups = new Map<string | null, typeof rows>()
  for (const row of rows) {
    const key = perMember ? row.player : null
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }
  return [...groups].map(([player, input]) => {
    const points = input.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    return {
      player,
      n: points.length,
      missing: input.length - points.length,
      linear: binary ? null : fitScatterLine(points),
      logistic: binary ? fitScatterLogistic(points) : null
    }
  })
}

/**
 * One member in one match, never an aggregate mean. `metrics` adds the values of chosen metrics
 * that not every row carries (see `isAddedScatterMetric`), read from the whole match.
 */
export function matchScatterRow(
  game: MemberAnalysisGame,
  row: MemberAnalysisPlayerGame,
  metrics: readonly string[] = []
) {
  const values = {
    player: row.player,
    role: row.role,
    games: 1,
    gameId: game.gameId,
    date: game.date,
    champion: row.champion,
    result: game.win ? '胜' : '负',
    ...playerPerformanceMetrics(game, row),
    ...nativeGameMetrics(game, row),
    ...matchSignalMetrics(row),
    deaths: row.deaths
  }
  return Object.assign(
    values,
    Object.fromEntries(
      metrics
        .filter(isAddedScatterMetric)
        .map((id) => [id, memberMetricValue([game], row.player, row.role, id)])
    )
  ) as typeof values & Record<string, unknown>
}

export function matchScatterRows(
  games: MemberAnalysisGame[],
  role: string,
  participant = 'all',
  champion = 'all',
  metrics: readonly string[] = []
) {
  return games.flatMap((game) =>
    game.players
      .filter(
        (row) =>
          (role === 'ALL' || row.role === role) &&
          (participant === 'all' || row.player === participant) &&
          (champion === 'all' || row.champion === champion)
      )
      .map((row) => matchScatterRow(game, row, metrics))
  )
}

// Descriptive OLS with an intercept; no inference of independence or causality.
export function fitScatterLine(points: { x: number; y: number }[]) {
  const valid = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (valid.length < 2) return null
  const meanX = valid[0].x + valid.reduce((sum, p) => sum + p.x - valid[0].x, 0) / valid.length
  const meanY = valid[0].y + valid.reduce((sum, p) => sum + p.y - valid[0].y, 0) / valid.length
  let xx = 0,
    yy = 0,
    xy = 0
  for (const p of valid) {
    xx += (p.x - meanX) ** 2
    yy += (p.y - meanY) ** 2
    xy += (p.x - meanX) * (p.y - meanY)
  }
  if (xx === 0) return null
  const slope = xy / xx
  const r = yy === 0 ? null : Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)))
  return {
    slope,
    intercept: meanY - slope * meanX,
    r,
    rSquared: r === null ? null : r * r,
    minX: Math.min(...valid.map((p) => p.x)),
    maxX: Math.max(...valid.map((p) => p.x)),
    n: valid.length
  }
}

/** Unpenalized binary logistic MLE (intercept + one standardized predictor).
 * McFadden pseudo-R² compares log likelihood with an intercept-only model.
 * No Wald intervals/p-values: observations may share a match or member.
 */
export type LogisticFitFailure =
  | 'insufficient-sample'
  | 'constant-outcome'
  | 'constant-predictor'
  | 'separation'
  | 'unstable'
  | 'not-converged'

export function fitScatterLogistic(points: { x: number; y: number }[]) {
  const unavailable = (reason: LogisticFitFailure) => ({ status: 'unavailable' as const, reason })
  const rows = points.filter((p) => Number.isFinite(p.x) && (p.y === 0 || p.y === 1))
  if (rows.length < 3) return unavailable('insufficient-sample')
  const wins = rows.filter((p) => p.y === 1).map((p) => p.x)
  const losses = rows.filter((p) => p.y === 0).map((p) => p.x)
  if (!wins.length || !losses.length) return unavailable('constant-outcome')
  const minX = Math.min(...rows.map((p) => p.x)),
    maxX = Math.max(...rows.map((p) => p.x))
  if (minX === maxX) return unavailable('constant-predictor')
  if (Math.max(...losses) <= Math.min(...wins) || Math.max(...wins) <= Math.min(...losses))
    return unavailable('separation')
  const center = rows[0].x + rows.reduce((sum, p) => sum + p.x - rows[0].x, 0) / rows.length
  const scale = Math.sqrt(rows.reduce((sum, p) => sum + (p.x - center) ** 2, 0) / rows.length)
  const z = rows.map((p) => ({ x: (p.x - center) / scale, y: p.y }))
  const sigmoid = (eta: number) =>
    eta >= 0 ? 1 / (1 + Math.exp(-eta)) : Math.exp(eta) / (1 + Math.exp(eta))
  const softplus = (v: number) => Math.max(v, 0) + Math.log1p(Math.exp(-Math.abs(v)))
  const likelihood = (a: number, b: number) =>
    z.reduce((sum, p) => sum - softplus(p.y === 1 ? -(a + b * p.x) : a + b * p.x), 0)
  let a = Math.log(wins.length / losses.length),
    b = 0
  const nullLikelihood = likelihood(a, 0)
  let converged = false
  for (let iteration = 0; iteration < 100; iteration++) {
    let ga = 0,
      gb = 0,
      haa = 0,
      hab = 0,
      hbb = 0
    for (const p of z) {
      const probability = sigmoid(a + b * p.x),
        w = probability * (1 - probability)
      ga += p.y - probability
      gb += (p.y - probability) * p.x
      haa += w
      hab += w * p.x
      hbb += w * p.x * p.x
    }
    const determinant = haa * hbb - hab * hab
    if (determinant <= 1e-14) return unavailable('unstable')
    const da = (hbb * ga - hab * gb) / determinant,
      db = (haa * gb - hab * ga) / determinant
    if (Math.max(Math.abs(da), Math.abs(db)) < 1e-8) {
      converged = true
      break
    }
    let step = 1
    const before = likelihood(a, b)
    while (step > 1e-8 && likelihood(a + step * da, b + step * db) < before - 1e-12) step /= 2
    if (step <= 1e-8) return unavailable('not-converged')
    a += step * da
    b += step * db
  }
  if (!converged) return unavailable('not-converged')
  return {
    status: 'available' as const,
    n: rows.length,
    wins: wins.length,
    losses: losses.length,
    minX,
    maxX,
    slope: b / scale,
    intercept: a - (b * center) / scale,
    pseudoRSquared: Math.max(0, 1 - likelihood(a, b) / nullLikelihood),
    predict: (x: number) => sigmoid(a + (b * (x - center)) / scale)
  }
}
