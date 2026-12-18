<template>
  <section
    ref="root"
    class="ma-panel ma-workspace ma-page-narrow lp-trend"
    :aria-label="uiText('lpTrendLabel')"
  >
    <span ref="colorProbe" class="lp-trend-color-probe" aria-hidden="true" />
    <div class="ma-view-toolbar lp-trend-controls">
      <MemberAnalysisSegments
        :model-value="queue"
        :options="queueOptions"
        :ariaLabel="uiText('rankedModes')"
        @update:model-value="selectQueue"
      />
      <NSelect
        v-model:value="selectedMember"
        :options="memberOptions"
        :aria-label="uiText('synergyAllMembers')"
      />
      <NSelect
        v-if="accountOptions.length > 2"
        v-model:value="selectedAccount"
        :options="accountOptions"
        :aria-label="uiText('lpTrendAccountFilter')"
      />
      <NButton
        quaternary
        circle
        :loading="updatingCurrentRanks"
        :disabled="!canRead || loading || currentRankCooldown || fullRefreshRunning"
        :aria-label="uiText('lpTrendRefreshCurrent')"
        :title="
          uiText(
            currentRankCooldown
              ? 'lpTrendRefreshCooldown'
              : fullRefreshRunning
                ? 'lpTrendRefreshAnalysisBusy'
                : 'lpTrendRefreshCurrent'
          )
        "
        @click="updateCurrentRanks"
        ><template #icon><NIcon :component="RefreshRound" /></template
      ></NButton>
      <NButton
        v-if="collectingCurrentRanks"
        quaternary
        circle
        :aria-label="uiText('lpTrendRefreshCancel')"
        @click="cancelCurrentUpdate(false)"
        ><template #icon><NIcon :component="CloseRound" /></template
      ></NButton>
    </div>
    <p v-if="currentRankStatus" class="ma-view-meta lp-trend-refresh-status" role="status">
      {{ currentRankStatus }}
    </p>
    <MemberAnalysisAlert v-if="error" :title="uiText('lpTrendLoadFailed')" @retry="reload" />
    <MemberAnalysisLoading v-if="loading && !histories.length" page />
    <template v-else>
      <MemberAnalysisEmpty
        v-if="!visibleObservationCount && !error"
        :text="
          uiText(
            visibleSeries.length && visibleSeries.every((account) => account.unresolved)
              ? 'lpTrendUnresolved'
              : 'lpTrendEmpty'
          )
        "
      />
      <ul
        v-if="visibleSeries.length"
        class="lp-trend-legend"
        :aria-label="uiText('lpTrendAccountLegend')"
      >
        <li v-for="account in visibleSeries" :key="accountStyleIndex(account)">
          <svg
            class="lp-trend-swatch"
            viewBox="0 0 36 16"
            :style="{ color: accountColor(account) }"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="8"
              x2="36"
              y2="8"
              :stroke-dasharray="accountVisual(account).dash.join(' ')"
            />
          </svg>
          <span>{{ account.slot }}. {{ masked(account.name) }}</span>
          <small v-if="account.unresolved">{{ uiText('lpTrendUnresolved') }}</small>
          <small v-if="account.failed">{{ uiText('matchRankMissing') }}</small>
          <small
            v-else-if="
              !account.unresolved && !account.observations.length && visibleObservationCount
            "
          >
            {{ uiText('lpTrendEmpty') }}
          </small>
        </li>
      </ul>
      <template v-if="visibleObservationCount">
        <div
          v-if="
            canRead &&
            domain &&
            plotSeries.some((member) => member.plotPoints.some((point) => point.y !== null))
          "
          class="lp-trend-chart"
          ref="chartRegion"
          :style="{ height: `${chartHeight}px` }"
          role="img"
          :aria-label="uiText('lpTrendLabel')"
        >
          <span
            ref="yAxisTitle"
            class="lp-trend-axis-title lp-trend-axis-title-y"
            aria-hidden="true"
            >{{ uiText('lpTrendProgress') }}</span
          >
          <span
            ref="xAxisTitle"
            class="lp-trend-axis-title lp-trend-axis-title-x"
            aria-hidden="true"
            >{{ uiText('lpTrendObservedAt') }}</span
          >
          <Line :data="chartData" :options="chartOptions" :plugins="chartPlugins" />
        </div>
        <MemberAnalysisEmpty v-else :text="uiText('lpTrendEmpty')" />
      </template>

      <NButton
        v-if="histories.some((member) => member.nextCursor !== null)"
        secondary
        :loading="loading"
        @click="loadOlder"
        >{{ uiText('lpTrendLoadOlder') }}</NButton
      >
    </template>
  </section>
