<template>
  <div class="duration-curve">
    <NPopover
      v-if="duration.state === 'ready'"
      v-model:show="open"
      trigger="click"
      :style="{ padding: '8px 12px' }"
    >
      <template #trigger>
        <button ref="trigger" type="button" class="curve-button" :aria-label="text('heading')">
          <span class="plot" aria-hidden="true">
            <span class="y-labels">
              <span
                v-for="tick in geometry.ticks"
                :key="tick.rate"
                :style="{ '--tick-y': tick.y + 'px' }"
                >{{ percent(tick.rate) }}</span
              >
            </span>
            <span class="plot-area">
              <svg :viewBox="`0 0 ${WIDTH} ${PLOT_HEIGHT}`" preserveAspectRatio="none">
                <path class="reference" :d="`M0 ${geometry.reference} H${WIDTH}`" />
                <path class="line" :d="geometry.line" />
                <path class="dots" :d="geometry.dots" />
              </svg>
            </span>
            <span class="x-labels">
              <span>{{ durationRange(0) }}</span>
              <span>{{ durationRange(DURATION_BUCKETS.length - 1) }}</span>
            </span>
          </span>
        </button>
      </template>
      <div class="duration-details">
        <strong>{{ text('heading') }}</strong>
        <dl>
          <div v-for="(rate, index) in duration.rates" :key="index">
            <dt>{{ durationRange(index) }}</dt>
            <dd>{{ percent(rate) }}</dd>
          </div>
        </dl>
      </div>
    </NPopover>
    <!-- Same height as a drawn curve, so cards keep their size while it loads or when it has none. -->
    <span v-else class="curve-placeholder">{{ duration.state === 'loading' ? '' : '—' }}</span>
  </div>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import { NPopover } from 'naive-ui'
import { computed, nextTick, onDeactivated, ref, watch } from 'vue'

import { formatMetric } from '../member-analysis/metric-defs'
import {
  DURATION_BUCKETS,
  type DraftDurationStatus,
  type DurationScale,
  durationLevel,
  durationScale,
  useSharedDurationScale
} from './draft-duration'

const props = defineProps<{
  duration: DraftDurationStatus
  /** Overrides the scale shared by every curve on screen. */
  scale?: DurationScale | null
}>()
const sharedScale = useSharedDurationScale(() => props.duration)
const { t } = useTranslation()
const text = (key: string, options?: Record<string, unknown>) =>
  t('championPool.bp.duration.' + key, options)

// Plot units: px vertically, stretched to the card width horizontally. Strokes and dots use
// non-scaling-stroke, so the stretch changes spacing only, never line thickness or dot shape.
const WIDTH = 100
const PLOT_HEIGHT = 56
const INSET_X = 4
// Keeps a point (radius 3) on the top or bottom edge inside the plot.
const INSET_Y = 4
// A tick label is 12 high; the 50% one is drawn only where it clears the top and bottom ones.
const TICK_CLEARANCE = 14

const geometry = computed(() => {
  const empty = { line: '', dots: '', reference: PLOT_HEIGHT / 2, ticks: [] }
  if (props.duration.state !== 'ready') return empty
  const scale = props.scale ?? sharedScale.value ?? durationScale([props.duration])
  if (!scale) return empty
  const y = (rate: number) =>
    INSET_Y + (1 - durationLevel(rate, scale)) * (PLOT_HEIGHT - 2 * INSET_Y)
  const step = (WIDTH - INSET_X * 2) / (DURATION_BUCKETS.length - 1)
  const points = props.duration.rates.map((rate, index) =>
    rate === null ? null : { x: INSET_X + index * step, y: y(rate) }
  )
  let line = ''
  points.forEach((point, index) => {
    const previous = points[index - 1]
    // Only adjacent observed buckets are joined; a missing bucket leaves a visible gap.
    if (point && previous) line += `M${previous.x} ${previous.y}L${point.x} ${point.y}`
  })
  const dots = points.map((point) => (point ? `M${point.x} ${point.y}h0` : '')).join('')
  const reference = y(0.5)
  const ticks = [
    { rate: scale.max, y: y(scale.max) },
    ...(reference - y(scale.max) >= TICK_CLEARANCE && y(scale.min) - reference >= TICK_CLEARANCE
      ? [{ rate: 0.5, y: reference }]
      : []),
    { rate: scale.min, y: y(scale.min) }
  ].filter((tick, index, all) => all.findIndex((other) => other.rate === tick.rate) === index)
  return { line, dots, reference, ticks }
})

