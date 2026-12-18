<template>
  <div ref="root" class="ma-panel ma-workspace ma-page-narrow ma-results early-results">
    <div class="ma-view-toolbar">
      <MemberAnalysisSegments
        :model-value="timing"
        :options="timingOptions"
        :ariaLabel="uiText('earlyViewTiming')"
        @update:model-value="changeTiming"
      />
      <MemberAnalysisSegments
        :model-value="group"
        :options="groupOptions"
        :slot-width="uiLocale().startsWith('zh') ? 80 : 104"
        :ariaLabel="uiText('earlyViewGroup')"
        @update:model-value="changeGroup"
      />
    </div>
    <MemberAnalysisEmpty
      v-if="!rows.length"
      :text="uiText('noEarlyGames')"
      :action="uiText('resetFilterConditions')"
      @action="store.resetFilters()"
    />
    <section v-else class="ma-result-table-wrap" :aria-label="uiText('earlyViewTable')">
      <table class="ma-result-table early-table" data-pinned-header>
        <colgroup>
          <col />
          <col />
          <col />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{{ goldMetricName }}</th>
            <th scope="col">{{ uiText('earlyViewGames') }}</th>
            <th scope="col">{{ uiText('rankWinsLosses') }}</th>
            <th scope="col">
              {{ uiText('earlyViewRateRange') }}
              <div class="early-rate early-rate-heading" aria-hidden="true">
                <span />
                <small class="rate-scale"><span>0%</span><span>50%</span><span>100%</span></small>
              </div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="bucket in visibleBuckets"
            :key="bucket.label"
            :class="{ 'is-selected': selectedBucket === bucket.label }"
          >
            <th scope="row">
              <button
                type="button"
                class="early-bucket-button"
                :aria-pressed="selectedBucket === bucket.label"
                @click="selectBucket(bucket.label, $event)"
              >
                {{ bucketLabel(bucket.label) }}
              </button>
            </th>
            <td>{{ bucket.games }}</td>
            <td>{{ bucket.wins }} / {{ bucket.games - bucket.wins }}</td>
            <td>
              <div class="early-rate">
                <span :class="winRateClass(bucket.winRate)"
                  ><MetricHelp
                    :label="formatMetric(bucket.winRate, 'pct')"
                    :definition="bucket.intervalNote" /></span
                ><WinRateInterval
                  :wins="bucket.wins"
                  :games="bucket.games"
                  :low="bucket.games === 1"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
    <div class="ma-section-title">
      <strong>{{
        selectedBucket
          ? uiText('earlyViewSelectedGames', { range: bucketLabel(selectedBucket) })
          : uiText('matchingGames')
      }}</strong>
      <MemberAnalysisDetailClose v-if="selectedBucket" @click="clearSelection" />
      <span v-else class="ma-view-meta">{{
        uiText('earlyViewGroupCount', {
          group: selectedGroup.label,
          games: gameCountText(evidenceGames.length)
        })
      }}</span>
    </div>
    <p v-if="notice" class="ma-chart-note" role="status">{{ uiText(notice) }}</p>
    <div
      ref="evidenceArea"
      class="early-evidence-scroll"
      role="region"
      :aria-label="uiText('matchingGames')"
    >
      <MemberAnalysisEvidenceTable
        :viewport-height="evidenceHeight"
        :games="evidenceGames"
        :columns="gameColumns"
        :context-key="`${timing}|${group}|${selectedBucket}`"
        :scroll-x="650"
        :navigate-to-match="evidenceNavigation"
      />
    </div>
  </div>