</template>

<script setup lang="ts">
import {
  Chart as ChartJS,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
  type ChartData,
  type ChartOptions,
  type Plugin,
  type ScriptableContext
} from 'chart.js'
import { RefreshRound, CloseRound } from '@vicons/material'
import { NButton, NIcon, NSelect, useThemeVars } from 'naive-ui'
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { Line } from 'vue-chartjs'
import { useStreamerModeMaskedText } from '@renderer-shared/composables/useStreamerModeMaskedText'
import { useInstance } from '@renderer-shared/shards'
import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import type { MemberAnalysisRankObservationHistoryPage } from '@shared/shards/member-analysis'
import type { RankQueue } from '@shared/shards/member-analysis/opponent-ranks'
import { scatterMemberStyle } from '../scatter-member-style'
import { themeMemberColor } from '../theme-member-color'
import { localizedRankLabel } from '../opponent-ranks/format'
import MemberAnalysisSegments from '../components/MemberAnalysisSegments.vue'
import MemberAnalysisAlert from '../components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../components/MemberAnalysisLoading.vue'
import { uiLocale, uiText } from '../ui-text'
import {
  collapseUnchangedRuns,
  MASTER_PROGRESS_BASE,
  markerIndices,
  observationSeries,
  rankProgressDomain,
  rankProgressTick,
  rankTierBoundaries,
  type RankObservationPoint
} from './observation-series'

