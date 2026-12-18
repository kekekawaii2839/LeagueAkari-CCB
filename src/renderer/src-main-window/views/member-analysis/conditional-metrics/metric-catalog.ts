import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import { nativeGameMetrics } from '@shared/shards/member-analysis/native-metrics'
import type { RankQueue, RankValue } from '@shared/shards/member-analysis/opponent-ranks'
import {
  type PerformanceMetric,
  performanceMetricKeys,
  playerPerformanceMetrics
} from '@shared/shards/member-analysis/performance-metrics'

import {
  aggregateChampions,
  aggregateConversion,
  aggregateJungle,
  aggregatePairs,
  aggregateRoles,
  aggregateSynergy
} from '../analytics'
import { aggregateChampionTiers } from '../champion-tier'
import { type RolePairLocation, rolePairEvidence } from '../combination-navigation'
import { type EventMetric, eventSections } from '../event-results'
import { memberRoleEvidenceGames } from '../evidence-selection'
import { jungleGroups, roleMetricGroups } from '../metric-defs'
import { summarizeOpponentRanks } from '../opponent-ranks/analysis'
import {
  type ScatterMetric,
  fitScatterLine,
  fitScatterLogistic,
  matchScatterRows
} from '../scatter-analysis'
import { isSignalMetric, signalValue } from '../signal-metrics'
import {
  TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS,
  type TeamfightOverviewEntry,
  buildTeamfightOverview
} from '../teamfight/overview-domain'

export type Player = MemberAnalysisPlayerGame
export type Subject = {
  player?: string
  role?: Player['role']
  champion?: string
  partner?: string
  patch?: string
  championId?: (champion: string) => number | null
  queue?: RankQueue
  tier?: RankValue['tier']
  fightPeriod?: 'early' | 'middle' | 'late'
  fightEntries?: ReadonlyMap<number, TeamfightOverviewEntry>
  rolePair?: RolePairLocation
  scatterX?: ScatterMetric
  scatterY?: ScatterMetric
}
export type ExtraMetric =
  `member:${string}` | `jungle:${string}` | `event:${string}` | `group:${string}`

const roleKeys = [...new Set(Object.values(roleMetricGroups).flatMap((group) => group.columns))]
const jungleKeys = [
  ...new Set(Object.values(jungleGroups).flatMap((group) => group.columns))
].filter((key) => key !== 'startDistribution')
const teamfightFields = {
  fightWaves: 'waves',
  fightWavesPerGame: 'wavesPerGame',
  fightAverageKillDiff: 'averageKillDiff',
  fightAhead: 'ahead',
  fightEven: 'even',
  fightBehind: 'behind'
} as const
/** 分路组合 values: the role-pair aggregate's field. Names and formats are the catalog's. */
const pairFields = {
  rolePairGames: 'games',
  rolePairWinRate: 'winRate',
  rolePairCounter: 'counterMean',
  rolePairUpperGold: 'upperGold15',
  rolePairBotGold: 'botGold15',
  rolePairGold20: 'gold20Diff',
  rolePairTower20: 'tower20Diff',
  rolePairDragon15: 'dragon15Diff',
  rolePairGrub15: 'grub15Diff',
  rolePairFight15: 'objectiveFight15Diff'
} as const
const groupKeys = [
  'championPickRate',
  'championWinRate',
  'championGames',
  'championWins',
  'championBlueGames',
  'championBlueWins',
  'championRedGames',
  'championRedWins',
  'synergyBaseline',
  'synergyObservedDifference',
  'versionWinRate',
  'versionGames',
  'tierPickRate',
  'tierWinRate',
  'tierScore',
  'tierGrade',
  'rankTierAppearances',
  'rankTierWinRate',
  'rankRatedGames',
  'rankProvisional',
  'rankUnranked',
  'scatterPearson',
  'scatterSlope',
  'scatterRSquared',
  'scatterLogisticFit'
] as const
/** Event totals: counted per match, named in the catalog. */
const eventCounts = [
  'killEpisodes',
  'convertedKillEpisodes',
  'killToEpicEpisodes',
  'killToTowerEpisodes',
  'deathEpisodes',
  'highCostDeathEpisodes',
  'cleanObjectives',
  'objectiveFightSamples',
  'objectiveFightWins',
  'tradedEnemyObjectives'
] as const
export const eventDefinitions = new Map<string, EventMetric>([
  ...eventSections
    .flatMap((section) => [...section.metrics, ...section.extra])
    .map((metric) => [metric.key, metric] as const),
  ...eventCounts.map((key): [string, EventMetric] => [key, { key, fields: [key], format: 'int' }])
])
export const extraMetrics: ExtraMetric[] = [
  ...[...new Set([...roleKeys, ...performanceMetricKeys, 'damageTakenPerDeath'])].map(
    (key) => `member:${key}` as const
  ),
  ...jungleKeys.map((key) => `jungle:${key}` as const),
  ...[...eventDefinitions.keys()].map((key) => `event:${key}` as const),
  ...groupKeys.map((key) => `group:${key}` as const),
  ...Object.keys(teamfightFields).map((key) => `group:${key}` as const),
  ...Object.keys(pairFields).map((key) => `group:${key}` as const)
]

