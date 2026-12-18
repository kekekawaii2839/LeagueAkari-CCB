import type { MemberAnalysisGame } from '@shared/shards/member-analysis'

import { type ConversionAggregate, type SideLabel } from './analytics'
import { finiteOrNull } from './visualization'

type EventField = keyof NonNullable<MemberAnalysisGame['eventDecision']>

/**
 * How an event metric is computed. Its name, i and format are the catalog's
 * (`views/member-analysis/metrics/`); `format` here only feeds the team computations.
 */
export type EventMetric = {
  key: keyof ConversionAggregate
  format?: 'pct' | 'int' | 'num'
  /** Zero-centred: the trend draws its reference line at 0. */
  signed?: boolean
  /** The match fields the value needs; a match missing any of them is not observed. */
  fields: EventField[]
  /** A rate's numerator and denominator fields. */
  counts?: [EventField, EventField]
  /** An average's sample-count field. */
  samples?: EventField
}
/** Section titles are the team table's group keys (see team-metrics.ts). */
export const eventSections: { title: string; metrics: EventMetric[]; extra: EventMetric[] }[] = [
  {
    title: '击杀后的兑现',
    metrics: [
      {
        key: 'killConversionRate',
        format: 'pct',
        fields: ['convertedKillEpisodes', 'killEpisodes'],
        counts: ['convertedKillEpisodes', 'killEpisodes']
      },
      {
        key: 'killToEpicRate',
        format: 'pct',
        fields: ['killToEpicEpisodes', 'killEpisodes'],
        counts: ['killToEpicEpisodes', 'killEpisodes']
      },
      {
        key: 'killToTowerRate',
        format: 'pct',
        fields: ['killToTowerEpisodes', 'killEpisodes'],
        counts: ['killToTowerEpisodes', 'killEpisodes']
      },
      {
        key: 'conversionDelaySec',
        fields: ['conversionDelayTotalSec', 'conversionDelaySamples'],
        samples: 'conversionDelaySamples'
      }
    ],
    extra: []
  },
  {
    title: '死亡代价',
    metrics: [
      {
        key: 'highCostDeathRate',
        format: 'pct',
        fields: ['highCostDeathEpisodes', 'deathEpisodes'],
        counts: ['highCostDeathEpisodes', 'deathEpisodes']
      },
      { key: 'deathCostPointsPG', fields: ['deathCostPoints'] },
      { key: 'deathCostEpicsPG', fields: ['deathCostEpics'] }
    ],
    extra: [
      { key: 'deathCostTowersPG', fields: ['deathCostTowers'] },
      { key: 'shutdownBountyLostPG', fields: ['shutdownBountyLost'] }
    ]
  },
  {
    title: '资源团',
    metrics: [
      {
        key: 'cleanObjectiveRate',
        format: 'pct',
        fields: ['cleanObjectives', 'objectivesTaken'],
        counts: ['cleanObjectives', 'objectivesTaken']
      },
      {
        key: 'objectiveFightWinRate',
        format: 'pct',
        fields: ['objectiveFightWins', 'objectiveFightSamples'],
        counts: ['objectiveFightWins', 'objectiveFightSamples']
      },
      { key: 'objectivesTaken', format: 'int', fields: ['objectivesTaken'] }
    ],
    extra: []
  },
  {
    title: '跨图交换',
    metrics: [
      {
        key: 'crossMapTradeRate',
        format: 'pct',
        fields: ['tradedEnemyObjectives', 'enemyObjectives'],
        counts: ['tradedEnemyObjectives', 'enemyObjectives']
      },
      {
        key: 'tradeDelaySec',
        signed: true,
        fields: ['tradeDelayTotalSec', 'tradeDelaySamples'],
        samples: 'tradeDelaySamples'
      },
      { key: 'enemyObjectives', format: 'int', fields: ['enemyObjectives'] }
    ],
    extra: []
  }
]

export const eventSideGames = (games: MemberAnalysisGame[], side: SideLabel) =>
  side === '总计' ? games : games.filter((game) => game.side === (side === '蓝方' ? 'Blue' : 'Red'))

/**
 * An event metric over these games, or null when no game recorded every field it needs: the
 * aggregate's zero fallback is then not an observation.
 */
export function eventMetricValue(
  metric: EventMetric,
  row: ConversionAggregate | undefined,
  games: MemberAnalysisGame[]
): number | null {
  const known = games.some((game) =>
    metric.fields.every((key) => finiteOrNull(game.eventDecision?.[key]) !== null)
  )
  return known ? finiteOrNull(row?.[metric.key]) : null
}