// Built-in registration is idempotent and runs at component setup, not render.
// The tier-boundary plugin is per chart, never registered globally;
// vue-chartjs owns Chart/resize disposal.
ChartJS.register(LinearScale, LineElement, PointElement, Tooltip)
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const memberAnalysis = useInstance(MemberAnalysisRenderer)
const store = useMemberAnalysisStore()
const { masked } = useStreamerModeMaskedText()
const themeVars = useThemeVars()
const colorProbe = ref<HTMLElement | null>(null)
const accountColors = ref(new Map<number, string>())
const uiFont = computed(() => themeVars.value.fontFamily)
const chartRegion = ref<HTMLElement | null>(null)
const xAxisTitle = ref<HTMLElement | null>(null)
const yAxisTitle = ref<HTMLElement | null>(null)
const chartHeight = ref(440)
let layoutObserver: ResizeObserver | null = null
let layoutMutations: MutationObserver | null = null
let layoutFrame = 0
function measureChart() {
  const chart = chartRegion.value
  const scroller = root.value?.closest?.<HTMLElement>('.member-analysis-scroll')
  if (!chart || !scroller || !root.value) return
  const box = chart.getBoundingClientRect()
  let content = root.value
  while (content.parentElement && content.parentElement !== scroller)
    content = content.parentElement
  // Include the entire tab/content chain, not just the LP card: the outer
  // content wrapper owns bottom padding outside this card's bounding box.
  const top =
    box.top - scroller.getBoundingClientRect().top - (scroller.clientTop || 0) + scroller.scrollTop
  const tail = Math.max(0, content.getBoundingClientRect().bottom - box.bottom)
  const overflow = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
  const available = Math.min(
    scroller.clientHeight - top - tail - 1,
    overflow > 0 ? box.height - overflow : Infinity
  )
  chartHeight.value = Math.max(320, Math.min(760, Math.floor(available)))
}
function queueLayout() {
  if (!canRead.value || typeof requestAnimationFrame === 'undefined' || layoutFrame) return
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0
    measureChart()
  })
}
function disconnectLayout() {
  layoutObserver?.disconnect()
  layoutObserver = null
  layoutMutations?.disconnect()
  layoutMutations = null
  if (layoutFrame) cancelAnimationFrame(layoutFrame)
  layoutFrame = 0
}
function connectLayout() {
  disconnectLayout()
  if (!canRead.value || !root.value) return
  const scroller = root.value.closest?.<HTMLElement>('.member-analysis-scroll')
  if (typeof ResizeObserver !== 'undefined' && scroller) {
    layoutObserver = new ResizeObserver(queueLayout)
    for (let element: HTMLElement | null = root.value; element; element = element.parentElement) {
      layoutObserver.observe(element)
      if (element === scroller) break
    }
  }
  if (typeof MutationObserver !== 'undefined' && scroller) {
    layoutMutations = new MutationObserver(queueLayout)
    layoutMutations.observe(scroller, { childList: true, subtree: true, characterData: true })
  }
  queueLayout()
}
onMounted(connectLayout)
watch(chartRegion, connectLayout, { flush: 'post' })
onBeforeUnmount(disconnectLayout)
const routeActive = ref(true)
onActivated(() => {
  routeActive.value = true
})
onDeactivated(() => {
  routeActive.value = false
})
interface AccountAddress {
  slot: number
  accountIndex: number
}
interface ConfiguredAccount extends AccountAddress {
  name: string
  hasAlternates: boolean
}
interface AccountHistory extends ConfiguredAccount {
  identityKey: string | null
  unresolved: boolean
  failed: boolean
  observations: RankObservationPoint[]
  nextCursor: string | null
}
const root = ref<HTMLElement | null>(null)
const histories = ref<AccountHistory[]>([])
const loading = ref(false)
const error = ref(false)
const updatingCurrentRanks = ref(false)
const collectingCurrentRanks = ref(false)
const currentRankCooldown = ref(false)
const currentRankMessage = ref<{
  key:
    | 'lpTrendRefreshWorking'
    | 'lpTrendRefreshCancelling'
    | 'lpTrendRefreshCancelled'
    | 'lpTrendRefreshFailed'
} | null>(null)
const currentRankFailures = ref<AccountAddress[]>([])
let currentRankRequestId: string | null = null
let currentRankGeneration = 0
let cooldownTimer: ReturnType<typeof setTimeout> | null = null
const fullRefreshRunning = computed(
  () =>
    store.loading ||
    (!!store.job && !['completed', 'failed', 'cancelled'].includes(store.job.status))
)
const queue = ref<RankQueue>('flex')
const selectedMember = ref<number | 'all'>('all')
const selectedAccount = ref<number | 'all'>('all')
const configuredAccounts = computed<ConfiguredAccount[]>(() =>
  (store.settings?.members ?? []).flatMap((member, index) => {
    const alternates = member.alternateAccounts ?? []
    return [member, ...alternates].map((account, accountIndex) => ({
      slot: index + 1,
      accountIndex,
      name: `${account.gameName}#${account.tagLine}`,
      hasAlternates: alternates.length > 0
    }))
  })
)
const accountStyleIndex = ({ slot, accountIndex }: AccountAddress) => accountIndex * 20 + slot - 1
const accountLabel = ({ name, accountIndex, hasAlternates }: ConfiguredAccount) => {
  const account = masked(name)
  if (!hasAlternates) return account
  return accountIndex
    ? uiText('lpTrendAlternateAccount', { account, index: accountIndex })
    : uiText('lpTrendPrimaryAccount', { account })
}
const currentRankStatus = computed(() => {
  const state = currentRankMessage.value
  if (state) return uiText(state.key)
  if (!currentRankFailures.value.length) return ''
  const names = currentRankFailures.value.map(({ slot, accountIndex }) => {
    const account = configuredAccounts.value.find(
      (candidate) => candidate.slot === slot && candidate.accountIndex === accountIndex
    )
    return account ? `${slot}. ${accountLabel(account)}` : String(slot)
  })
  return uiText('lpTrendRefreshFailedAccounts', {
    members: names.join(uiText('lpTrendAccountSeparator'))
  })
})
const theme = ref({ muted: '', grid: '', boundary: '', dark: false })
let themeObserver: MutationObserver | null = null
function syncTheme() {
  if (!root.value) return
  const style = getComputedStyle(root.value)
  theme.value = {
    muted: style.getPropertyValue('--ma-muted').trim(),
    grid: style.getPropertyValue('--ma-grid').trim(),
    boundary: style.getPropertyValue('--ma-grid-strong').trim(),
    dark: document.documentElement.dataset.theme === 'dark'
  }
  // Resolve the shared SVG/CSS tone in this theme's actual color-scheme before
  // passing it to Canvas. Canvas paint styles cannot resolve CSS variables.
  if (colorProbe.value) {
    accountColors.value = new Map(
      configuredAccounts.value.map((account) => {
        const index = accountStyleIndex(account)
        colorProbe.value!.style.color = themeMemberColor(scatterMemberStyle(index).color)
        return [index, getComputedStyle(colorProbe.value!).color]
      })
    )
  }
}
onMounted(() => {
  syncTheme()
  themeObserver = new MutationObserver(syncTheme)
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-theme-id']
  })
})
onBeforeUnmount(() => themeObserver?.disconnect())
watch(configuredAccounts, syncTheme, { flush: 'post' })
const queueOptions = computed(() => [
  { value: 'flex', label: uiText('rankFlex') },
  { value: 'solo', label: uiText('rankSolo') }
])
function selectQueue(value: string | number) {
  if (value === 'flex' || value === 'solo') queue.value = value
}
const memberOptions = computed(() => [
  { value: 'all', label: uiText('synergyAllMembers') },
  ...configuredAccounts.value
    .filter((account) => account.accountIndex === 0)
    .map((account) => ({ value: account.slot, label: masked(account.name) }))
])
const accountOptions = computed(() => [
  { value: 'all', label: uiText('lpTrendAllAccounts') },
  ...configuredAccounts.value
    .filter((account) => account.slot === selectedMember.value)
    .map((account) => ({ value: account.accountIndex, label: accountLabel(account) }))
])
watch(
  selectedMember,
  () => {
    selectedAccount.value = 'all'
  },
  { flush: 'sync' }
)
const allSeries = computed(() =>
  histories.value.map((member) => ({
    ...member,
    plotPoints: collapseUnchangedRuns(observationSeries(member.observations))
  }))
)
const visibleSeries = computed(() =>
  allSeries.value.filter(
    (account) =>
      selectedMember.value === 'all' ||
      (selectedMember.value === account.slot &&
        (selectedAccount.value === 'all' || selectedAccount.value === account.accountIndex))
  )
)
const visibleObservationCount = computed(() =>
  visibleSeries.value.reduce((count, member) => count + member.observations.length, 0)
)
const plotSeries = visibleSeries
const domain = computed(() => {
  const points = plotSeries.value
    .flatMap((member) => member.plotPoints)
    .filter((point): point is NonNullable<typeof point> => point.y !== null)
  const base = rankProgressDomain([points])
  if (!base || selectedMember.value === 'all') return base
  const values = points.map((point) => point.y!)
  const low = Math.min(...values),
    high = Math.max(...values)
  const padding = Math.max(25, (high - low) * 0.1)
  let min = Math.max(0, Math.floor((low - padding) / 25) * 25)
  let max = Math.ceil((high + padding) / 25) * 25
  if (max - min < 100) {
    min = Math.max(0, Math.floor(((low + high) / 2 - 50) / 25) * 25)
    max = min + 100
  }
  return { ...base, min, max }
})
const accountColor = (account: AccountAddress) =>
  accountColors.value.get(accountStyleIndex(account)) ?? themeVars.value.textColor1
