import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from './schemas'

/** Native analytics only: never changes the pinned prediction model vector. */
export const nativeMetricDefinitions = {
  damageTakenPerDeath: {
    label: '每死承伤',
    unit: '伤害/死亡',
    fmt: 'num',
    description: '受到总伤害 ÷ 死亡次数。'
  },
  gameDuration: {
    label: '对局时长',
    unit: '分钟',
    // Held in minutes, shown as 分:秒 like every other duration.
    fmt: 'minutes',
    description: '对局时长，按对局平均。'
  },
  bloodiness: {
    label: '血腥程度',
    unit: '击杀/分钟',
    fmt: 'num',
    description: '双方总击杀 ÷ 对局分钟数。'
  },
  firstDragonTime: {
    label: '首条小龙时间',
    unit: '秒',
    fmt: 'time',
    description: '己方首条小龙的游戏时间，按有时间记录的场次计算。'
  },
  firstTowerTime: {
    label: '首座防御塔时间',
    unit: '秒',
    fmt: 'time',
    description: '己方首座防御塔的游戏时间，按有时间记录的场次计算。'
  },
  teamDragonsPG: {
    label: '场均小龙',
    unit: '条/场',
    fmt: 'num',
    description: '己方每场击杀的小龙数。'
  },
  teamBaronsPG: {
    label: '场均大龙',
    unit: '条/场',
    fmt: 'num',
    description: '己方每场击杀的纳什男爵数。'
  },
  teamDragonSoulsPG: {
    label: '场均龙魂',
    unit: '个/场',
    fmt: 'num',
    description: '己方每场获得的龙魂数。'
  },
  teamElderDragonsPG: {
    label: '场均远古龙',
    unit: '条/场',
    fmt: 'num',
    description: '己方每场击杀的远古龙数。'
  },
  teamGoldDiffEnd: {
    label: '经济差 @ END',
    unit: '金币',
    fmt: 'goldDiff',
    description: '对局结束时己方五人经济之和减敌方五人之和，按场平均。'
  }
} as const
export type NativeMetric = keyof typeof nativeMetricDefinitions
export const nativeMetricKeys = Object.keys(nativeMetricDefinitions) as NativeMetric[]
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const ratio = (a: unknown, b: unknown) => (finite(a) && finite(b) && b > 0 ? a / b : null)
export function nativeGameMetrics(
  game: MemberAnalysisGame,
  row?: MemberAnalysisPlayerGame
): Record<NativeMetric, number | null> {
  const metrics = game.teamMetrics
  return {
    damageTakenPerDeath: ratio(row?.damageTaken, row?.deaths),
    gameDuration: game.duration > 0 ? game.duration / 60 : null,
    bloodiness: ratio(metrics?.totalKills, game.duration / 60),
    firstDragonTime: metrics?.firstDragonTime ?? null,
    firstTowerTime: metrics?.firstTowerTime ?? null,
    teamDragonsPG: metrics?.dragons ?? null,
    teamBaronsPG: metrics?.barons ?? null,
    teamDragonSoulsPG: metrics?.dragonSouls ?? null,
    teamElderDragonsPG: metrics?.elderDragons ?? null,
    teamGoldDiffEnd: metrics?.goldDiffEnd ?? null
  }
}
export function aggregateNativeMetric(
  games: MemberAnalysisGame[],
  key: NativeMetric,
  player = 'all',
  role = 'all'
) {
  let numerator = 0,
    denominator = 0,
    validGames = 0
  for (const game of games) {
    const rows = game.players.filter(
      (row) => (player === 'all' || row.player === player) && (role === 'all' || row.role === role)
    )
    if (key === 'damageTakenPerDeath') {
      const valid = rows.filter(
        (row) => finite(row.damageTaken) && finite(row.deaths) && row.deaths > 0
      )
      if (!valid.length) continue
      numerator += valid.reduce((sum, row) => sum + row.damageTaken!, 0)
      denominator += valid.reduce((sum, row) => sum + row.deaths!, 0)
    } else {
      const value = nativeGameMetrics(game)[key]
      if (!finite(value)) continue
      numerator += key === 'bloodiness' ? game.teamMetrics!.totalKills! : value
      denominator += key === 'bloodiness' ? game.duration / 60 : 1
    }
    validGames++
  }
  return {
    value: denominator > 0 ? numerator / denominator : null,
    validGames,
    numerator: validGames ? numerator : null,
    denominator: validGames ? denominator : null
  }
}