</template>
<script lang="ts">
// Reserve a readable native table header, pager and at least one evidence row.
// Truly short viewports retain outer scrolling rather than clipping controls.
export function calculateEarlyEvidenceHeight(
  availableHeight: number,
  precedingHeight: number,
  bottomPadding: number,
  minimumHeight = 128
): number {
  if (![availableHeight, precedingHeight, bottomPadding].every(Number.isFinite)) return 220
  return Math.max(minimumHeight, Math.floor(availableHeight - precedingHeight - bottomPadding - 4))
}
</script>
<script setup lang="ts">
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import type { DataTableColumns } from 'naive-ui'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { aggregateEarlyBuckets } from './analytics'
import {
  earlyBucketLabel,
  earlyBucketMatches,
  earlyGroupMatches,
  earlyGroups,
  earlyResultRows,
  type EarlyGroup
} from './early-results'
import MemberAnalysisEvidenceTable from './MemberAnalysisEvidenceTable.vue'
import WinRateInterval from './WinRateInterval.vue'
import MetricHelp from './MetricHelp.vue'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MemberAnalysisDetailClose from './components/MemberAnalysisDetailClose.vue'
import { formatMetric } from './metric-defs'
import { formatMetricValue, metricName } from './metrics'
import { uiLocale, uiText } from './ui-text'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { useStickyTableHeader } from './useStickyTableHeader'
import { wilsonInterval, winRateClass } from './visualization'
const { games } = useMemberAnalysisData()
const store = useMemberAnalysisStore()
const root = ref<HTMLElement | null>(null)
useStickyTableHeader(root)
const evidenceArea = ref<HTMLElement | null>(null)
const evidenceHeight = ref(220)
let resizeObserver: ResizeObserver | undefined
let layoutMutations: MutationObserver | undefined
let budgetFrame = 0
let scrollOwner: HTMLElement | null = null
function updateEvidenceBudget() {
  const panel = root.value
  const evidence = evidenceArea.value
  if (!panel || !evidence || !scrollOwner || !panel.isConnected) return
  const panelRect = panel.getBoundingClientRect()
  const ownerRect = scrollOwner.getBoundingClientRect()
  // Use the unscrolled position: scrolling the parent must not resize evidence.
  const naturalPanelTop =
    panelRect.top - ownerRect.top - scrollOwner.clientTop + scrollOwner.scrollTop
  let padding = 0
  let ancestor = evidence.parentElement
  while (ancestor && ancestor !== scrollOwner) {
    const style = getComputedStyle(ancestor)
    for (const value of [style.paddingBottom, style.borderBottomWidth, style.marginBottom])
      padding += Number.parseFloat(value) || 0
    ancestor = ancestor.parentElement
  }
  const header = evidence.querySelector<HTMLElement>('.n-data-table-thead')
  const row = evidence.querySelector<HTMLElement>('.n-data-table-tbody > tr')
  const pager = evidence.querySelector<HTMLElement>('.n-data-table__pagination')
  const minimum =
    header && row
      ? Math.ceil(
          header.getBoundingClientRect().height +
            row.getBoundingClientRect().height +
            (pager
              ? pager.getBoundingClientRect().height +
                (Number.parseFloat(getComputedStyle(pager).marginTop) || 0)
              : 0) +
            2
        )
      : 128
  evidenceHeight.value = calculateEarlyEvidenceHeight(
    scrollOwner.clientHeight - naturalPanelTop,
    evidence.getBoundingClientRect().top - panelRect.top,
    padding,
    minimum
  )
}
function queueEvidenceBudget() {
  if (budgetFrame || typeof requestAnimationFrame === 'undefined') return
  budgetFrame = requestAnimationFrame(() => {
    budgetFrame = 0
    updateEvidenceBudget()
  })
}
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(queueEvidenceBudget)
  if (root.value) resizeObserver.observe(root.value)
  if (typeof HTMLElement !== 'undefined' && root.value instanceof HTMLElement) {
    scrollOwner = root.value.closest<HTMLElement>('.member-analysis-scroll')
    let ancestor = root.value.parentElement
    while (ancestor) {
      resizeObserver.observe(ancestor)
      if (ancestor === scrollOwner) break
      ancestor = ancestor.parentElement
    }
    if (scrollOwner && typeof MutationObserver !== 'undefined') {
      layoutMutations = new MutationObserver(queueEvidenceBudget)
      layoutMutations.observe(scrollOwner, { childList: true, subtree: true, characterData: true })
    }
  }
  queueEvidenceBudget()
})
onUnmounted(() => {
  resizeObserver?.disconnect()
  layoutMutations?.disconnect()
  if (budgetFrame) cancelAnimationFrame(budgetFrame)
  budgetFrame = 0
  scrollOwner = null
})
const timing = ref<'15' | '20'>('15')
// The buckets split the team gold difference at the chosen minute (团队经济差@15／@20).
const goldMetric = computed(() => (timing.value === '15' ? 'gold15' : 'gold20'))
const goldMetricName = computed(() => metricName(goldMetric.value))
const timingLabel = (minutes: string) => uiText('earlyViewMinutes', { minutes })
const timingOptions = computed(() =>
  ['15', '20'].map((value) => ({ value, label: timingLabel(value) }))
)
function changeTiming(value: string | number) {
  if (value === '15' || value === '20') timing.value = value
}
const group = ref<EarlyGroup>('all')
const groupKeys = {
  all: 'earlyViewAll',
  behind: 'earlyViewBehind',
  neutral: 'earlyViewNeutral',
  ahead: 'earlyViewAhead'
} as const
// Stored bucket bounds are plain digits; show them as whole gold with digit grouping.
const groupGold = (text: string) =>
  text.replace(/\d{4,}/g, (digits) => formatMetric(Number(digits), 'int'))