// Lines differ by color and dash pattern, the two things the legend shows. Markers
// are thinned to a few points, so they are the same plain dot for every member.
const memberVisuals = [
  { dash: [] },
  { dash: [9, 4] },
  { dash: [3, 4] },
  { dash: [12, 4, 3, 4] },
  { dash: [6, 3, 2, 3] }
] as const
const accountVisual = ({ slot, accountIndex }: AccountAddress) =>
  memberVisuals[(slot - 1 + accountIndex) % memberVisuals.length]
// Horizontal room inside the plot, so the first and latest points are not drawn on
// its edges. Ticks, grid lines and points shift together; the time range is unchanged.
const PLOT_INSET = 16
const formatTime = (value: string | number) => new Date(value).toLocaleString(uiLocale())
function recordRankLabel(observation: RankObservationPoint) {
  return observation.rank.status === 'ranked'
    ? uiText(
        observation.rank.rank.leaguePoints === null ? 'matchRankWithoutLp' : 'matchRankWithLp',
        {
          rank: localizedRankLabel(observation.rank.rank),
          lp: observation.rank.rank.leaguePoints
        }
      )
    : uiText(
        observation.rank.status === 'unranked'
          ? 'matchRankUnranked'
          : observation.rank.status === 'provisional'
            ? 'matchRankProvisional'
            : 'matchRankMissing'
      )
}
// Markers are thinned in pixel space after layout, so dense query sessions never
// stack. Every line keeps its latest and unconnected points; one selected member
// also keeps spaced intermediate points. Hover still reaches every plotted point.
const markerCache = new WeakMap<object, { key: string; indices: Set<number> }>()
function markerShown(
  { chart, datasetIndex, dataIndex }: ScriptableContext<'line'>,
  minGap: number
) {
  const data = chart.data.datasets[datasetIndex]?.data as { x: number; y: number }[] | undefined
  const { x, y } = chart.scales
  if (!data || !x || !y) return true
  const key = [x.left, x.right, x.min, x.max, y.top, y.bottom, y.min, y.max, minGap].join()
  let cached = markerCache.get(data)
  if (cached?.key !== key) {
    cached = {
      key,
      indices: markerIndices(
        data,
        (point) => [x.getPixelForValue(point.x), y.getPixelForValue(point.y)],
        minGap
      )
    }
    markerCache.set(data, cached)
  }
  return cached.indices.has(dataIndex)
}
const chartData = computed<ChartData<'line'>>(() => {
  const markerGap = selectedMember.value === 'all' ? Infinity : 18
  return {
    datasets: plotSeries.value.map((member) => {
      // Points 3, selected 4; lines 2 (design-spec §3.4 尺寸表).
      const radius = selectedMember.value === member.slot ? 4 : 3
      return {
        label: masked(member.name),
        // Missing ranks remain gaps at their actual observation times.
        data: member.plotPoints.map((point) => ({
          x: point.x,
          y: point.y ?? Number.NaN
        })),
        borderColor: accountColor(member),
        backgroundColor: accountColor(member),
        borderWidth: 2,
        borderCapStyle: 'round',
        borderJoinStyle: 'round',
        pointRadius: (context: ScriptableContext<'line'>) =>
          markerShown(context, markerGap) ? radius : 0,
        // A plain filled dot in the line's color for every member.
        pointStyle: 'circle',
        pointBorderWidth: 0,
        pointBackgroundColor: accountColor(member),
        pointHoverRadius: 4,
        pointHoverBorderWidth: 0,
        pointHoverBackgroundColor: accountColor(member),
        pointHitRadius: 5,
        tension: 0,
        spanGaps: false,
        borderDash: [...accountVisual(member).dash]
      }
    })
  }
})
const chartOptions = computed<ChartOptions<'line'>>(() => ({
  locale: uiLocale(),
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  layout: { padding: { left: 26, bottom: 28 } },
  font: { family: uiFont.value, size: 12, weight: 400, lineHeight: 1.5 },
  // Unmarked points stay reachable: the tooltip follows the nearest observation.
  interaction: { mode: 'nearest', intersect: false },
  scales: {
    x: {
      type: 'linear',
      // Clip lines to the whole plot, not to the inset time range, so end points stay whole.
      clip: false,
      min: domain.value
        ? domain.value.from - (domain.value.from === domain.value.to ? 60000 : 0)
        : undefined,
      max: domain.value
        ? domain.value.to + (domain.value.from === domain.value.to ? 60000 : 0)
        : undefined,
      grid: { color: theme.value.grid },
      // No axis lines: with the inset they would frame the plot apart from its grid.
      border: { display: false },
      ticks: {
        color: theme.value.muted,
        padding: 8,
        align: 'inner',
        maxTicksLimit: 4,
        maxRotation: 0,
        font: { family: uiFont.value, size: 12, weight: 400 },
        callback: (value, index, ticks) => {
          const timestamp = Number(value)
          const adjacentTime = ticks[index === 0 ? 1 : index - 1]?.value
          const interval =
            adjacentTime === undefined ? Infinity : Math.abs(timestamp - adjacentTime)
          const { from, to } = domain.value ?? {}
          const crossesYear =
            from !== undefined &&
            to !== undefined &&
            new Date(from).getFullYear() !== new Date(to).getFullYear()
          return new Date(timestamp).toLocaleString(uiLocale(), {
            ...(crossesYear ? { year: 'numeric' as const } : {}),
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            ...(interval < 60000 ? { second: '2-digit' as const } : {}),
            ...(interval < 1000 ? { fractionalSecondDigits: 3 as const } : {})
          })
        }
      },
      title: {
        display: false,
        text: uiText('lpTrendObservedAt'),
        color: theme.value.muted,
        font: { family: uiFont.value, size: 12, weight: 400 },
        padding: { top: 12, bottom: 0 }
      }
    },
    y: {
      type: 'linear',
      min: domain.value?.min,
      max: domain.value?.max,
      afterBuildTicks: (axis) => {
        // Explicit bounds can make Chart.js divide a non-divisible range into
        // fractional ticks despite stepSize. Keep ticks on real LP divisions.
        const quantum = selectedMember.value === 'all' ? 100 : 25
        const seen = new Set<number>()
        axis.ticks = axis.ticks
          .map((tick) => ({ ...tick, value: Math.round(tick.value / quantum) * quantum }))
          .filter((tick) => {
            if (seen.has(tick.value)) return false
            seen.add(tick.value)
            return true
          })
      },
      grid: { color: theme.value.grid },
      border: { display: false },
      ticks: {
        color: theme.value.muted,
        stepSize: domain.value
          ? selectedMember.value === 'all'
            ? Math.max(100, Math.ceil((domain.value.max - domain.value.min) / 1200) * 100)
            : Math.max(25, Math.ceil((domain.value.max - domain.value.min) / 200) * 25)
          : 100,
        maxTicksLimit: 12,
        padding: 10,
        font: { family: uiFont.value, size: 12, weight: 400 },
        callback: (value) => {
          const numeric = Number(value)
          if (selectedMember.value !== 'all') {
            if (numeric >= MASTER_PROGRESS_BASE)
              return `${uiText('lpTrendTopRanks')} · ${numeric - MASTER_PROGRESS_BASE} LP`
            return uiText('matchRankWithLp', {
              rank: rankProgressTick(Math.floor(numeric / 100) * 100, localizedRankLabel),
              lp: numeric % 100
            })
          }
          return numeric === MASTER_PROGRESS_BASE
            ? `${uiText('lpTrendTopRanks')} · 0 LP`
            : rankProgressTick(numeric, localizedRankLabel)
        }
      },
      title: {
        display: false,
        text: uiText('lpTrendProgress'),
        color: theme.value.muted,
        font: { family: uiFont.value, size: 12, weight: 400 },
        padding: { top: 0, bottom: 12 }
      }
    }
  },
  plugins: {
    legend: { display: false },
    datalabels: { display: false },
    tooltip: {
      bodyFont: { family: uiFont.value, size: 14, weight: 400, lineHeight: 1.5 },
      titleFont: { family: uiFont.value, size: 12, weight: 400, lineHeight: 1.5 },
      padding: 12,
      titleMarginBottom: 6,
      callbacks: {
        title: (items) => {
          const item = items[0]
          const point = plotSeries.value[item.datasetIndex]?.plotPoints[item.dataIndex]
          return point ? formatTime(point.observation.fetchedAt) : ''
        },
        label: (item) => {
          const member = plotSeries.value[item.datasetIndex]
          const point = member.plotPoints[item.dataIndex]
          return point ? `${masked(member.name)} · ${recordRankLabel(point.observation)}` : ''
        }
      }
    }
  }
}))
const tierBoundaryPlugin: Plugin<'line'> = {
  id: 'member-analysis-lp-tier-boundaries',
  beforeDatasetsDraw(chart) {
    const {
      ctx,
      chartArea,
      scales: { y }
    } = chart
    ctx.save()
    ctx.strokeStyle = theme.value.boundary
    ctx.setLineDash([5, 4])
    ctx.lineWidth = 1
    for (const boundary of rankTierBoundaries) {
      if (boundary.value < y.min || boundary.value > y.max) continue
      const position = y.getPixelForValue(boundary.value)
      ctx.beginPath()
      ctx.moveTo(chartArea.left, position)
      ctx.lineTo(chartArea.right, position)
      ctx.stroke()
    }
    ctx.restore()
  }
}
const axisTitlePlugin: Plugin<'line'> = {
  id: 'rank-dom-axis-titles',
  afterLayout(chart) {
    const { left, right, top, bottom } = chart.chartArea
    if (xAxisTitle.value) {
      xAxisTitle.value.style.left = `${Math.round(left)}px`
      xAxisTitle.value.style.width = `${Math.round(right - left)}px`
    }
    if (yAxisTitle.value) yAxisTitle.value.style.top = `${Math.round((top + bottom) / 2)}px`
  }
}
const plotInsetPlugin: Plugin<'line'> = {
  id: 'member-analysis-lp-plot-inset',
  // Runs after every layout pass: Chart.js re-places the x scale on each update.
  afterLayout(chart) {
    const x = chart.scales.x
    if (!x) return
    const inset = Math.min(PLOT_INSET, Math.max(0, x.right - x.left) / 4)
    x.left += inset
    x.right -= inset
    x.width = x.right - x.left
    x.configure()
  }
}
const chartPlugins = [tierBoundaryPlugin, axisTitlePlugin, plotInsetPlugin]