const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export const memberScope = (metric: string) =>
  metric.startsWith('member:') || metric.startsWith('jungle:')
export const observationOnly = (metric: string) =>
  metric.startsWith('group:') ||
  ['member:games', 'member:laneGankEligibleGames', 'jungle:games'].includes(metric)
const memberGankKeys = new Set([
  'laneGankEligibleGames',
  'laneGankDeaths',
  'laneGankAffectedGames',
  'laneGankAffectedRate',
  'laneGankBefore3',
  'laneGankMinute3',
  'laneGankMinute4',
  'laneGankMinute5To10',
  'laneGankMinute10To14'
])

function eventSample(game: MemberAnalysisGame, definition: EventMetric) {
  return definition.fields.every((field) => finite(game.eventDecision?.[field]) !== null)
}
function eventValue(games: MemberAnalysisGame[], key: string) {
  const definition = eventDefinitions.get(key)
  if (!definition) return { value: null, count: 0 }
  const known = games.filter((game) => eventSample(game, definition))
  const value = known.length ? finite(aggregateConversion(known)[0]?.[definition.key]) : null
  return { value, count: known.length }
}

export function extraMetricValue(
  game: MemberAnalysisGame,
  metric: ExtraMetric,
  player?: Player
): number | null {
  const [type, key] = metric.split(':')
  if (type === 'event') return eventValue([game], key).value
  if (!player || observationOnly(metric)) return null
  if (type === 'jungle')
    return player.role === 'JUNGLE'
      ? finite(aggregateJungle([game], game.side, player.player)[0]?.[key])
      : null
  if (isSignalMetric(key)) return signalValue(player, key)
  if (key === 'counter') return finite(player.counter)
  if (key === 'damageTakenPerDeath') return nativeGameMetrics(game, player).damageTakenPerDeath
  if (memberGankKeys.has(key)) {
    if (player.role === 'JUNGLE' || game.laneGankDeaths?.status !== 'available') return null
    return finite(
      (
        aggregateRoles([game], player.role, player.player)[0] as unknown as Record<string, unknown>
      )?.[key]
    )
  }
  return finite(playerPerformanceMetrics(game, player)[key as PerformanceMetric])
}

function cohort(games: MemberAnalysisGame[], subject: Subject, champion = true) {
  return games.filter((game) =>
    game.players.some(
      (player) =>
        player.player === subject.player &&
        player.role === subject.role &&
        (!champion || !subject.champion || player.champion === subject.champion)
    )
  )
}