const bucketLabel = (value: string) =>
  groupGold(earlyBucketLabel(value, (min, max) => uiText('earlyViewDiffRange', { min, max })))
const groups = computed(() =>
  earlyGroups.map((item) => ({ ...item, label: uiText(groupKeys[item.key]) }))
)
const selectedGroup = computed(() => groups.value.find((item) => item.key === group.value)!)
const gameCountText = (count: number) => uiText('analysisDisplayGames', { count })
const selectedBucket = ref('')
const notice = ref('')
let trigger: HTMLElement | null = null
const rows = computed(() => earlyResultRows(games.value, timing.value))
const buckets = computed(() =>
  aggregateEarlyBuckets(rows.value).map((bucket) => {
    const interval = wilsonInterval(bucket.wins, bucket.games)
    return {
      ...bucket,
      intervalNote: interval
        ? uiText('rateDescription', {
            label: uiText('rate'),
            value: formatMetric(bucket.winRate, 'pct'),
            wins: bucket.wins,
            games: bucket.games,
            low: formatMetric(interval.low, 'pct'),
            high: formatMetric(interval.high, 'pct')
          })
        : uiText('noRate')
    }
  })
)
const visibleBuckets = computed(() =>
  buckets.value.filter(
    (_, index) =>
      group.value === 'all' ||
      (group.value === 'behind' ? index < 3 : group.value === 'neutral' ? index === 3 : index > 3)
  )
)
watch([visibleBuckets, notice, selectedBucket], () => nextTick(queueEvidenceBudget))
// Segment titles carry names only; games per bracket stay in the table below.
const groupOptions = computed(() =>
  groups.value.map((item) => ({ value: item.key, label: item.label }))
)
function changeGroup(value: string | number) {
  const next = groups.value.find((item) => item.key === value)
  if (next) group.value = next.key
}
function selectBucket(label: string, event: MouseEvent) {
  trigger = event.currentTarget as HTMLElement
  selectedBucket.value = selectedBucket.value === label ? '' : label
  notice.value = ''
}
async function clearSelection() {
  selectedBucket.value = ''
  await nextTick()
  if (trigger?.isConnected) {
    trigger.scrollIntoView({ block: 'nearest' })
    trigger.focus({ preventScroll: true })
  }
}
watch([timing, group], () => {
  selectedBucket.value = ''
  notice.value = ''
})
watch(buckets, (next, previous) => {
  const label = selectedBucket.value
  if (
    label &&
    previous?.find((bucket) => bucket.label === label)?.games &&
    !next.find((bucket) => bucket.label === label)?.games
  ) {
    selectedBucket.value = ''
  }
})
const evidenceRows = computed(() =>
  rows.value
    .filter(
      (row) =>
        earlyGroupMatches(row.diff, group.value) &&
        (!selectedBucket.value || earlyBucketMatches(row, selectedBucket.value))
    )
    .sort((a, b) => b.game.timestamp - a.game.timestamp)
)
const evidenceGames = computed(() => evidenceRows.value.map((row) => row.game))
const evidenceNavigation = computed(() => {
  const publishedGeneration = store.overviewGeneration
  const supported = evidenceGames.value
  const source = uiText(
    selectedBucket.value ? 'earlyViewEvidenceBucketSource' : 'earlyViewEvidenceSource',
    {
      timing: timingLabel(timing.value),
      group: selectedGroup.value.label,
      bucket: bucketLabel(selectedBucket.value)
    }
  )
  return (game: MemberAnalysisGame) => {
    if (!supported.includes(game)) return
    if (store.navigateToMatches([game.gameId], source, publishedGeneration)) {
      store.navigateToMatch(game.gameId, source)
    } else {
      const keys = {
        empty: 'scopeErrorEmpty',
        invalid: 'scopeErrorInvalid',
        ambiguous: 'scopeErrorAmbiguous',
        missing: 'scopeErrorMissing',
        stale: 'scopeErrorStale'
      } as const
      notice.value = keys[store.matchListScopeError ?? 'invalid']
    }
  }
})
const diffsByGame = computed(
  () => new Map(evidenceRows.value.map((row) => [row.game.gameId, row.diff]))
)
const gameColumns = computed<DataTableColumns<MemberAnalysisGame>>(() => [
  {
    title: goldMetricName.value,
    key: 'diff',
    width: 175,
    align: 'right',
    sorter: (a, b) =>
      (diffsByGame.value.get(a.gameId) ?? 0) - (diffsByGame.value.get(b.gameId) ?? 0),
    render: (game) => formatMetricValue(goldMetric.value, diffsByGame.value.get(game.gameId))
  }
])
</script>
<style scoped>
/* The bucket table and the matching games below it take their content width: a 30% range
   column, the counts, and a rate column whose interval stays under --ma-bar-max; the rest of
   the narrow page stays empty on their right (design-spec §5 数据表). */