let readGeneration = 0
// 50 × 100 observations per account and read; resuming past it stays explicit.
const MAX_HISTORY_PAGES_PER_READ = 50
const canRead = computed(
  () =>
    props.active &&
    routeActive.value &&
    store.settings?.enabled === true &&
    store.settings.experimentalLpTrendEnabled === true
)
watch(canRead, connectLayout, { flush: 'post' })
const rosterKey = computed(() => JSON.stringify(store.settings?.members ?? []))
function reload() {
  return readHistory(false)
}
function loadOlder() {
  return readHistory(true)
}
function cancelCurrentUpdate(invalidate: boolean) {
  const requestId = currentRankRequestId
  if (invalidate) {
    currentRankGeneration++
    currentRankRequestId = null
    updatingCurrentRanks.value = false
    collectingCurrentRanks.value = false
    currentRankMessage.value = null
    currentRankFailures.value = []
  }
  if (!requestId) return
  if (!invalidate) currentRankMessage.value = { key: 'lpTrendRefreshCancelling' }
  void memberAnalysis.cancelCurrentRankRefresh({ requestId }).catch(() => {})
}
async function updateCurrentRanks() {
  if (
    !canRead.value ||
    loading.value ||
    updatingCurrentRanks.value ||
    currentRankCooldown.value ||
    fullRefreshRunning.value
  )
    return
  const requestId = crypto.randomUUID()
  const generation = ++currentRankGeneration
  currentRankRequestId = requestId
  updatingCurrentRanks.value = true
  collectingCurrentRanks.value = true
  currentRankMessage.value = { key: 'lpTrendRefreshWorking' }
  currentRankFailures.value = []
  try {
    const result = await memberAnalysis.refreshCurrentRanks({ requestId })
    if (generation !== currentRankGeneration || !canRead.value) return
    collectingCurrentRanks.value = false
    currentRankRequestId = null
    if (!result.ok) {
      currentRankMessage.value = { key: 'lpTrendRefreshFailed' }
      void memberAnalysis.cancelCurrentRankRefresh({ requestId }).catch(() => {})
      return
    }
    currentRankMessage.value =
      result.value.status === 'cancelled' ? { key: 'lpTrendRefreshCancelled' } : null
    if (result.value.status !== 'cancelled')
      currentRankFailures.value = result.value.members
        .filter((member) => member.status !== 'updated')
        .map(({ memberSlot, accountIndex }) => ({
          slot: memberSlot,
          accountIndex: accountIndex ?? 0
        }))
    // Merge new facts into already-loaded history, including older cursor pages.
    await readHistory(false, true)
  } catch {
    if (generation === currentRankGeneration)
      currentRankMessage.value = { key: 'lpTrendRefreshFailed' }
    void memberAnalysis.cancelCurrentRankRefresh({ requestId }).catch(() => {})
  } finally {
    if (generation === currentRankGeneration) {
      updatingCurrentRanks.value = false
      collectingCurrentRanks.value = false
      currentRankRequestId = null
      currentRankCooldown.value = true
      if (cooldownTimer) clearTimeout(cooldownTimer)
      cooldownTimer = setTimeout(() => {
        currentRankCooldown.value = false
        cooldownTimer = null
      }, 5000)
    }
  }
}
async function readHistory(append: boolean, mergeExisting = false) {
  if (!canRead.value || (append && loading.value)) return
  const generation = ++readGeneration
  const accounts = configuredAccounts.value
  const requestedQueue = queue.value
  const previous = histories.value
  loading.value = true
  error.value = false
  try {
    const next: AccountHistory[] = []
    // Single in-flight read keeps alias-expanded rosters bounded and avoids
    // issuing unused reads after a scope change or deactivation.
    for (const account of accounts) {
      if (generation !== readGeneration || !canRead.value) return
      const { slot: memberSlot, accountIndex } = account
      const existing = previous.find(
        (record) => record.slot === memberSlot && record.accountIndex === accountIndex
      )
      if (append && existing?.nextCursor === null) {
        next.push(existing)
        continue
      }
      // Follow every bounded IPC page so the chart shows the whole history; the
      // page cap only guards against a runaway cursor and leaves a manual resume.
      let first: MemberAnalysisRankObservationHistoryPage | null = null
      let cursor = append ? (existing?.nextCursor ?? null) : null
      let failed = false
      const observations = new Map<string, RankObservationPoint>()
      for (let pages = 0; pages < MAX_HISTORY_PAGES_PER_READ; pages++) {
        let page: MemberAnalysisRankObservationHistoryPage | null = null
        try {
          const reply = await memberAnalysis.getRankObservationHistory({
            memberSlot,
            ...(accountIndex ? { accountIndex } : {}),
            queue: requestedQueue,
            pageSize: 100,
            cursor
          })
          if (
            reply.ok &&
            reply.value.memberSlot === memberSlot &&
            (reply.value.accountIndex ?? 0) === accountIndex &&
            reply.value.queue === requestedQueue &&
            (!first || (reply.value.identityKey ?? null) === (first.identityKey ?? null))
          )
            page = reply.value
        } catch {
          // Transport failure is confined to this configured account, not a fake
          // missing observation. Already read facts remain readable and retry is explicit.
        }
        if (generation !== readGeneration || !canRead.value) return
        if (!page) {
          failed = true
          break
        }
        if (!first) {
          first = page
          // Keep already loaded facts within this identity. A repeated timestamp uses
          // the complete current IPC fact rather than retaining stale rank data.
          if ((append || mergeExisting) && existing?.identityKey === (page.identityKey ?? null))
            for (const observation of existing.observations)
              observations.set(observation.fetchedAt, observation)
        }
        for (const point of page.points)
          observations.set(point.fetchedAt, {
            fetchedAt: point.fetchedAt,
            rank: point.queueRank
          })
        cursor = page.pagination.nextCursor
        if (cursor === null) break
      }
      if (!first) {
        next.push(
          existing
            ? { ...existing, failed: true }
            : {
                ...account,
                identityKey: null,
                unresolved: false,
                failed: true,
                observations: [],
                nextCursor: null
              }
        )
        continue
      }
      next.push({
        ...account,
        identityKey: first.identityKey ?? null,
        unresolved: first.status === 'identity-unresolved',
        failed,
        observations: [...observations.values()],
        // A failed cursor may have expired; retry re-reads from the newest page.
        nextCursor: failed ? null : cursor
      })
    }
    if (generation !== readGeneration || !canRead.value) return
    histories.value = next
    error.value = next.some((member) => member.failed)
    if (
      selectedMember.value !== 'all' &&
      !next.some((member) => member.slot === selectedMember.value)
    )
      selectedMember.value = 'all'
  } catch {
    if (generation === readGeneration && canRead.value) error.value = true
  } finally {
    if (generation === readGeneration) loading.value = false
  }
}
watch(
  [queue, rosterKey],
  ([, currentRoster], previousScope) => {
    cancelCurrentUpdate(true)
    readGeneration++
    loading.value = false
    // A queue/identity change must never relabel old facts as the new selection.
    histories.value = []
    if (previousScope && currentRoster !== previousScope[1]) {
      selectedMember.value = 'all'
      selectedAccount.value = 'all'
    }
    error.value = false
    if (canRead.value) void reload()
  },
  { immediate: true, flush: 'sync' }
)
watch(
  canRead,
  (readable) => {
    if (!readable) cancelCurrentUpdate(true)
    readGeneration++
    loading.value = false
    // Tab changes suspend IO/chart work, not the already loaded facts or selection.
    if (readable && !histories.value.length) void reload()
  },
  { flush: 'sync' }
)
onBeforeUnmount(() => {
  cancelCurrentUpdate(true)
  if (cooldownTimer) clearTimeout(cooldownTimer)
  readGeneration++
})
</script>

