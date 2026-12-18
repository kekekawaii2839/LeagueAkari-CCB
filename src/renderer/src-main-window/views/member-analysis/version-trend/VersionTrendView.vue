<template>
  <section ref="root" class="version-trend ma-panel ma-workspace ma-page-narrow">
    <div class="controls">
      <div class="segment-control">
        <span aria-hidden="true">{{ text('metricScope') }}</span>
        <MemberAnalysisSegments
          :model-value="metricScope"
          :options="scopeOptions"
          :slot-width="80"
          :ariaLabel="text('metricScope')"
          @update:model-value="switchScope"
        />
      </div>
      <label v-if="!squadSelected" class="member-control"
        >{{ text('member')
        }}<NSelect
          :value="request.memberId"
          :options="members"
          @update:value="update({ memberId: $event, includeMemberIds: [], excludeMemberIds: [] })"
      /></label>
      <div v-if="!squadSelected" class="segment-control">
        <span aria-hidden="true">{{ text('role') }}</span>
        <MemberAnalysisSegments
          :model-value="request.role"
          :options="roles"
          :render-label="renderRoleSegmentLabel"
          :slot-width="96"
          :ariaLabel="text('role')"
          @update:model-value="selectRole"
        />
      </div>
      <label class="metric-control"
        >{{ text('metric')
        }}<MetricSelect
          :value="trendMetricId(request.metric)"
          :metrics="trendMetricIds[metricScope]"
          :disabled="laneDisabledMetrics"
          @update:value="selectMetric"
      /></label>
      <label v-if="!squadSelected" class="champion-control"
        >{{ text('champion')
        }}<ChampionSelect
          :value="request.champion"
          :options="championOptions"
          clearable
          @update:value="update({ champion: $event })"
      /></label>
      <div class="segment-control">
        <span aria-hidden="true">{{ text('axis') }}</span>
        <MemberAnalysisSegments
          :model-value="request.axis"
          :options="axisOptions"
          :slot-width="80"
          :ariaLabel="text('axis')"
          @update:model-value="selectAxis"
        />
      </div>
      <div v-if="request.axis === 'time'" class="segment-control">
        <span aria-hidden="true">{{ text('timeBucket') }}</span>
        <MemberAnalysisSegments
          :model-value="request.timeBucket"
          :options="timeBucketOptions"
          :slot-width="80"
          :ariaLabel="text('timeBucket')"
          @update:model-value="selectTimeBucket"
        />
      </div>
      <NButton :aria-expanded="advanced" @click="advanced = !advanced">{{
        text('filters')
      }}</NButton>
    </div>
    <div v-if="advanced" class="controls advanced">
      <label
        >{{ text('patchFrom')
        }}<NInput :value="request.patchFrom" @update:value="update({ patchFrom: $event })"
      /></label>
      <label
        >{{ text('patchTo')
        }}<NInput :value="request.patchTo" @update:value="update({ patchTo: $event })"
      /></label>
      <label
        >{{ text('dateFrom')
        }}<NInput
          :value="request.dateFrom"
          placeholder="YYYY-MM-DD"
          @update:value="update({ dateFrom: $event })"
      /></label>
      <label
        >{{ text('dateTo')
        }}<NInput
          :value="request.dateTo"
          placeholder="YYYY-MM-DD"
          @update:value="update({ dateTo: $event })"
      /></label>
      <label class="side-control"
        >{{ text('side')
        }}<NSelect
          :value="request.side"
          :options="sideOptions"
          @update:value="update({ side: $event })"
      /></label>
      <label class="outcome-control"
        >{{ text('outcome')
        }}<NSelect
          :value="request.outcome"
          :options="outcomeOptions"
          @update:value="update({ outcome: $event })"
      /></label>
      <label
        >{{ text('durationMin')
        }}<NInputNumber
          :value="request.durationMin"
          :min="0"
          :max="180"
          @update:value="update({ durationMin: $event })"
      /></label>
      <label
        >{{ text('durationMax')
        }}<NInputNumber
          :value="request.durationMax"
          :min="0"
          :max="180"
          @update:value="update({ durationMax: $event })"
      /></label>
      <label
        >{{ text('includeMembers')
        }}<NSelect
          :value="request.includeMemberIds"
          multiple
          :options="includeOptions"
          @update:value="update({ includeMemberIds: $event })"
      /></label>
      <label
        >{{ text('excludeMembers')
        }}<NSelect
          :value="request.excludeMemberIds"
          multiple
          :options="excludeOptions"
          @update:value="update({ excludeMemberIds: $event })"
      /></label>
    </div>
    <MemberAnalysisAlert v-if="error" class="trend-status-alert" :title="error">
      <template v-if="$slots['error-action']" #action>
        <slot name="error-action" :loading="loading" />
      </template>
    </MemberAnalysisAlert>
    <!-- Nothing to show yet: the spinner takes the middle of the free area below the controls.
         A retained chart stays put and shows the spinner beside its title instead. -->
    <MemberAnalysisLoading v-if="updating && !result?.points.length" page />
    <template v-if="result">
      <MemberAnalysisEmpty
        v-if="!result.points.length && !updating"
        :text="text(result.metric.scope === 'squad' ? 'squadEmpty' : 'empty')"
      />
      <template v-else-if="result.points.length">
        <div class="chart-heading">
          <h3>
            <MetricHelp
              v-if="resultHelp"
              :label="trendMetricLabel(result.metric)"
              :definition="resultHelp"
            />
            <template v-else>{{ trendMetricLabel(result.metric) }}</template>
          </h3>
          <span v-if="referenceLabel" :id="referenceLegendId" class="unit reference-legend">
            {{ referenceLabel }}
          </span>
          <MemberAnalysisLoading v-if="updating" />
        </div>
        <div ref="plotArea" class="plot-scroll" tabindex="0" :aria-label="text('chart')">
          <svg
            :viewBox="`0 0 ${plotWidth} ${plotHeight}`"
            width="100%"
            :height="plotHeight"
            role="img"
            :aria-label="`${trendMetricLabel(result.metric)} · ${text('chart')}`"
            :aria-describedby="chartDescription"
          >
            <g class="grid">
              <line
                v-for="tick in gridTicks"
                :key="tick"
                x1="78"
                :x2="plotWidth - 28"
                :y1="y(tick)"
                :y2="y(tick)"
                :class="{ zero: tick === 0 }"
              />
            </g>
            <line
              v-if="referenceValue !== undefined"
              class="reference-line"
              stroke-dasharray="7 4"
              x1="78"
              :x2="plotWidth - 28"
              :y1="y(referenceValue)"
              :y2="y(referenceValue)"
              aria-hidden="true"
              pointer-events="none"
            />
            <g class="axis">
              <text v-for="tick in ticks" :key="tick" x="70" :y="y(tick) + 4" text-anchor="end">
                {{ axisLabel(tick) }}
              </text>
              <template v-for="(point, index) in visiblePoints" :key="point.bucketKey">
                <text
                  v-if="visibleLabels.has(index)"
                  :x="x(index)"
                  :y="plotHeight - 25"
                  text-anchor="middle"
                >
                  {{ point.label }}
                </text>
              </template>
            </g>
            <g aria-hidden="true" pointer-events="none">
              <line
                v-for="segment in segments"
                :key="segment.key"
                class="series"
                :x1="x(segment.from)"
                :y1="y(plotPoints[segment.from].value!)"
                :x2="x(segment.to)"
                :y2="y(plotPoints[segment.to].value!)"
              />
            </g>
            <g
              v-for="(point, index) in plotPoints"
              :key="point.bucketKey"
              role="button"
              tabindex="0"
              :aria-label="`${point.bucketKey} · ${point.value === null ? text('missing') : formatted(point.value)} · ${point.validGames}`"
              :aria-pressed="selectedBucket === point.bucketKey"
              @click="select(point.bucketKey)"
              @keydown.enter.prevent="select(point.bucketKey)"
              @keydown.space.prevent="select(point.bucketKey)"
            >
              <rect
                v-if="point.value !== null"
                class="point-hit"
                :x="x(index) - 12"
                :y="y(point.value) - 12"
                width="24"
                height="24"
              />
              <circle
                v-if="point.value !== null"
                class="point"
                :class="{ selected: selectedBucket === point.bucketKey }"
                :cx="x(index)"
                :cy="y(point.value)"
                :r="selectedBucket === point.bucketKey ? 4 : 3"
              />
              <text v-else class="axis" :x="x(index)" :y="plotHeight / 2" text-anchor="middle">
                —
              </text>
            </g>
          </svg>
        </div>

        <div class="table-heading">
          <h3>{{ text('exactValues') }}</h3>
          <NPagination
            v-if="result.points.length > 50"
            v-model:page="page"
            :page-size="50"
            :item-count="result.points.length"
            :page-slot="5"
          />
        </div>
        <div
          ref="tableArea"
          class="table-scroll"
          tabindex="0"
          role="region"
          :aria-label="text('exactValues')"
          :style="{ maxHeight: `${tableHeight}px` }"
        >
          <table :aria-label="text('exactValues')">
            <thead>
              <tr>
                <th>{{ text(result.axis === 'time' ? 'time' : 'patch') }}</th>
                <th>{{ trendMetricLabel(result.metric) }}</th>
                <th>{{ text('sample') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="point in visiblePoints"
                :key="point.bucketKey"
                :class="{ selected: selectedBucket === point.bucketKey }"
              >
                <th>
                  <NButton
                    text
                    class="ma-text-hit"
                    :aria-pressed="selectedBucket === point.bucketKey"
                    @click="select(point.bucketKey)"
                    >{{ point.label }}</NButton
                  ><span v-if="result.axis === 'time'" class="bucket-patches">{{
                    point.patches.join(' · ')
                  }}</span>
                </th>
                <td
                  :class="winRateMetric ? winRateClass(point.value) : undefined"
                  :title="point.interval ? intervalLabel(point) : undefined"
                  :tabindex="point.interval ? 0 : undefined"
                  :aria-label="point.interval ? intervalLabel(point) : undefined"
                >
                  {{ point.value === null ? text('missing') : formatted(point.value) }}
                </td>
                <td>{{ point.validGames }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>
  </section>
</template>

<script lang="ts">
// Budget the secondary table, never clip the primary chart on short windows.
export function calculateTrendTableHeight(
  availableHeight: number,
  precedingHeight: number,
  bottomPadding: number
): number {
  if (![availableHeight, precedingHeight, bottomPadding].every(Number.isFinite)) return 240
  // Keep the header and at least one data row reachable without reserving a
  // large secondary viewport that pushes the whole page below a short window.
  return Math.max(80, Math.min(320, availableHeight - precedingHeight - bottomPadding - 4))
}
export function calculateTrendPlotHeight(
  availableHeight: number,
  precedingHeight: number,
  bottomPadding: number,
  currentPlotHeight: number
): number {
  if (![availableHeight, precedingHeight, bottomPadding, currentPlotHeight].every(Number.isFinite))
    return 280
  // Reposition SVG marks/axes instead of scaling their text. Reserve a table
  // header plus one row; expanded filters may still need ordinary page scroll.
  return Math.max(
    180,
    Math.min(280, currentPlotHeight + availableHeight - precedingHeight - bottomPadding - 80 - 4)
  )
}
</script>
<script setup lang="ts">
import { useMemberAnalysisChampionMatch } from '../useMemberAnalysisChampionMatch'

import { computed, ref, useId, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { NButton, NInput, NInputNumber, NSelect, NPagination } from 'naive-ui'
import MetricHelp from '../MetricHelp.vue'
import ChampionSelect from '../components/ChampionSelect.vue'
import MetricSelect from '../components/MetricSelect.vue'
import MemberAnalysisSegments from '../components/MemberAnalysisSegments.vue'
import MemberAnalysisAlert from '../components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../components/MemberAnalysisLoading.vue'
import { formatAxisTick, formatDecimal } from '../metric-defs'
import {
  formatMetricValue,
  metricById,
  metricHelp,
  metricLaneDisabled,
  metricName
} from '../metrics'
import { renderRoleSegmentLabel } from '../role-select-label'
import { isWinRateKey, winRateClass } from '../visualization'
import { trendAxisExtent, trendValueInRange, trendValueRange } from './axis'
import {
  trendMetrics,
  isSquadTrend,
  trendRequestKey,
  type TrendMetric,
  type TrendRequest,
  type TrendResult
} from './domain'
import { trendKey, trendMetricId, trendMetricIds } from './metric-ids'

export type TrendCopyKey =
  | 'patchNotesTitle'
  | 'referenceLine'
  | 'member'
  | 'role'
  | 'metric'
  | 'metricScope'
  | 'personalScope'
  | 'teamScope'
  | 'champion'
  | 'filters'
  | 'patchFrom'
  | 'patchTo'
  | 'dateFrom'
  | 'dateTo'
  | 'side'
  | 'outcome'
  | 'durationMin'
  | 'durationMax'
  | 'includeMembers'
  | 'excludeMembers'
  | 'empty'
  | 'squadEmpty'
  | 'unit'
  | 'chart'
  | 'exactValues'
  | 'patch'
  | 'sample'
  | 'missing'
  | 'all'
  | 'blue'
  | 'red'
  | 'win'
  | 'loss'
  | 'axis'
  | 'time'
  | 'timeBucket'
  | 'day'
  | 'week'
  | 'month'
const props = defineProps<{
  request: TrendRequest
  result: TrendResult | null
  loading: boolean
  error: string | null
  members: { label: string; value: string }[]
  roles: { label: string; value: TrendRequest['role'] }[]
  champions: { label: string; value: string }[]
  filterSummary: string
  text: (key: TrendCopyKey, values?: Record<string, string | number>) => string
}>()
const emit = defineEmits<{ 'update:request': [request: TrendRequest] }>()
const { championOption } = useMemberAnalysisChampionMatch()
// Labels follow the client's names; canonical values stay stable as language/resources change.
const championOptions = computed(() => props.champions.map(({ value }) => championOption(value)))
const advanced = ref(false)
const root = ref<HTMLElement | null>(null)
const plotArea = ref<HTMLElement | null>(null)
const tableArea = ref<HTMLElement | null>(null)
const tableHeight = ref(240)
const chartWidth = ref(900)
const plotHeight = ref(280)
let observer: ResizeObserver | undefined
let frame = 0
let scrollOwner: HTMLElement | null = null
function updateLayout() {
  const panel = root.value
  const table = tableArea.value
  if (!panel?.isConnected || !scrollOwner || !table) return
  const panelRect = panel.getBoundingClientRect()
  const ownerRect = scrollOwner.getBoundingClientRect()
  const naturalTop = panelRect.top - ownerRect.top - scrollOwner.clientTop + scrollOwner.scrollTop
  // The scroll owner's remaining height includes ancestor gutters as well as
  // this panel. Leaving those out makes the outer page overflow by 24px even
  // when the secondary table itself has been correctly constrained.
  let padding = Number.parseFloat(getComputedStyle(panel).paddingBottom) || 0
  for (
    let ancestor = panel.parentElement;
    ancestor && ancestor !== scrollOwner;
    ancestor = ancestor.parentElement
  ) {
    const style = getComputedStyle(ancestor)
    padding +=
      (Number.parseFloat(style.paddingBottom) || 0) +
      (Number.parseFloat(style.borderBottomWidth) || 0)
  }
  const available = scrollOwner.clientHeight - naturalTop
  const preceding = table.getBoundingClientRect().top - panelRect.top
  const previousPlotHeight = plotArea.value?.getBoundingClientRect().height ?? plotHeight.value
  const nextPlotHeight = calculateTrendPlotHeight(available, preceding, padding, previousPlotHeight)
  plotHeight.value = nextPlotHeight
  tableHeight.value = calculateTrendTableHeight(
    available,
    preceding + nextPlotHeight - previousPlotHeight,
    padding
  )
  chartWidth.value = Math.max(560, plotArea.value?.clientWidth ?? 900)
}
function queueLayout() {
  if (frame || typeof requestAnimationFrame === 'undefined') return
  frame = requestAnimationFrame(() => {
    frame = 0
    updateLayout()
  })
}
onMounted(() => {
  if (
    typeof ResizeObserver === 'undefined' ||
    typeof HTMLElement === 'undefined' ||
    !(root.value instanceof HTMLElement)
  )
    return
  scrollOwner = root.value.closest<HTMLElement>('.member-analysis-scroll')
  observer = new ResizeObserver(queueLayout)
  observer.observe(root.value)
  if (scrollOwner) observer.observe(scrollOwner)
  queueLayout()
})
onUnmounted(() => {
  observer?.disconnect()
  if (frame) cancelAnimationFrame(frame)
  frame = 0
  scrollOwner = null
})
watch([advanced, () => props.result, () => props.loading, () => props.error], () =>
  nextTick(queueLayout)
)
const intervalLabel = (point: TrendResult['points'][number]) =>
  point.interval
    ? `${point.value === null ? props.text('missing') : formatted(point.value)} · 95%: ${formatted(point.interval.low)} – ${formatted(point.interval.high)}`
    : ''
// The metric's one name and i, as in every other picker; the scope switch says whose value it is.
// The unit is in the i, not beside the heading (design-spec §4.7).
function trendMetricLabel(metric: TrendMetric) {
  const id = trendMetricId(metric.key)
  return id ? metricName(id) : metric.key
}
const resultHelp = computed(() => (resultMetricId.value ? metricHelp(resultMetricId.value) : ''))
const selectedBucket = ref<string | null>(null)
const referenceLegendId = useId()
const page = ref(1)
const visiblePoints = computed(
  () => props.result?.points.slice((page.value - 1) * 50, page.value * 50) ?? []
)
const legalRange = computed(() =>
  props.result ? trendValueRange(props.result.metric) : { min: -Infinity, max: Infinity }
)
const plotPoints = computed(() =>
  visiblePoints.value.map((point) =>
    point.value === null || trendValueInRange(point.value, legalRange.value)
      ? point
      : { ...point, value: null }
  )
)
const segments = computed(() =>
  plotPoints.value.flatMap((point, index) => {
    const previous = plotPoints.value[index - 1]
    // Missing values and unobserved intervals break the line (design-spec §6).
    if (!previous || previous.value === null || point.value === null || !point.connectPrevious)
      return []
    return [{ key: point.bucketKey, from: index - 1, to: index }]
  })
)
const referenceValue = computed(() => props.result?.metric.referenceValue)
const winRateMetric = computed(() => isWinRateKey(props.result?.metric.key ?? ''))
const referenceLabel = computed(() =>
  referenceValue.value === undefined
    ? null
    : props.text('referenceLine', { value: referenceValue.value === 0 ? '0' : '50%' })
)
const chartDescription = computed(() => (referenceLabel.value ? referenceLegendId : undefined))
const current = computed(() => props.result?.requestKey === trendRequestKey(props.request))
// Reading, or showing a result for earlier selections while the new one is computed.
const updating = computed(() => props.loading || Boolean(props.result && !current.value))
const squadSelected = computed(() => isSquadTrend(props.request.metric))
const metricScope = computed(() => (squadSelected.value ? 'team' : 'personal'))
const scopeOptions = computed(() => [
  { value: 'personal', label: props.text('personalScope') },
  { value: 'team', label: props.text('teamScope') }
])
const rememberedMetric = { personal: 'player:winRate', team: 'squad:winRate' }
function switchScope(scope: string | number) {
  if ((scope !== 'personal' && scope !== 'team') || scope === metricScope.value) return
  rememberedMetric[metricScope.value] = props.request.metric
  update({ metric: rememberedMetric[scope] })
}
const metricAvailable = (metric: (typeof trendMetrics)[number], role: TrendRequest['role']) =>
  !(metric.scope === 'jungle' && role !== 'JUNGLE') &&
  !(metric.key.startsWith('player:laneGank') && role === 'JUNGLE')
const update = (change: Partial<TrendRequest>) => {
  const next = { ...props.request, ...change }
  const metric = trendMetrics.find((metric) => metric.key === next.metric)
  if (metric && !metricAvailable(metric, next.role)) next.metric = 'player:winRate'
  if (squadSelected.value && !isSquadTrend(next.metric)) {
    next.includeMemberIds = next.includeMemberIds.filter((id) => id !== next.memberId)
    next.excludeMemberIds = next.excludeMemberIds.filter((id) => id !== next.memberId)
  }
  emit('update:request', next)
}
// Segment events carry plain values; only the offered options become request fields.
function selectRole(value: string | number) {
  const role = props.roles.find((option) => option.value === value)?.value
  if (role && role !== props.request.role) update({ role })
}
function selectAxis(value: string | number) {
  if ((value === 'patch' || value === 'time') && value !== props.request.axis)
    update({ axis: value })
}
function selectTimeBucket(value: string | number) {
  if (
    (value === 'day' || value === 'week' || value === 'month') &&
    value !== props.request.timeBucket
  )
    update({ timeBucket: value })
}
const includeOptions = computed(() =>
  props.members.map((member) => ({
    ...member,
    disabled:
      (!squadSelected.value && member.value === props.request.memberId) ||
      props.request.excludeMemberIds.includes(member.value)
  }))
)
const excludeOptions = computed(() =>
  props.members.map((member) => ({
    ...member,
    disabled:
      (!squadSelected.value && member.value === props.request.memberId) ||
      props.request.includeMemberIds.includes(member.value)
  }))
)
// 个人 offers every member metric; those the chosen lane rules out stay listed, greyed out.
const laneDisabledMetrics = computed(() =>
  squadSelected.value
    ? []
    : trendMetricIds.personal.filter((id) =>
        metricLaneDisabled(metricById(id)!, props.request.role, 'member')
      )
)
function selectMetric(id: string) {
  const key = trendKey(id, metricScope.value)
  if (key) update({ metric: key })
}
const sideOptions = computed(() => [
  { label: props.text('all'), value: 'all' },
  { label: props.text('blue'), value: 'Blue' },
  { label: props.text('red'), value: 'Red' }
])
const outcomeOptions = computed(() =>
  ['all', 'win', 'loss'].map((value) => ({ label: props.text(value as TrendCopyKey), value }))
)
const axisOptions = computed(() =>
  ['patch', 'time'].map((value) => ({ label: props.text(value as TrendCopyKey), value }))
)
const timeBucketOptions = computed(() =>
  ['day', 'week', 'month'].map((value) => ({ label: props.text(value as TrendCopyKey), value }))
)
const plotWidth = computed(() => chartWidth.value)
const x = (index: number) => {
  const points = visiblePoints.value
  if (points.length <= 1) return 128
  // Real chronological spacing, rather than compressing an unobserved week
  // into a single adjacent category. Exact labels remain available in the table.
  const first = points[0].bucketStartMs,
    last = points.at(-1)!.bucketStartMs
  const ratio =
    props.result?.axis === 'time' && first !== null && last !== null && last > first
      ? (points[index].bucketStartMs! - first) / (last - first)
      : index / (points.length - 1)
  return 128 + ratio * (plotWidth.value - 168)
}
const visibleLabels = computed(() => {
  const points = visiblePoints.value
  const visible = new Set<number>()
  let previous = -Infinity
  points.forEach((_, index) => {
    if (x(index) - previous >= 100) {
      visible.add(index)
      previous = x(index)
    }
  })
  return visible
})
const extent = computed(() =>
  props.result
    ? trendAxisExtent(
        props.result.metric,
        props.result.points.map(({ value }) => value)
      )
    : { min: 0, max: 1 }
)
const ticks = computed(() => {
  const { min, max } = extent.value
  return [min, min * 0.75 + max * 0.25, min / 2 + max / 2, min * 0.25 + max * 0.75, max]
})
const gridTicks = computed(() => ticks.value.filter((tick) => tick !== referenceValue.value))
const y = (value: number) => {
  const { min, max } = extent.value
  const span = max - min
  const ratio = Number.isFinite(span)
    ? (value - min) / span
    : (value / 2 - min / 2) / (max / 2 - min / 2)
  return plotHeight.value - 60 - ratio * (plotHeight.value - 80)
}
// Each metric's one format (design-spec §4.7), as in its tables and details.
const resultMetricId = computed(() => props.result && trendMetricId(props.result.metric.key))
const formatted = (value: number) =>
  resultMetricId.value ? formatMetricValue(resultMetricId.value, value) : String(value)
const axisLabel = (value: number) => {
  const percent = props.result?.metric.format === 'pct' || props.result?.metric.format === 'pp'
  const scale = percent ? 100 : 1
  const step = (extent.value.max / 4 - extent.value.min / 4) * scale
  const digits = Math.min(10, Math.max(percent ? 1 : 0, Math.ceil(-Math.log10(step)) + 1))
  const format = props.result?.metric.format
  const text = formatDecimal(value * scale, digits, format === 'pct' ? '%' : '')
  // Whole-gold ticks group their digits (fractional steps keep their precision); durations
  // read 分:秒.
  return formatAxisTick(
    value,
    text,
    digits === 0 || format === 'time' || format === 'minutes' ? format : undefined
  )
}
const select = (patch: string) => {
  selectedBucket.value = selectedBucket.value === patch ? null : patch
}
watch(
  () => props.result,
  () => {
    page.value = 1
    if (
      !current.value ||
      !props.result?.points.some((point) => point.bucketKey === selectedBucket.value)
    )
      selectedBucket.value = null
  }
)
watch(page, () => {
  selectedBucket.value = null
})
watch(
  () => trendRequestKey(props.request),
  () => {
    selectedBucket.value = null
  }
)
</script>

<style scoped>
.version-trend.ma-workspace {
  /* Controls/headings already own their spacing; do not add shared panel gaps. */
  gap: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--la-color-text-primary);
}
.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 8px 12px;
}
.controls > :is(label, .segment-control) {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 148px;
  max-width: 100%;
  color: var(--la-color-text-secondary);
  font-size: 12px;
}
.controls > .segment-control {
  width: auto;
  min-width: 0;
}
/* Dropdowns take their kind's shared width; text and number fields keep 148. */
.controls .metric-control {
  width: var(--ma-select-metric);
}
.controls .member-control {
  width: var(--ma-select-member);
}
.controls .champion-control {
  width: var(--ma-select-champion);
}
.controls .side-control {
  width: var(--ma-select-side);
}
.controls .outcome-control {
  width: var(--ma-select-outcome);
}
.controls > .n-button {
  flex: none;
  align-self: end;
}
.advanced {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--ma-grid);
}
.chart-heading,
.table-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  /* Chart and exact values are separate blocks: 24 from the block above (design-spec §3.4). */
  margin: 24px 0 8px;
}
.chart-heading {
  justify-content: flex-start;
  gap: 8px;
}
.trend-status-alert,
.version-trend > :is(.ma-state-loading, .ma-state-empty) {
  margin-top: 24px;
}
/* Beside the chart title without making the heading taller, so the retained chart never moves. */
.chart-heading > .ma-state-loading {
  height: 0;
}
h3 {
  margin: 0;
}
.unit {
  font-size: 12px;
  color: var(--ma-muted);
}
.plot-scroll {
  overflow-x: auto;
  max-width: 100%;
}
.table-scroll {
  overflow: auto;
  max-width: 100%;
  min-height: 0;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
svg {
  display: block;
  min-width: 560px;
}
.grid line {
  stroke: var(--ma-grid);
}
/* Zero line 1px dashed; line 2, points 3 (selected 4) (design-spec §3.4 尺寸表, §6). */
.grid .zero {
  stroke: var(--ma-grid-strong);
  stroke-dasharray: 3 3;
}
.reference-line {
  stroke: var(--ma-muted);
  stroke-opacity: 0.75;
}
.reference-legend::before {
  display: inline-block;
  width: 18px;
  border-top: 1px dashed var(--ma-muted);
  margin-inline-end: 5px;
  vertical-align: 0.25em;
  content: '';
}
.axis {
  fill: var(--ma-muted);
  font-size: 12px;
}
.series {
  stroke: var(--la-color-link);
  stroke-width: 2;
}
.point {
  fill: var(--la-color-link);
  stroke: var(--la-color-bg-primary);
  stroke-width: 1;
}
.point.selected {
  stroke: var(--la-color-text-primary);
  stroke-width: 2;
}
/* The visible point is small; this keeps the click target at 24×24 (design-spec §3.4). */
.point-hit {
  fill: transparent;
}
svg g[role='button'] {
  cursor: pointer;
}
svg g[role='button']:focus-visible {
  outline: none;
}
svg g[role='button']:focus-visible .point {
  stroke: var(--la-color-text-primary);
  stroke-width: 2;
}
svg g[role='button']:focus-visible text {
  text-decoration: underline;
}
table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 8px 12px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: right;
  white-space: nowrap;
}
thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--la-color-bg-primary);
}
th:first-child {
  text-align: left;
}
tr.selected {
  background: var(--ma-selected);
}
.bucket-patches {
  display: block;
  font-size: 12px;
  color: var(--ma-muted);
}
.plot-scroll:focus-visible,
.table-scroll:focus-visible,
td:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .controls > label {
    width: 160px;
  }
  .controls .metric-control {
    width: min(332px, 100%);
  }
}
</style>
