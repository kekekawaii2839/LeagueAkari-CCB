import type { ChampionDurationStats } from '@shared/data-adapter/champion-data'
import {
  type WatchStopHandle,
  computed,
  onBeforeMount,
  onBeforeUnmount,
  shallowReactive,
  watch
} from 'vue'

// OP.GG groups games by finished length: 0–25, 25–30, 30–35, 35–40 and 40+ minutes.
export const DURATION_BUCKETS = [0, 25, 30, 35, 40] as const

// Rates stay in bucket order. A bucket OP.GG omits, or reports without a valid rate, is null
// and is drawn as a gap, never as 0% or as a line bridging the neighbours.
export type DraftDuration = { state: 'missing' } | { state: 'ready'; rates: (number | null)[] }
export type DraftDurationStatus = DraftDuration | { state: 'loading' | 'failed' }

export function readDraftDuration(buckets: readonly ChampionDurationStats[]): DraftDuration {
  const ratesByBucket = new Map<number, number | null>()
  for (const { range, winRate } of buckets) {
    const start = DURATION_BUCKETS.find((value) => String(value) === range)
    // An unknown or repeated range means the payload is not the grouping we understand.
    if (start === undefined || ratesByBucket.has(start)) return { state: 'missing' }
    const valid = winRate !== null && Number.isFinite(winRate) && winRate >= 0 && winRate <= 1
    ratesByBucket.set(start, valid ? winRate : null)
  }
  const rates = DURATION_BUCKETS.map((start) => ratesByBucket.get(start) ?? null)
  // One point is not a curve; show the missing state instead of a lone dot.
  return rates.filter((rate) => rate !== null).length < 2
    ? { state: 'missing' }
    : { state: 'ready', rates }
}

/** Vertical range of the duration curves, in rate units. */
export interface DurationScale {
  min: number
  max: number
}

/**
 * One vertical range for every curve drawn together, so equal heights mean equal rates on every
 * card: from the lowest to the highest bucket rate, not padded (design-spec §6). It always
 * includes 50%, the dashed reference line. null when no curve is ready.
 */
export function durationScale(
  durations: Iterable<DraftDurationStatus | null | undefined>
): DurationScale | null {
  let min = 0.5
  let max = 0.5
  let found = false
  for (const duration of durations) {
    if (duration?.state !== 'ready') continue
    for (const rate of duration.rates) {
      if (rate === null) continue
      min = Math.min(min, rate)
      max = Math.max(max, rate)
      found = true
    }
  }
  return found ? { min, max } : null
}

// Curves on screen, so every card draws on one scale without the page wiring it.
const drawnCurves = shallowReactive(new Map<symbol, DraftDurationStatus>())

/**
 * The scale shared by every mounted curve (all BP cards, design-spec §8). A curve registers
 * its rates before its first render and leaves on unmount; server rendering never registers.
 */
export function useSharedDurationScale(duration: () => DraftDurationStatus) {
  const id = Symbol('duration-curve')
  let stop: WatchStopHandle | undefined
  onBeforeMount(() => {
    stop = watch(duration, (value) => drawnCurves.set(id, value), { immediate: true })
  })
  onBeforeUnmount(() => {
    stop?.()
    drawnCurves.delete(id)
  })
  return computed(() => durationScale(drawnCurves.values()))
}

/** Height of a rate on the scale: 0 at the bottom, 1 at the top; a flat scale puts it midway. */
export function durationLevel(rate: number, scale: DurationScale) {
  const span = scale.max - scale.min
  if (!(span > 1e-9)) return 0.5
  return Math.min(1, Math.max(0, (rate - scale.min) / span))
}
