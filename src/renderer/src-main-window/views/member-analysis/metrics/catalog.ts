// The one metric catalog of 组排分析 (design-spec §5 指标下拉). Every page picks its metrics from
// here; the values are still computed by the existing domains, which `sources` points at.
// Data only: no copy and no Vue, so the chart workers can read it too.
import { signalFields } from '@shared/shards/member-analysis/signal-fields'

import type { MetricFormat } from '../metric-defs'

/** Whose value a metric is. */
export type MetricLevel =
  /** One member in one match, and one team-side match alike (胜率). */
  | 'both'
  /** One member in one match. */
  | 'player'
  /** One member in a match they played as jungler. */
  | 'jungle'
  /** One team-side match. */
  | 'team'
  /** One team-side match, from the match's event records. */
  | 'event'
  /** A pair of members (分路组合). */
  | 'pair'
  /** Only exists over a set of matches: a page's own result. */
  | 'result'
  /** A match count, the denominator of everything else. */
  | 'sample'

/** Which way is better: colours and zero lines follow it. */
export type MetricDirection = 'up' | 'down' | 'zero' | 'none'

/** Group order is the same in every picker (user decision 2026-12-17). */
export const metricGroupOrder = [
  'top',
  'core',
  'combat',
  'efficiency',
  'lane',
  'skirmish',
  'vision',
  'utility',
  'objectives',
  'gankDeaths',
  'jungleOpening',
  'jungleGank',
  'jungleObjectives',
  'early',
  'basic',
  'conversion',
  'deathCost',
  'fights',
  'trade',
  'signals',
  'championPool',
  'synergy',
  'championTier',
  'opponentRanks',
  'teamfight',
  'scatter',
  'sample'
] as const
export type MetricGroup = (typeof metricGroupOrder)[number]

/** Keys of the existing computations that produce a metric's value. */
export type MetricSources = {
  /** `aggregateRoles` / `playerPerformanceMetrics` / `roleMetricMeta`: one member in one role. */
  role?: string
  /** `aggregateJungle`: one member as jungler. */
  jungle?: string
  /** `team-metric-domain`: one value per team-side match. */
  team?: string
  /** `nativeGameMetrics`. */
  native?: string
  /** `aggregateConversion`: the match event records. */
  event?: string
  /** `PairAggregate`: one ordered role pair. */
  pair?: string
  /** A result computed by one page over a set of matches (条件筛选 observes it). */
  result?: string
}

export type MetricEntry = {
  id: string
  group: MetricGroup
  level: MetricLevel
  format: MetricFormat
  direction: MetricDirection
  sources: MetricSources
  /** Shown only for one lane: jungle metrics need a jungler, gank deaths need a laner. */
  lane?: 'jungle' | 'laner'
  /** An event count, the denominator of a rate: offered only where one row is a whole team. */
  count?: boolean
  /** A per-member total that grows with the games played: kept in tables, not in pickers. */
  total?: boolean
  /** Recorded on the jungler's row but true of the whole team. */
  teamFact?: boolean
  /**
   * Positive values read with `+` though neither side is better: 交换延迟 is +0:40 after the
   * enemy objective and −0:15 before it (user decision 2026-12-18).
   */
  plusSign?: boolean
  /** Abbreviations that also find the metric; never shown (design-spec §4.4). */
  search?: readonly string[]
  /** Retired keys of the same value (`family:key`), read only to migrate old choices. */
  aliases?: readonly string[]
}

type Extra = Partial<Omit<MetricEntry, 'id' | 'group' | 'level' | 'format' | 'direction'>>
const entry =
  (level: MetricLevel) =>
  (
    id: string,
    group: MetricGroup,
    format: MetricFormat,
    direction: MetricDirection,
    extra: Extra = {}
  ): MetricEntry => ({ id, group, level, format, direction, sources: {}, ...extra })
const player = (
  id: string,
  group: MetricGroup,
  format: MetricFormat,
  direction: MetricDirection,
  extra: Extra = {}
) =>
  entry('player')(id, group, format, direction, {
    ...extra,
    sources: { role: id, ...extra.sources }
  })
const jungler = (
  id: string,
  group: MetricGroup,
  format: MetricFormat,
  direction: MetricDirection,
  extra: Extra = {}
) =>
  entry('jungle')(id, group, format, direction, {
    lane: 'jungle',
    ...extra,
    sources: { jungle: id, ...extra.sources }
  })
const team = entry('team')
const event = (
  id: string,
  group: MetricGroup,
  format: MetricFormat,
  direction: MetricDirection,
  extra: Extra = {}
) =>
  entry('event')(id, group, format, direction, {
    ...extra,
    sources: { team: id, event: id, pair: id }
  })
