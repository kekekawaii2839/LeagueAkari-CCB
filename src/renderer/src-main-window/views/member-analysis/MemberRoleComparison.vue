<template>
  <div class="role-comparison-chart">
    <section class="comparison-surface" :aria-label="`${roleName} · ${metricLabel}`">
      <div class="comparison-toolbar">
        <MemberAnalysisSegments
          :model-value="role"
          :options="roleOptions"
          :render-label="renderRoleSegmentLabel"
          :slot-width="96"
          :ariaLabel="uiText('roleCompareRole')"
          @update:model-value="selectRole"
        />
        <span class="comparison-member-count">{{
          uiText('roleMembers', { count: rows.length })
        }}</span>
        <div class="comparison-metric-controls">
          <MetricSelect
            :value="metric"
            :metrics="comparisonMetrics"
            :disabled="laneDisabledMetrics"
            :aria-label="uiText('roleCompareMetric')"
            class="metric-select"
            @update:value="selectMetric"
          />
          <div class="comparison-series-legend" :aria-label="uiText('roleCompareSeries')">
            <span v-for="label in seriesLabels" :key="label" :data-series="label">{{
              seriesName(label)
            }}</span>
          </div>
          <MetricHelp :label="uiText('roleMetricHelp')" :definition="metricDefinition" icon-only />
        </div>
      </div>
      <div
        v-if="rows.length"
        class="comparison-scroll"
        tabindex="0"
        :aria-label="uiText('roleCompareScroll')"
      >
        <div class="comparison-chart" :style="{ '--member-count': rows.length }">
          <div class="plot">
            <div class="plot-axis" aria-hidden="true">
              <div
                v-for="tick in ticks"
                :key="tick"
                class="axis-tick"
                :class="{ 'zero-tick': tick === 0 }"
                :style="{ top: `${position(tick)}%` }"
              >
                <span>{{ tickLabel(tick) }}</span>
              </div>
            </div>
            <div class="plot-columns">
              <div v-for="row in rows" :key="row.player" class="plot-member-group">
                <div
                  v-for="series in seriesFor(row)"
                  :key="series.label"
                  class="plot-column"
                  :data-series="series.label"
                  role="img"
                  :aria-label="
                    uiText('roleCompareBar', {
                      member: shortName(row.player),
                      side: seriesName(series.label),
                      metric: metricLabel,
                      value: displayValue(series.value),
                      games: uiText('analysisDisplayGames', { count: series.count })
                    })
                  "
                >
                  <div
                    v-if="series.value !== null"
                    class="plot-bar"
                    :class="{ negative: series.value < 0 }"
                    :style="barStyle(series.value)"
                    aria-hidden="true"
                  />
                  <div
                    class="plot-number"
                    :class="{
                      missing: series.value === null,
                      below: series.value !== null && series.value < 0
                    }"
                    :style="{
                      top: `${series.value === null ? position(0) : position(series.value)}%`
                    }"
                  >
                    <strong>{{ displayValue(series.value) }}</strong>
                    <span>{{ uiText('analysisDisplayGames', { count: series.count }) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="member-columns">
            <article v-for="row in rows" :key="row.player" class="member-column">
              <div class="member-identity">
                <MemberProfileAvatar :icon-id="store.memberProfileIcons[row.player] ?? null" />
                <span
                  ><strong>{{ shortName(row.player) }}</strong
                  ><small>{{ uiText('analysisDisplayGames', { count: row.games }) }}</small></span
                >
              </div>
              <div class="member-result">
                <span>{{ metricName('winRate') }}</span
                ><strong :class="winRateClass(row.winRate)">{{
                  formatMetricValue('winRate', row.winRate)
                }}</strong>
              </div>
              <WinRateInterval :wins="row.wins" :games="row.games" />
              <div class="result-scale" aria-hidden="true"><span>0%</span><span>100%</span></div>
              <p class="win-loss">
                {{
                  uiText('analysisDisplayWinsLosses', {
                    wins: row.wins,
                    losses: row.games - row.wins
                  })
                }}
              </p>
            </article>
          </div>
        </div>
      </div>
      <MemberAnalysisEmpty
        v-else
        :text="uiText('roleCompareEmpty', { role: roleName })"
        :action="uiText('roleCompareClear')"
        @action="store.resetFilters()"
      />
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MetricSelect from './components/MetricSelect.vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import { renderRoleSegmentLabel } from './role-select-label'
import { aggregateRolesBySide, type RoleAggregate } from './analytics'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { formatAxisTick } from './metric-defs'
import { finiteOrNull, memberOrder, winRateClass } from './visualization'
import WinRateInterval from './WinRateInterval.vue'
import MemberProfileAvatar from './MemberProfileAvatar.vue'
import MetricHelp from './MetricHelp.vue'
import { uiText } from './ui-text'
import { analysisRoleName } from './role-metric-copy'
import { createComparisonAxisFormatter } from './comparison-axis-format'
import { memberMetricValue } from './member-metric-values'
import {
  formatMetricValue,
  metricById,
  metricHelp,
  metricIds,
  metricLaneDisabled,
  metricName,
  metricSigned,
  migrateMetricId
} from './metrics'
import { matchScatterRow } from './scatter-analysis'
import { isSignalMetric } from './signal-metrics'
import './member-analysis-visuals.css'

const store = useMemberAnalysisStore()
const { games: games } = useMemberAnalysisData()
const roleOrder = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
const roleOptions = computed(() =>
  roleOrder.map((value) => ({ value, label: analysisRoleName(value) }))
)
const role = ref<(typeof roleOrder)[number]>('TOP')
function selectRole(value: string | number) {
  const next = roleOrder.find((key) => key === value)
  if (next) role.value = next
}
watch(
  () => store.filters.matchRole,
  (value) => {
    if (value !== 'all') role.value = value
  },
  { immediate: true }
)
const roleName = computed(() => analysisRoleName(role.value))
// Every metric about a member (design-spec §5 指标下拉); lane-dependent ones are grey when the
// chosen lane rules them out.
const comparisonMetrics = metricIds('member')
const metric = ref('gd15')
/** A metric chosen before the catalog keeps its metric under the catalog's id. */
function selectMetric(value: unknown) {
  const id = migrateMetricId(value)
  if (id !== null && comparisonMetrics.includes(id)) metric.value = id
}
const laneDisabledMetrics = computed(() =>
  comparisonMetrics.filter((id) => metricLaneDisabled(metricById(id)!, role.value, 'member'))
)
const metricFormat = computed(() => metricById(metric.value)?.format ?? 'num')
const metricLabel = computed(() => metricName(metric.value))
const metricDefinition = computed(() => metricHelp(metric.value) || metricLabel.value)
const seriesLabels = ['合计', '蓝方', '红方'] as const
const seriesName = (label: (typeof seriesLabels)[number]) =>
  uiText(
    label === '合计'
      ? 'roleCompareTotal'
      : label === '蓝方'
        ? 'tableCompareBlueSide'
        : 'tableCompareRedSide'
  )
const withSignals = computed(() => isSignalMetric(metric.value))
const rows = computed(() => {
  const filtered = aggregateRolesBySide(
    games.value,
    'all',
    store.filters.matchRole,
    store.filters.participant,
    false,
    withSignals.value
  ).filter((row) => row.role === role.value)
  const order = memberOrder(
    filtered.map((row) => row.player),
    store.settings?.members ?? []
  )
  return filtered.sort((a, b) => order.indexOf(a.player) - order.indexOf(b.player))
})
const shortName = (name: string) => name.split('#')[0]
const breakdownRows = computed(
  () =>
    new Map(
      aggregateRolesBySide(
        games.value,
        'all',
        store.filters.matchRole,
        store.filters.participant,
        true,
        withSignals.value
      )
        .filter((row) => row.role === role.value)
        .map((row) => [`${row.player}|${row.sideLabel}`, row])
    )
)
const sideGames = computed(() => ({
  合计: games.value,
  蓝方: games.value.filter((game) => game.side === 'Blue'),
  红方: games.value.filter((game) => game.side === 'Red')
}))
// A lane-dependent metric the chosen lane rules out keeps the chart, with every value 「—」.
const laneRuledOut = computed(() => laneDisabledMetrics.value.includes(metric.value))
/** Matches where the member has a value of the metric: the 「N 场」 under each value. */
const validCounts = computed(() => {
  const counts = new Map<string, number>()
  if (laneRuledOut.value) return counts
  const id = metric.value
  for (const game of games.value)
    for (const player of game.players) {
      if (player.role !== role.value) continue
      if (finiteOrNull(matchScatterRow(game, player, [id])[id]) === null) continue
      for (const label of ['合计', game.side === 'Blue' ? '蓝方' : '红方']) {
        const key = `${player.player}|${label}`
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
  return counts
})
// The member table's values come from its rows; jungle, team and event values from their own
// tables over the member's matches on that side.
const series = computed(
  () =>
    new Map(
      rows.value.map((row) => [
        row.player,
        seriesLabels.map((label) => {
          const source = label === '合计' ? row : breakdownRows.value.get(`${row.player}|${label}`)
          return {
            label,
            value: laneRuledOut.value
              ? null
              : memberMetricValue(
                  sideGames.value[label],
                  row.player,
                  row.role,
                  metric.value,
                  source
                ),
            count: validCounts.value.get(`${row.player}|${label}`) ?? 0
          }
        })
      ])
    )
)
const seriesFor = (row: RoleAggregate) => series.value.get(row.player) ?? []
const values = computed(() =>
  [...series.value.values()].flatMap((list) =>
    list.flatMap((entry) => (entry.value === null ? [] : [entry.value]))
  )
)
// Differences sit around zero; any other metric with values below zero does too.
const twoSided = computed(
  () => metricSigned(metric.value) || values.value.some((value) => value < 0)
)
const percentageAxis = computed(() => {
  const observedMax = Math.max(0, ...values.value)
  // Percentages other than win rate use one zero-based scale for every member
  // and side. Keep some headroom and readable steps, bounded by a true 100%.
  const paddedMax = Math.min(1, Math.max(0.1, observedMax * 1.1))
  const roughStep = paddedMax / 4
  const magnitude = 10 ** Math.floor(Math.log10(roughStep))
  const step = [1, 2, 2.5, 5, 10].find((value) => value >= roughStep / magnitude)! * magnitude
  const max = Math.min(1, Number((Math.ceil(paddedMax / step - 1e-9) * step).toPrecision(12)))
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, index) =>
    Number((index * step).toPrecision(12))
  ).reverse()
  return { max, ticks }
})
// 胜率 fixed 0–100%; other metrics by their data range, bars from zero (design-spec §8).
const extent = computed(() => {
  if (metric.value === 'winRate') return 1
  if (metricFormat.value === 'pct' && !twoSided.value) return percentageAxis.value.max
  const max = Math.max(0, ...values.value.map(Math.abs))
  if (!(max > 0)) return 1
  const step = 10 ** Math.floor(Math.log10(max))
  return Number((Math.ceil(max / step - 1e-9) * step).toPrecision(12))
})
const ticks = computed(() => {
  if (metric.value === 'winRate') return [1, 0.75, 0.5, 0.25, 0]
  if (metricFormat.value === 'pct' && !twoSided.value) return percentageAxis.value.ticks
  return twoSided.value
    ? [extent.value, extent.value / 2, 0, -extent.value / 2, -extent.value]
    : [extent.value, extent.value * 0.75, extent.value / 2, extent.value * 0.25, 0]
})
const position = (value: number) =>
  twoSided.value ? 50 - (value / extent.value) * 50 : 100 - (value / extent.value) * 100
// Percentage points are kept as fractions and read ×100 without a % sign.
const tickScale = computed(() => (metricFormat.value === 'pp' ? 100 : 1))
const axisFormatter = computed(() =>
  createComparisonAxisFormatter(
    ticks.value.map((tick) => tick * tickScale.value),
    metricFormat.value === 'pct'
  )
)
const tickLabel = (value: number) =>
  formatAxisTick(
    value * tickScale.value,
    axisFormatter.value(value * tickScale.value),
    metricFormat.value
  )
const displayValue = (value: number | null) => formatMetricValue(metric.value, value)
const barStyle = (value: number) => ({
  top: `${Math.min(position(value), position(0))}%`,
  height: `${Math.abs(position(value) - position(0))}%`
})
</script>
<style scoped>
.role-comparison-chart {
  min-width: 0;
  font-variant-numeric: tabular-nums;
  --comparison-muted: var(--ma-muted);
  --comparison-total-color: var(--la-color-link);
}
/* The chart sits directly on the page: no card fill, and its controls start on the
   page's own left edge (design decision 2026-12-17). */
.comparison-surface {
  padding: 0;
}
/* Graphite's cyan accent is too close to the blue-side series. Reuse the
   existing warm series token locally, without changing the theme or side colors. */
:global(:root[data-theme-id='graphite'] .role-comparison-chart) {
  --comparison-total-color: var(--ma-series-3);
}
.comparison-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.comparison-member-count {
  border-left: 1px solid var(--ma-grid);
  padding-left: 12px;
  color: var(--comparison-muted);
  font-size: 12px;
}
.comparison-metric-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
/* The small legend uses baseline-aligned text and swatches. Match its optical
   center without moving the shared help button's hit area or other page icons. */
.comparison-metric-controls :deep(.metric-help__icon) {
  transform: translateY(-1px);
}
.metric-select {
  width: var(--ma-select-metric);
  max-width: 100%;
}
h3 {
  margin: 0;
}
@media (max-width: 900px) {
  .comparison-metric-controls {
    margin-left: 0;
  }
}
.comparison-scroll {
  overflow-x: auto;
  padding-top: 38px;
}
.comparison-chart {
  min-width: max(660px, calc(48px + var(--member-count) * 204px));
}
.plot {
  /* Keep the compact outer footprint, but reserve measured two-line label
     clearance inside it. Axis and bars must share this exact data rectangle. */
  --plot-label-top-inset: 14px;
  --plot-label-bottom-inset: 8px;
  position: relative;
  height: 144px;
  margin: 0 0 0 48px;
}
.plot-axis {
  position: absolute;
  inset: var(--plot-label-top-inset) 0 var(--plot-label-bottom-inset);
}
.axis-tick {
  position: absolute;
  left: 0;
  right: 0;
  border-top: 1px solid var(--ma-grid);
}
.axis-tick span {
  position: absolute;
  width: 44px;
  right: calc(100% + 8px);
  top: -9px;
  text-align: right;
  font-size: 12px;
  color: var(--comparison-muted);
}
/* Zero line 1px dashed (design-spec §6). */
.axis-tick.zero-tick {
  border-top-style: dashed;
  border-top-color: var(--ma-muted);
}
.plot-columns {
  position: absolute;
  inset: var(--plot-label-top-inset) 0 var(--plot-label-bottom-inset);
  display: grid;
  grid-template-columns: repeat(var(--member-count), minmax(0, 1fr));
}
.plot-member-group {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding: 0 20px;
}
.plot-member-group:not(:last-child)::after {
  content: '';
  position: absolute;
  top: calc(12px - var(--plot-label-top-inset));
  bottom: calc(12px - var(--plot-label-bottom-inset));
  right: 0;
  width: 1px;
  background: var(--ma-grid);
  pointer-events: none;
}
.comparison-series-legend {
  display: flex;
  margin-left: 8px;
  gap: 10px;
  font-size: 12px;
}
.comparison-series-legend span::before {
  content: '';
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 4px;
  border-radius: 2px;
  background: var(--comparison-series-color);
}
/* Color identifies the series, never the sign. Legend swatches and both
   positive/negative bars consume this same local mapping. */
[data-series='合计'] {
  --comparison-series-color: var(--comparison-total-color);
}
[data-series='蓝方'] {
  --comparison-series-color: var(--ma-blue);
}
[data-series='红方'] {
  --comparison-series-color: var(--ma-red);
}
.plot-column {
  position: relative;
}
.plot-bar {
  position: absolute;
  width: 28px;
  left: calc(50% - 14px);
  background: var(--comparison-series-color);
  border-radius: 4px 4px 0 0;
}
.plot-bar.negative {
  border-radius: 0 0 4px 4px;
}
.plot-number {
  position: absolute;
  line-height: 1.5;
  left: 0;
  right: 0;
  transform: translateY(calc(-100% - 10px));
  text-align: center;
}

.plot-number.below {
  transform: translateY(8px);
}
.plot-number strong {
  display: block;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.3;
}
.plot-number span {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  color: var(--comparison-muted);
}
.member-columns {
  display: grid;
  grid-template-columns: repeat(var(--member-count), minmax(0, 1fr));
  margin-left: 48px;
  padding-top: 44px;
}
.member-column {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  justify-self: center;
  display: grid;
  grid-template-rows: subgrid;
  grid-row: span 5;
  min-width: 0;
  padding: 0 18px;
}
.member-column:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 12px;
  bottom: 12px;
  right: 0;
  width: 1px;
  background: var(--ma-grid);
  pointer-events: none;
}
.member-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
  font: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  border-radius: 6px;
  padding: 0;
  margin: 0 0 16px;
  cursor: default;
}
.member-identity strong {
  display: block;
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 600;
}
.member-identity > span:last-child {
  flex: 1;
  min-width: 0;
}
.member-identity small {
  display: block;
  color: var(--comparison-muted);
  font-size: 12px;
  margin-top: 3px;
}
.member-identity small span {
  margin-left: 6px;
}
.member-result {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 8px;
  gap: 4px;
}
.member-result > span {
  font-size: 12px;
  color: var(--comparison-muted);
}
.member-result strong {
  font-size: 14px;
  font-weight: 500;
}
.result-scale {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font-size: 12px;
  color: var(--comparison-muted);
}
.win-loss {
  font-size: 12px;
  color: var(--comparison-muted);
  margin: 8px 0 0;
}
.win-loss span {
  margin: 0 5px;
}
button:focus-visible,
summary:focus-visible,
.comparison-scroll:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 3px;
}
@media (max-width: 950px) {
  .plot {
    height: 144px;
  }
  .member-column {
    padding: 0 18px;
  }
}

@media (max-height: 680px) {
  .plot {
    /* Short windows keep the member cards below as the only name labels (user decision
       2026-12-17); the space a per-bar name line used goes back to the bars. */
    height: 112px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .member-identity {
    transition: background-color 140ms ease-out;
  }
}
</style>
