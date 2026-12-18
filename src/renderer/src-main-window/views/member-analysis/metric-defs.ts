import { signalMetricKeys } from './signal-metrics'

/**
 * `goldDiff`: a gold difference, whole gold with digit grouping, + or U+2212 minus, and 0 at zero.
 * `time`: seconds as 分:秒; `minutes`: a duration held in minutes, also shown as 分:秒.
 */
export type MetricFormat = 'num' | 'pct' | 'pp' | 'int' | 'goldDiff' | 'text' | 'time' | 'minutes'
// Negatives use U+2212 like every displayed value.
const minusSign = (text: string) => text.replace(/^-(?=[\d.])/, '−')
/**
 * A plain number with a fixed number of decimals, for values outside the metric registry.
 * Missing reads 「—」, an exact zero reads 「0」 and negatives use U+2212.
 */
export const formatDecimal = (value: unknown, digits: number, suffix = '') => {
  if (value === null || value === undefined || value === '') return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  if (number === 0) return `0${suffix}`
  return minusSign(number.toFixed(digits)) + suffix
}
export const formatMetric = (value: unknown, format: MetricFormat = 'num'): string => {
  if (format === 'text')
    return value === null || value === undefined || value === '' ? '—' : String(value)
  if (value === null || value === undefined) return '—'
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  if (format === 'minutes') return formatMetric(number * 60, 'time')
  // An exact zero is written 0 without decimals; a % stays part of the value.
  if (number === 0 && format !== 'time') return format === 'pct' ? '0%' : '0'
  if (format === 'pct') return formatDecimal(number * 100, 1, '%')
  if (format === 'pp') return formatDecimal(number * 100, 1)
  if (format === 'int') return minusSign(Math.round(number).toLocaleString('zh-CN'))
  if (format === 'goldDiff') {
    const rounded = Math.round(number)
    if (rounded === 0) return '0'
    const grouped = Math.abs(rounded).toLocaleString('zh-CN')
    return rounded > 0 ? `+${grouped}` : `−${grouped}`
  }
  if (format === 'time') {
    // A negative time (a trade made before the enemy objective) keeps its U+2212 sign.
    const seconds = Math.round(number)
    const whole = Math.abs(seconds)
    const clock = `${Math.floor(whole / 60)}:${(whole % 60).toString().padStart(2, '0')}`
    return seconds < 0 ? `−${clock}` : clock
  }
  return formatDecimal(number, Math.abs(number) >= 100 ? 0 : 2)
}

/**
 * Axis tick text. The tick's position already shows its sign, so positives get no `+`;
 * negatives use U+2212, and gold ticks are whole gold with digit grouping.
 */
export const formatAxisTick = (value: number, text: string, format?: MetricFormat) => {
  if (format === 'goldDiff' && Number.isFinite(value)) {
    const rounded = Math.round(value)
    return rounded === 0 ? '0' : formatMetric(rounded, 'goldDiff').replace(/^\+/, '')
  }
  // Durations read 分:秒 on axes as in tables.
  if ((format === 'time' || format === 'minutes') && Number.isFinite(value))
    return formatMetric(value, format)
  return minusSign(text)
}

/** Columns of the 成员分路 table per group; names, i and formats are the catalog's. */
export const roleMetricGroups = {
  core: {
    columns: ['games', 'winRate', 'kda', 'kp', 'gd15']
  },
  combat: {
    columns: ['games', 'killsPG', 'deathsPG', 'assistsPG', 'killShare', 'deathShare']
  },
  signals: { columns: ['games', ...signalMetricKeys] },
  efficiency: {
    columns: [
      'games',
      'dpm',
      'damageShare',
      'gpm',
      'goldShare',
      'damageConversion',
      'damagePerGold',
      'cspm'
    ]
  },
  vision: { columns: ['games', 'vspm', 'wpm', 'wcpm', 'cwpm'] },
  utility: {
    columns: [
      'games',
      'takenShare',
      'damageTakenPM',
      'damageTakenPerDeath',
      'mitigatedPM',
      'healPM',
      'shieldPM',
      'ccPM'
    ]
  },
  lane: {
    columns: ['games', 'gd10', 'gd15', 'csd15', 'xpd15']
  },
  skirmish: {
    columns: ['games', 'damageDiff15', 'soloDiff15', 'soloKillsPG', 'fbRate', 'counter']
  },
  objectives: {
    columns: [
      'games',
      'objectiveDamagePM',
      'turretDamagePM',
      'ftRate',
      'dragon15',
      'grub15',
      'objectiveFight15'
    ]
  },
  gankDeaths: {
    columns: [
      'games',
      'laneGankEligibleGames',
      'laneGankDeaths',
      'laneGankDeathsPG',
      'laneGankBefore3',
      'laneGankMinute3',
      'laneGankMinute4',
      'laneGankMinute5To10',
      'laneGankMinute10To14',
      'laneGankAffectedGames',
      'laneGankAffectedRate'
    ]
  }
} as const

/** `aggregateJungle` keys per group, read by 条件筛选 and 指标趋势; names are the catalog's. */
export const jungleGroups = {
  opening: {
    columns: [
      'games',
      'winRate',
      'startDistribution',
      'ownStartRate',
      'invadeStartRate',
      'redStartRate',
      'blueStartRate',
      'grompStartRate',
      'raptorsStartRate',
      'wolvesStartRate',
      'krugsStartRate'
    ]
  },
  gank: {
    columns: [
      'games',
      'winRate',
      'level3GankRate',
      'level4GankRate',
      'topGanksPG',
      'midGanksPG',
      'botGanksPG',
      'topZoneRate',
      'midZoneRate',
      'botZoneRate'
    ]
  },
  objectives: {
    columns: [
      'games',
      'winRate',
      'firstDragonRate',
      'firstDragonTime',
      'dragonsPG',
      'soloDragonsPG',
      'voidgrubsPG',
      'heraldsPG',
      'baronsPG',
      'dragon15',
      'grub15',
      'objectiveFight15'
    ]
  },
  development: {
    columns: ['games', 'winRate', 'gd10', 'gd15', 'xpd15', 'cspm', 'gpm', 'objectiveDamagePM']
  }
} as const