const result = (
  id: string,
  group: MetricGroup,
  format: MetricFormat,
  direction: MetricDirection = 'none'
) => entry('result')(id, group, format, direction, { sources: { result: id } })
const gank = (id: string, format: MetricFormat, extra: Extra = {}) =>
  player(id, 'gankDeaths', format, 'down', { lane: 'laner', ...extra })

export const metricCatalog: readonly MetricEntry[] = [
  entry('both')('winRate', 'top', 'pct', 'up', {
    sources: { role: 'winRate', jungle: 'winRate', team: 'winRate', pair: 'winRate' },
    aliases: ['result:rolePairWinRate', 'result:versionWinRate']
  }),
  // 核心表现
  player('kda', 'core', 'num', 'up', { search: ['KDA'] }),
  player('kp', 'core', 'pct', 'up', { search: ['KP'] }),
  player('gd15', 'core', 'goldDiff', 'zero', {
    sources: { jungle: 'gd15' },
    search: ['GD15', 'GD']
  }),
  // 击杀与死亡
  player('killsPG', 'combat', 'num', 'up'),
  player('deathsPG', 'combat', 'num', 'down'),
  player('assistsPG', 'combat', 'num', 'up'),
  player('killShare', 'combat', 'pct', 'none'),
  player('deathShare', 'combat', 'pct', 'down'),
  // 输出与经济
  player('dpm', 'efficiency', 'num', 'up', { search: ['DPM'] }),
  player('damageShare', 'efficiency', 'pct', 'none'),
  player('gpm', 'efficiency', 'num', 'up', { sources: { jungle: 'gpm' }, search: ['GPM'] }),
  player('goldShare', 'efficiency', 'pct', 'none'),
  player('damageConversion', 'efficiency', 'pct', 'up'),
  player('damagePerGold', 'efficiency', 'num', 'up'),
  player('cspm', 'efficiency', 'num', 'up', {
    sources: { jungle: 'cspm' },
    search: ['CS', 'CSPM']
  }),
  // 对线发育
  player('gd10', 'lane', 'goldDiff', 'zero', {
    sources: { jungle: 'gd10' },
    search: ['GD10', 'GD']
  }),
  player('csd15', 'lane', 'num', 'zero', { search: ['CSD15', 'CS'] }),
  player('xpd15', 'lane', 'num', 'zero', { sources: { jungle: 'xpd15' }, search: ['XPD15', 'XP'] }),
  // 交锋与先手
  player('damageDiff15', 'skirmish', 'num', 'zero'),
  player('soloDiff15', 'skirmish', 'num', 'zero'),
  player('soloKillsPG', 'skirmish', 'num', 'up'),
  player('fbRate', 'skirmish', 'pct', 'up', { search: ['FB'] }),
  player('counter', 'skirmish', 'pp', 'zero', { search: ['OPGG'] }),
  entry('pair')('counterMean', 'skirmish', 'pp', 'zero', {
    sources: { pair: 'counterMean' },
    search: ['OPGG'],
    aliases: ['result:rolePairCounter']
  }),
  // 视野
  player('vspm', 'vision', 'num', 'up', { search: ['VS'] }),
  player('wpm', 'vision', 'num', 'up'),
  player('wcpm', 'vision', 'num', 'up'),
  player('cwpm', 'vision', 'num', 'up'),
  // 承伤与支援
  player('takenShare', 'utility', 'pct', 'none'),
  player('damageTakenPM', 'utility', 'num', 'none'),
  player('damageTakenPerDeath', 'utility', 'num', 'up', {
    sources: { native: 'damageTakenPerDeath' }
  }),
  player('mitigatedPM', 'utility', 'num', 'none'),
  player('healPM', 'utility', 'num', 'up'),
  player('shieldPM', 'utility', 'num', 'up'),
  player('ccPM', 'utility', 'num', 'up', { search: ['CC'] }),
  // 推塔与资源
  player('objectiveDamagePM', 'objectives', 'num', 'up', {
    sources: { jungle: 'objectiveDamagePM' }
  }),
  player('turretDamagePM', 'objectives', 'num', 'up'),
  player('ftRate', 'objectives', 'pct', 'up', { search: ['FT'] }),
  // 被抓统计：打野不适用
  gank('laneGankDeathsPG', 'num'),
  gank('laneGankDeaths', 'int', { total: true }),
  gank('laneGankBefore3', 'int'),
  gank('laneGankMinute3', 'int'),
  gank('laneGankMinute4', 'int'),
  gank('laneGankMinute5To10', 'int'),
  gank('laneGankMinute10To14', 'int'),
  gank('laneGankAffectedRate', 'pct'),
  gank('laneGankAffectedGames', 'int', { total: true }),
  // 开野与首轮
  jungler('ownStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('invadeStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('redStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('blueStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('grompStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('raptorsStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('wolvesStartRate', 'jungleOpening', 'pct', 'none'),
  jungler('krugsStartRate', 'jungleOpening', 'pct', 'none'),
  // 早期抓人与方向
  jungler('level3GankRate', 'jungleGank', 'pct', 'none'),
  jungler('level4GankRate', 'jungleGank', 'pct', 'none'),
  jungler('topGanksPG', 'jungleGank', 'num', 'none'),
  jungler('midGanksPG', 'jungleGank', 'num', 'none'),
  jungler('botGanksPG', 'jungleGank', 'num', 'none'),
  jungler('topZoneRate', 'jungleGank', 'pct', 'none'),
  jungler('midZoneRate', 'jungleGank', 'pct', 'none'),
  jungler('botZoneRate', 'jungleGank', 'pct', 'none'),
  // 资源控制
  jungler('firstDragonRate', 'jungleObjectives', 'pct', 'up', {
    teamFact: true,
    sources: { team: 'firstDragonRate' }
  }),
  jungler('soloDragonsPG', 'jungleObjectives', 'num', 'up'),
  jungler('voidgrubsPG', 'jungleObjectives', 'num', 'up', {
    teamFact: true,
    sources: { team: 'voidgrubsPG' }
  }),
  jungler('heraldsPG', 'jungleObjectives', 'num', 'up', {
    teamFact: true,
    sources: { team: 'heraldsPG' }
  }),
  // 前期差值：每队每场
  team('gold15', 'early', 'goldDiff', 'zero', {
    sources: { team: 'gold15', pair: 'gold15' },
    search: ['GD15', 'GD']
  }),
  team('upperGold15', 'early', 'goldDiff', 'zero', {
    sources: { team: 'upperGold15', pair: 'upperGold15' },
    aliases: ['result:rolePairUpperGold']
  }),
  team('botGold15', 'early', 'goldDiff', 'zero', {
    sources: { team: 'botGold15', pair: 'botGold15' },
    aliases: ['result:rolePairBotGold']
  }),
  team('gold20', 'early', 'goldDiff', 'zero', {
    sources: { team: 'gold20', pair: 'gold20Diff' },
    search: ['GD20', 'GD'],
    aliases: ['result:rolePairGold20']
  }),
  team('tower20Diff', 'early', 'num', 'zero', {
    sources: { team: 'tower20Diff', pair: 'tower20Diff' },
    aliases: ['result:rolePairTower20']
  }),
  team('objectiveFight15', 'early', 'num', 'zero', {
    sources: {
      team: 'objectiveFight15Diff',
      pair: 'objectiveFight15Diff',
      role: 'objectiveFight15',
      jungle: 'objectiveFight15'
    },
    aliases: ['result:rolePairFight15']
  }),
  team('dragon15', 'early', 'num', 'zero', {
    sources: { team: 'dragon15Diff', pair: 'dragon15Diff', role: 'dragon15', jungle: 'dragon15' },
    aliases: ['result:rolePairDragon15']
  }),
  team('grub15', 'early', 'num', 'zero', {
    sources: { team: 'grub15Diff', pair: 'grub15Diff', role: 'grub15', jungle: 'grub15' },
    aliases: ['result:rolePairGrub15']
  }),
  // 基础与资源：每队每场
  ...(
    [
      ['gameDuration', 'minutes', 'none'],
      ['bloodiness', 'num', 'none'],
      ['firstDragonTime', 'time', 'down'],
      ['firstTowerTime', 'time', 'down'],
      ['teamDragonsPG', 'num', 'up'],
      ['teamBaronsPG', 'num', 'up'],
      ['teamDragonSoulsPG', 'num', 'up'],
      ['teamElderDragonsPG', 'num', 'up'],
      ['teamGoldDiffEnd', 'goldDiff', 'zero']
    ] as const
  ).map(([id, format, direction]) =>
    team(id, 'basic', format, direction, {
      sources: { team: id, native: id, pair: id },
      // The jungle table's own copies of the same team value.
      aliases:
        id === 'firstDragonTime'
          ? ['jungle:firstDragonTime']
          : id === 'teamDragonsPG'
            ? ['jungle:dragonsPG']
            : id === 'teamBaronsPG'
              ? ['jungle:baronsPG']
              : undefined
    })
  ),
  // 击杀后的兑现
  event('killConversionRate', 'conversion', 'pct', 'up'),
  event('killToEpicRate', 'conversion', 'pct', 'up'),
  event('killToTowerRate', 'conversion', 'pct', 'up'),
  event('conversionDelaySec', 'conversion', 'time', 'down'),
  event('killEpisodes', 'conversion', 'int', 'none', { count: true }),
  event('convertedKillEpisodes', 'conversion', 'int', 'none', { count: true }),
  event('killToEpicEpisodes', 'conversion', 'int', 'none', { count: true }),
  event('killToTowerEpisodes', 'conversion', 'int', 'none', { count: true }),
  // 死亡代价
  event('highCostDeathRate', 'deathCost', 'pct', 'down'),
  event('deathCostPointsPG', 'deathCost', 'num', 'down'),
  event('deathCostEpicsPG', 'deathCost', 'num', 'down'),
  event('deathCostTowersPG', 'deathCost', 'num', 'down'),
  event('shutdownBountyLostPG', 'deathCost', 'num', 'down'),
  event('deathEpisodes', 'deathCost', 'int', 'none', { count: true }),
  event('highCostDeathEpisodes', 'deathCost', 'int', 'none', { count: true }),
  // 资源团
  event('cleanObjectiveRate', 'fights', 'pct', 'up'),
  event('objectiveFightWinRate', 'fights', 'pct', 'up'),
  event('objectivesTaken', 'fights', 'int', 'up'),
  event('cleanObjectives', 'fights', 'int', 'none', { count: true }),
  event('objectiveFightSamples', 'fights', 'int', 'none', { count: true }),
  event('objectiveFightWins', 'fights', 'int', 'none', { count: true }),
  // 跨图交换
  event('crossMapTradeRate', 'trade', 'pct', 'up'),
  event('tradeDelaySec', 'trade', 'time', 'none', { plusSign: true }),
  event('enemyObjectives', 'trade', 'int', 'none'),
  event('tradedEnemyObjectives', 'trade', 'int', 'none', { count: true }),
  // 信号
  player('pingsPG', 'signals', 'num', 'none'),
  ...signalFields.map((id) => player(id, 'signals', 'num', 'none')),
  // 只有汇总后才有：各页的结果，按页名分组
  result('championPickRate', 'championPool', 'pct'),
  result('championWinRate', 'championPool', 'pct'),
  result('championGames', 'championPool', 'int'),
  result('championWins', 'championPool', 'int'),
  result('championBlueGames', 'championPool', 'int'),
  result('championBlueWins', 'championPool', 'int'),
  result('championRedGames', 'championPool', 'int'),
  result('championRedWins', 'championPool', 'int'),
  result('synergyBaseline', 'synergy', 'pct'),
  result('synergyObservedDifference', 'synergy', 'pp', 'zero'),
  result('tierPickRate', 'championTier', 'pct'),
  result('tierWinRate', 'championTier', 'pct'),
  result('tierScore', 'championTier', 'num'),
  result('tierGrade', 'championTier', 'int'),
  result('rankTierAppearances', 'opponentRanks', 'int'),
  result('rankTierWinRate', 'opponentRanks', 'pct'),
  result('rankRatedGames', 'opponentRanks', 'int'),
  result('rankProvisional', 'opponentRanks', 'int'),
  result('rankUnranked', 'opponentRanks', 'int'),
  result('fightWaves', 'teamfight', 'int'),
  result('fightWavesPerGame', 'teamfight', 'num'),
  result('fightAverageKillDiff', 'teamfight', 'num', 'zero'),
  result('fightAhead', 'teamfight', 'int'),
  result('fightEven', 'teamfight', 'int'),
  result('fightBehind', 'teamfight', 'int'),
  result('scatterPearson', 'scatter', 'num'),
  result('scatterSlope', 'scatter', 'num'),
  result('scatterRSquared', 'scatter', 'num'),
  result('scatterLogisticFit', 'scatter', 'num'),
  // 场次：结果旁边总写「共 N 场」，不进下拉
  entry('sample')('games', 'sample', 'int', 'none', {
    sources: { role: 'games', jungle: 'games', team: 'games', pair: 'games' },
    aliases: ['result:rolePairGames']
  }),
  entry('sample')('laneGankEligibleGames', 'sample', 'int', 'none', {
    lane: 'laner',
    sources: { role: 'laneGankEligibleGames' }
  }),
  entry('sample')('versionGames', 'sample', 'int', 'none', { sources: { result: 'versionGames' } })
]

const byId = new Map(metricCatalog.map((metric) => [metric.id, metric]))
export const metricById = (id: string): MetricEntry | undefined => byId.get(id)
export const isCatalogMetric = (id: unknown): boolean => typeof id === 'string' && byId.has(id)

const bySource = new Map<string, MetricEntry>()
for (const metric of metricCatalog) {
  for (const [family, key] of Object.entries(metric.sources))
    bySource.set(`${family}:${key}`, metric)
  for (const alias of metric.aliases ?? []) bySource.set(alias, metric)
}
/** The catalog entry behind an existing or retired computation key, such as `team:dragon15Diff`. */
export const metricBySource = (family: keyof MetricSources, key: string) =>
  bySource.get(`${family}:${key}`)
/** The key an existing computation uses for a catalog metric. */
export const metricSource = (id: string, family: keyof MetricSources) =>
  byId.get(id)?.sources[family]