export function extraMetricSummary(
  games: MemberAnalysisGame[],
  metric: ExtraMetric,
  subject?: Subject
): { value: number | null; count: number; contributingGames?: MemberAnalysisGame[] } {
  const [type, key] = metric.split(':')
  if (type === 'event') return eventValue(games, key)
  if (!subject) return { value: null, count: 0 }
  if (type === 'group') {
    if (key.startsWith('scatter')) {
      const { player, role, scatterX, scatterY } = subject
      const yKey = key === 'scatterLogisticFit' ? 'winRate' : scatterY
      if (!player || !role || !scatterX || !yKey || scatterX === yKey)
        return { value: null, count: 0 }
      const observations = matchScatterRows(games, role, player, 'all', [scatterX, yKey]).flatMap(
        (row) => {
          const x = finite(row[scatterX])
          const y = finite(row[yKey])
          return x !== null && y !== null ? [{ x, y }] : []
        }
      )
      if (key === 'scatterLogisticFit') {
        const fit = fitScatterLogistic(observations)
        return {
          value: fit.status === 'available' ? fit.pseudoRSquared : null,
          count: observations.length
        }
      }
      const fit = fitScatterLine(observations)
      const value =
        key === 'scatterPearson' ? fit?.r : key === 'scatterSlope' ? fit?.slope : fit?.rSquared
      return { value: finite(value), count: observations.length }
    }
    if (Object.hasOwn(pairFields, key)) {
      const location = subject.rolePair
      if (!location) return { value: null, count: 0 }
      const evidence = rolePairEvidence(games, location)
      if (!evidence) return { value: key === 'rolePairGames' ? 0 : null, count: 0 }
      const scoped = evidence.gamesList
      const row = aggregatePairs(scoped).find(
        (row) =>
          row.pairType === location.pairType &&
          row.pair === location.pair &&
          row.sideLabel === '总计'
      )
      const field = pairFields[key as keyof typeof pairFields]
      const count =
        field === 'games' || field === 'winRate'
          ? scoped.length
          : scoped.filter((game) => finite(game[field]) !== null).length
      return { value: finite(row?.[field]), count }
    }
    if (Object.hasOwn(teamfightFields, key)) {
      if (!subject.fightEntries) return { value: null, count: 0 }
      const { rows } = buildTeamfightOverview(
        games,
        subject.fightEntries,
        TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS
      )
      const row = rows.find((row) => row.key === subject.fightPeriod)
      const property = teamfightFields[key as keyof typeof teamfightFields]
      return {
        value: row?.denominatorGames ? finite(row[property]) : null,
        count: row?.denominatorGames ?? 0
      }
    }
    if (key.startsWith('rank')) {
      const current = summarizeOpponentRanks(games, subject.queue ?? 'solo')
      const tier = current.rows.find((row) => row.tier === subject.tier)
      const value = (
        {
          rankTierAppearances: tier?.appearances,
          rankTierWinRate: tier?.winRate,
          rankRatedGames: current.ratedGames,
          rankProvisional: current.provisional,
          rankUnranked: current.unranked
        } as Record<string, number | null | undefined>
      )[key]
      return {
        value: games.length ? finite(value) : null,
        count:
          key === 'rankTierWinRate'
            ? (tier?.games ?? 0)
            : games.filter((game) => !!game.opponentRanks).length
      }
    }
    if (key.startsWith('tier')) {
      if (!subject.role || !subject.champion || !subject.championId)
        return { value: null, count: 0 }
      const result = aggregateChampionTiers(games, subject.role, subject.championId)
      const row = result.rows.find((row) => row.champion === subject.champion)
      const value = {
        tierPickRate: row?.pickRate,
        tierWinRate: row?.winRate,
        tierScore: row?.score,
        tierGrade: row?.tier
      }[key as 'tierScore']
      return {
        value: finite(value),
        count: key === 'tierPickRate' ? result.games : (row?.games ?? 0)
      }
    }
    if (key === 'versionWinRate' || key === 'versionGames') {
      const group = subject.patch ? games.filter((game) => game.patch === subject.patch) : []
      return {
        value:
          key === 'versionGames'
            ? subject.patch
              ? group.length
              : null
            : group.length
              ? group.filter((game) => game.win).length / group.length
              : null,
        count: group.length
      }
    }
    if (key.startsWith('champion')) {
      const baseline = cohort(games, subject, false)
      if (!subject.player || !subject.role || !subject.champion) return { value: null, count: 0 }
      const row = aggregateChampions(baseline, subject.role, subject.player).find(
        (row) =>
          row.player === subject.player &&
          row.role === subject.role &&
          row.champion === subject.champion
      )
      if (key === 'championPickRate')
        return { value: baseline.length ? (row?.pickRate ?? 0) : null, count: baseline.length }
      const field = {
        championWinRate: 'winRate',
        championGames: 'games',
        championWins: 'wins',
        championBlueGames: 'blueGames',
        championBlueWins: 'blueWins',
        championRedGames: 'redGames',
        championRedWins: 'redWins'
      }[key as 'championWinRate']
      const value = row
        ? finite(row[field])
        : baseline.length && key !== 'championWinRate'
          ? 0
          : null
      return { value, count: row?.games ?? 0 }
    }
    const row = aggregateSynergy(games).find(
      (row) =>
        (row.playerA === subject.player && row.playerB === subject.partner) ||
        (row.playerB === subject.player && row.playerA === subject.partner)
    )
    const field = {
      synergyBaseline: 'baseline',
      synergyObservedDifference: 'observedDifference'
    }[key] as 'baseline' | 'observedDifference' | undefined
    return { value: row && field ? row[field] : null, count: row?.games ?? 0 }
  }
  if (!subject.player || !subject.role) return { value: null, count: 0 }
  const scoped = cohort(games, subject)
  // This is a plain per-match mean. Keep the exact records that supplied
  // values so the view can distinguish unchanged inputs from equal outputs.
  if (metric === 'member:gd15') {
    const observations = scoped.flatMap((game) => {
      const value = finite(
        game.players.find(
          (row) =>
            row.player === subject.player &&
            row.role === subject.role &&
            (!subject.champion || row.champion === subject.champion)
        )?.gd15
      )
      return value === null ? [] : [{ game, value }]
    })
    const count = observations.length
    const sum = observations.reduce((total, entry) => total + entry.value, 0)
    return {
      value: count ? sum / count : null,
      count,
      contributingGames: observations.map((entry) => entry.game)
    }
  }
  const row =
    type === 'jungle'
      ? aggregateJungle(scoped, 'all', subject.player)[0]
      : aggregateRoles(scoped, subject.role, subject.player)[0]
  const value = finite((row as unknown as Record<string, unknown>)?.[key])
  const count = memberGankKeys.has(key)
    ? scoped.filter(
        (game) => subject.role !== 'JUNGLE' && game.laneGankDeaths?.status === 'available'
      ).length
    : key === 'damageTakenPerDeath'
      ? scoped.filter(
          (game) =>
            extraMetricValue(
              game,
              metric,
              game.players.find((player) => player.player === subject.player)
            ) !== null
        ).length
      : type === 'member'
        ? memberRoleEvidenceGames(scoped, {
            ...subject,
            player: subject.player,
            role: subject.role,
            metric: key as Parameters<typeof memberRoleEvidenceGames>[1]['metric']
          }).length
        : key === 'games'
          ? scoped.length
          : scoped.filter(
              (game) =>
                extraMetricValue(
                  game,
                  metric,
                  game.players.find((player) => player.player === subject.player)
                ) !== null
            ).length
  return { value: count ? value : null, count }
}