<style scoped>
.lp-trend {
  color-scheme: light;
  font-family: v-bind(uiFont);
  font-size: 14px;
  min-width: 0;
}
:global([data-theme='dark'] .lp-trend) {
  color-scheme: dark;
}
.lp-trend-color-probe {
  position: absolute;
  width: 0;
  height: 0;
  visibility: hidden;
  pointer-events: none;
  overflow: hidden;
}
.lp-trend-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.lp-trend-refresh-status {
  margin: 0;
  overflow-wrap: anywhere;
}
/* The member and account pickers both list Riot IDs: the shared member-picker width. */
.lp-trend-controls > .n-select {
  width: var(--ma-select-member);
  max-width: 100%;
}
.lp-trend-chart {
  position: relative;
  min-height: 320px;
  min-width: 0;
}
.lp-trend-axis-title {
  position: absolute;
  z-index: 1;
  pointer-events: none;
  color: var(--ma-muted);
  font-family: v-bind(uiFont);
  font-size: 12px;
  font-weight: 400;
  line-height: 20px;
}
.lp-trend-axis-title-x {
  bottom: 0;
  left: 0;
  width: 100%;
  text-align: center;
}
.lp-trend-axis-title-y {
  left: 0;
  top: 50%;
  writing-mode: horizontal-tb;
  white-space: nowrap;
  transform: translateY(-50%);
  letter-spacing: 0;
}
/* The legend belongs to the chart block: 12 above the chart, not the 24 between blocks. */
.lp-trend-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 0;
  margin: 0 0 -12px;
  list-style: none;
}
/* Legend entries are account names: player IDs are 600 (design-spec §3.3). */
.lp-trend-legend li {
  font-size: 12px;
  font-weight: 600;
  line-height: 1.5;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-wrap: anywhere;
}
.lp-trend-swatch {
  width: 36px;
  height: 16px;
  flex: none;
  stroke: currentColor;
  stroke-width: 2px;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.lp-trend small {
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
</style>