.early-results {
  --early-table-width: 860px;
}
.early-table,
.early-results > .ma-section-title,
.early-results > .ma-chart-note,
.early-evidence-scroll {
  max-width: var(--early-table-width);
}
.early-results > .ma-section-title {
  align-items: center;
  /* Same row height with or without the close button, so selecting does not shift the table. */
  min-height: 28px;
}
.early-evidence-scroll {
  min-height: 0;
}
.early-table {
  width: 100%;
  table-layout: fixed;
  /* The pinned header moves (useStickyTableHeader); cells own their borders. */
  border-collapse: separate;
  border-spacing: 0;
}
/* Pinned below the sticky tabs until the table ends. The top rule moves from the row group
   (not drawn with separate borders) onto the header cells. */
.early-table thead {
  border-top: 0;
}
.early-table thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  border-top: 1px solid var(--ma-grid-strong);
  background: var(--la-color-bg-primary);
}
.early-table col:first-child {
  width: 34%;
}
.early-table col:nth-child(2) {
  width: 8%;
}
.early-table col:nth-child(3) {
  width: 14%;
}
.early-table col:last-child {
  width: 44%;
}
/* The header carries the rate scale: 72; rows 48 (design-spec §3.4). */
.early-table thead th {
  box-sizing: border-box;
  height: 72px;
}
.early-table tbody > tr > :is(th, td) {
  box-sizing: border-box;
  height: 48px;
}
.early-rate-heading {
  margin-top: 4px;
}
.rate-scale {
  position: relative;
  display: block;
  height: 20px;
}
.rate-scale > span {
  position: absolute;
  top: 0;
}
.rate-scale > span:first-child {
  left: 0;
}
.rate-scale > span:nth-child(2) {
  left: 50%;
  transform: translateX(-50%);
}
.rate-scale > span:last-child {
  right: 0;
}
.early-bucket-button {
  max-width: 100%;
  font: inherit;
  color: inherit;
  text-align: left;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  padding: 4px 0;
  min-height: 32px;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.early-bucket-button:focus-visible {
  outline: 2px solid var(--la-color-text-primary);
  outline-offset: 3px;
}
.early-bucket-button small {
  display: block;
}
.early-rate {
  display: grid;
  grid-template-columns: 80px minmax(0, 1fr);
  gap: 12px;
  align-items: center;
}
.early-rate :deep(.metric-help) {
  white-space: nowrap;
}
.early-rate small {
  display: block;
}
/* At its full width the table gives the range column less and the rate column more. */
@container ma-results (min-width: 860px) {
  .early-table col:first-child {
    width: 30%;
  }
  .early-table col:nth-child(2) {
    width: 10%;
  }
  .early-table col:nth-child(3) {
    width: 12%;
  }
  .early-table col:last-child {
    width: 48%;
  }
}
@container ma-results (max-width: 560px) {
  .early-table col:nth-child(2) {
    width: 12%;
  }
  .early-table col:nth-child(3) {
    width: 16%;
  }
  .early-table col:last-child {
    width: 38%;
  }
}
@container ma-results (max-width: 760px) {
  .early-rate {
    grid-template-columns: 64px minmax(0, 1fr);
    gap: 8px;
  }
  .early-table th,
  .early-table td {
    padding: 8px;
  }
}
</style>

<style scoped>
@media (max-height: 900px) {
  .early-results .early-table th,
  .early-results .early-table td {
    padding-top: 2px;
    padding-bottom: 2px;
  }
  .early-results .early-bucket-button small {
    display: inline;
    margin-left: 8px;
  }
}
</style>