// Ticks and the popover use one wording: <25 分钟, 25–30 分钟 … 40+ 分钟.
function durationRange(index: number) {
  const start = DURATION_BUCKETS[index]
  const end = DURATION_BUCKETS[index + 1]
  if (index === 0) return text('firstRange', { end })
  return end === undefined ? text('lastRange', { start }) : text('range', { start, end })
}
const percent = (rate: number | null) => formatMetric(rate, 'pct')

// Esc closes the popover and returns focus to the curve (design-spec §7).
const open = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  open.value = false
  void nextTick(() => trigger.value?.focus({ preventScroll: true }))
}
watch(open, (shown, _previous, onCleanup) => {
  if (!shown || typeof document === 'undefined') return
  document.addEventListener('keydown', onKeydown)
  onCleanup(() => document.removeEventListener('keydown', onKeydown))
})
onDeactivated(() => {
  open.value = false
})
</script>

<style scoped>
/* Plot 56 + 4 + tick row 16: a drawn curve and its placeholder take the same height. */
.duration-curve {
  --curve-height: 76px;
  font-size: 12px;
  line-height: 16px;
}
.curve-placeholder {
  display: grid;
  place-items: center;
  height: var(--curve-height);
}
/* No frame: the chart sits on the card like the rows above it (design-spec §7). It is still a
   button, so hover and keyboard focus draw an outline around it. */
.curve-button {
  display: block;
  width: 100%;
  padding: 0;
  color: inherit;
  font: inherit;
  text-align: start;
  background: transparent;
  border: 0;
  border-radius: var(--ma-radius-control);
  cursor: pointer;
}
.curve-button:hover {
  outline: 1px solid var(--ma-grid-strong, rgb(var(--la-card-border-rgb) / 0.24));
  outline-offset: 4px;
}
.curve-button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 4px;
}
.plot {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-rows: 56px 16px;
  column-gap: 4px;
  row-gap: 4px;
  color: var(--ma-muted, inherit);
}
/* Each tick sits on its value: the top and bottom of the data and, when it fits, 50%. All ticks
   share one cell, so the column is as wide as the widest tick. */
.y-labels {
  display: grid;
  justify-items: end;
  align-items: start;
  line-height: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.y-labels > span {
  grid-area: 1 / 1;
  transform: translateY(calc(var(--tick-y) - 50%));
}
.plot-area {
  min-width: 0;
}
.plot-area > svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.plot-area path {
  fill: none;
  vector-effect: non-scaling-stroke;
}
/* 50% line 1px dashed; line 2; points radius 3 as round caps of a 6 stroke (design-spec §3.4).
   The curve is neutral, so it is drawn in the muted colour (design-spec §3.2). */
.reference {
  stroke: rgb(var(--la-card-border-rgb) / 0.6);
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.line {
  stroke: var(--ma-muted, var(--la-color-text-primary));
  stroke-width: 2;
}
.dots {
  stroke: var(--ma-muted, var(--la-color-text-primary));
  stroke-width: 6;
  stroke-linecap: round;
}
.x-labels {
  grid-column: 2;
  display: flex;
  justify-content: space-between;
  gap: 4px;
  white-space: nowrap;
}
.duration-details {
  width: min(264px, 65vw);
}
.duration-details dl {
  margin: 8px 0 0;
  display: grid;
  gap: 4px;
}
.duration-details dl div {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.duration-details dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
</style>
