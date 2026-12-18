<template>
  <div ref="root" class="ma-panel ma-workspace ma-page-wide jungle-view">
    <div class="jungle-toolbar ma-view-toolbar">
      <MemberAnalysisSegments
        :model-value="state.group"
        :options="groupOptions"
        :slot-width="144"
        :ariaLabel="jungleText('groupLabel')"
        @update:model-value="selectGroup"
      />
      <div class="jungle-summary">
        <label v-if="store.analysisSide === 'all'" class="side-toggle"
          >{{ jungleText('sideToggle') }}<NSwitch v-model:value="store.sideBreakdown" size="small"
        /></label>
      </div>
    </div>
    <section v-if="totals.length" class="jungle-section">
      <div
        ref="comparison"
        class="jungle-table-wrap"
        role="region"
        tabindex="0"
        :aria-label="jungleText('scroll')"
      >
        <table
          class="jungle-table"
          data-pinned-header
          :class="{ 'has-sides': showSides }"
          :style="{ minWidth: `${tableMinWidth}px`, width: `${tableWidth}px` }"
        >
          <colgroup>
            <col class="member-col" />
            <col class="sample-col" />
            <col
              v-for="column in columns"
              :key="column.key"
              :style="{ width: `${responsiveWidth(column)}px` }"
            />
          </colgroup>
          <thead>
            <tr>
              <th
                v-for="key in ['player', 'games']"
                :key="key"
                scope="col"
                :class="key === 'player' ? 'member-column' : 'sample-column'"
                :aria-sort="ariaSort(key)"
              >
                <div class="sortable-heading">
                  <button
                    type="button"
                    class="sort-button"
                    :aria-label="sortActionLabel(key, headingLabel(key))"
                    @click="toggleSort(key)"
                  >
                    <span class="metric-heading-name">{{ headingLabel(key) }}</span
                    ><span class="sort-direction" aria-hidden="true">{{ sortArrow(key) }}</span>
                  </button>
                </div>
              </th>
              <template v-for="column in columns" :key="column.key">
                <JungleCompositionHead
                  v-if="column.kind === 'composition'"
                  :id="column.key"
                  :sort="currentSort"
                  @sort="toggleSort"
                />
                <th v-else scope="col" :aria-sort="ariaSort(column.key)">
                  <div class="sortable-heading">
                    <button
                      type="button"
                      class="sort-button"
                      :aria-label="sortActionLabel(column.key, headingLabel(column.key))"
                      @click="toggleSort(column.key)"
                    >
                      <span class="metric-heading-name">{{ headingLabel(column.key) }}</span
                      ><span class="sort-direction" aria-hidden="true">{{
                        sortArrow(column.key)
                      }}</span>
                    </button>
                    <MetricHelp
                      v-if="jungleMetricHelp(column.key)"
                      :label="headingLabel(column.key)"
                      :definition="jungleMetricHelp(column.key)"
                      icon-only
                    />
                  </div>
                </th>
              </template>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in sortedRows"
              :key="item.row.player"
              class="member-row"
              :class="{ 'is-selected': state.selected === item.row.player }"
            >
              <th scope="row" class="member-cell">
                <div class="jungle-layer--total member-line">
                  <button
                    :ref="(el) => setTrigger(item.row.player, el)"
                    type="button"
                    class="member-trigger"
                    :aria-expanded="state.selected === item.row.player"
                    aria-controls="jungle-details"
                    :aria-label="
                      jungleText(
                        state.selected === item.row.player ? 'closeMember' : 'openMember',
                        {
                          member: short(item.row.player)
                        }
                      )
                    "
                    @click="toggle(item.row.player, $event)"
                  >
                    <NIcon
                      class="member-chevron"
                      :component="ChevronRightRound"
                      :size="16"
                      aria-hidden="true"
                    />
                    <MemberProfileAvatar
                      :icon-id="store.memberProfileIcons[item.row.player] ?? null"
                      :size="28"
                    />
                    <span class="member-name" :title="item.row.player">{{
                      short(item.row.player)
                    }}</span>
                  </button>
                </div>
                <template v-if="showSides">
                  <span
                    v-for="side in sides"
                    :key="side"
                    class="jungle-layer--side side-label"
                    :class="side === '蓝方' ? 'ma-blue' : 'ma-red'"
                    >{{ jungleText(side === '蓝方' ? 'blue' : 'red') }}</span
                  >
                </template>
              </th>
              <td class="sample-cell">
                <strong class="jungle-layer--total sample-main">{{
                  uiText('analysisDisplayGames', { count: item.row.games })
                }}</strong>
                <template v-if="showSides">
                  <b
                    v-for="side in sides"
                    :key="side"
                    class="jungle-layer--side sample-side"
                    :class="side === '蓝方' ? 'ma-blue' : 'ma-red'"
                    >{{ sideGamesText(item.row, side) }}</b
                  >
                </template>
              </td>
              <JungleCells :group="state.group" :layers="layers(item.row)" />
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <MemberAnalysisEmpty
      v-else
      :text="jungleText('empty')"
      :action="uiText('resetFilterConditions')"
      @action="store.resetFilters()"
    />
    <section
      v-if="selected"
      id="jungle-details"
      :ref="setDetails"
      class="jungle-details"
      aria-labelledby="jungle-details-heading"
      tabindex="-1"
    >
      <header>
        <h3 id="jungle-details-heading">
          {{ jungleText('details', { member: selected.player }) }}
        </h3>
        <MemberAnalysisDetailClose @click="closeDetails" />
      </header>
      <p class="jungle-detail-summary">
        <strong
          >{{
            jungleText('sample', {
              games: selected.games,
              wins: selected.wins,
              losses: selected.games - selected.wins
            })
          }}
          ·
          {{ selectedRate.before
          }}<span :class="winRateClass(selected.winRate)">{{ selectedRate.value }}</span
          >{{ selectedRate.after }}</strong
        >
        <span
          >·
          {{
            jungleText('interval', {
              low: formatMetricValue('winRate', selectedInterval?.low),
              high: formatMetricValue('winRate', selectedInterval?.high)
            })
          }}</span
        >
      </p>
      <h4>{{ jungleText('campDetails') }}</h4>
      <div
        class="detail-camp-scroll"
        role="region"
        tabindex="0"
        :aria-label="jungleText('campDetails')"
      >
        <JungleCampTable :evidence="evidence(selected)" complete />
      </div>
      <template v-if="showSides"
        ><template v-for="side in sides" :key="side"
          ><h4>
            {{
              jungleText('sideDetails', {
                side: jungleText(side === '蓝方' ? 'blue' : 'red')
              })
            }}
          </h4>
          <div
            class="detail-camp-scroll"
            role="region"
            tabindex="0"
            :aria-label="
              jungleText('sideDetails', {
                side: jungleText(side === '蓝方' ? 'blue' : 'red')
              })
            "
          >
            <JungleCampTable
              :evidence="evidenceFor(selected.player, side)"
              complete
            /></div></template
      ></template>
      <div class="full-metrics">
        <div v-for="metric in jungleDetailMetrics" :key="metric" class="full-metric">
          <JungleMetric :row="selected" :evidence="evidence(selected)" :metric="metric" /><template
            v-if="showSides"
            ><div v-for="side in sides" :key="side" class="full-side">
              <span :class="side === '蓝方' ? 'ma-blue' : 'ma-red'">{{
                jungleText(side === '蓝方' ? 'blue' : 'red')
              }}</span
              ><JungleMetric
                :row="sideRow(selected, side)"
                :evidence="evidenceFor(selected.player, side)"
                :metric="metric"
              /></div
          ></template>
        </div>
      </div>
    </section>
  </div>
</template>
<script lang="ts">
import { reactive } from 'vue'
import type { RoleTableSort } from './role-table-sort'
import type { JungleGroup } from './jungle'
// Session-only: retain valid group/selection/sort across native page tabs without persisting settings.
const sessions = new WeakMap<
  object,
  {
    group: JungleGroup
    selected: string
    sorts: Partial<Record<JungleGroup, RoleTableSort>>
  }
>()
</script>
<script setup lang="ts">
import { ChevronRightRound } from '@vicons/material'
import { NIcon, NSwitch } from 'naive-ui'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MemberAnalysisDetailClose from './components/MemberAnalysisDetailClose.vue'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComponentPublicInstance
} from 'vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import type { JungleAggregate, SideLabel } from './analytics'
import { formatMetricValue, metricGroupName } from './metrics'
import MetricHelp from './MetricHelp.vue'
import { nextRoleTableSort } from './role-table-sort'
import { barGrowth, fitTableColumns } from './table-columns'
import { uiText } from './ui-text'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { useStickyTableHeader } from './useStickyTableHeader'
import { memberOrder, rateSegments, wilsonInterval, winRateClass } from './visualization'
import MemberProfileAvatar from './MemberProfileAvatar.vue'
import {
  compositionColumnWidth,
  compositionDisplay,
  emptyEvidence,
  evidenceKey,
  jungleColumns,
  jungleDetailMetrics,
  jungleEvidence,
  jungleMetricHelp,
  jungleMetricName,
  sortJungleRows,
  useJungleText,
  JungleCells,
  JungleCampTable,
  JungleCompositionHead,
  JungleMetric,
  type JungleColumn
} from './jungle'
const jungleText = useJungleText()
const store = useMemberAnalysisStore()
const { jungle, games } = useMemberAnalysisData()
const state =
  sessions.get(store) ??
  reactive({
    group: 'opening' as JungleGroup,
    selected: '',
    sorts: {} as Partial<Record<JungleGroup, RoleTableSort>>
  })
sessions.set(store, state)
// Three tabs are catalog groups; 发育与对位 gathers role metrics and stays this page's own.
const groupLabels: Record<JungleGroup, () => string> = {
  opening: () => metricGroupName('jungleOpening'),
  gank: () => metricGroupName('jungleGank'),
  objectives: () => metricGroupName('jungleObjectives'),
  development: () => jungleText('groupDevelopment')
}
const groupOptions = computed(() =>
  (Object.keys(groupLabels) as JungleGroup[]).map((value) => ({
    value,
    label: groupLabels[value]()
  }))
)
function selectGroup(value: string | number) {
  if (
    value === 'opening' ||
    value === 'gank' ||
    value === 'objectives' ||
    value === 'development'
  ) {
    if (state.group !== value) cancelDetailScroll()
    state.group = value
  }
}
const root = ref<HTMLElement | null>(null)
useStickyTableHeader(root)
const comparison = ref<HTMLElement | null>(null)
let details: HTMLElement | null = null
const setDetails = (el: Element | ComponentPublicInstance | null) => {
  details = el instanceof HTMLElement ? el : null
}
const triggers = new Map<string, HTMLElement>()
let detailTrigger: HTMLElement | null = null
let detailScrollOwner: HTMLElement | null = null
let detailScrollEpoch = 0
function cancelDetailScroll() {
  detailScrollEpoch++
  if (detailScrollOwner?.isConnected) {
    detailScrollOwner.scrollTo({
      top: detailScrollOwner.scrollTop,
      left: detailScrollOwner.scrollLeft,
      behavior: 'instant'
    })
  }
  detailScrollOwner = null
}
const setTrigger = (player: string, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) triggers.set(player, el)
  else triggers.delete(player)
}
const short = (player: string) => player.split('#')[0]
const totals = computed(() => {
  const rows = jungle.value.filter(
    (row) =>
      row.sideLabel === '总计' ||
      !jungle.value.some((r) => r.player === row.player && r.sideLabel === '总计')
  )
  const order = memberOrder(
    rows.map((r) => r.player),
    store.settings?.members ?? []
  )
  return [...rows].sort((a, b) => order.indexOf(a.player) - order.indexOf(b.player))
})
const showSides = computed(() => store.analysisSide === 'all' && store.sideBreakdown)
const sides = ['蓝方', '红方'] as const
const sideMap = computed(
  () => new Map(jungle.value.map((row) => [evidenceKey(row.player, row.sideLabel), row]))
)
const sideRow = (row: JungleAggregate, side: SideLabel) =>
  sideMap.value.get(evidenceKey(row.player, side))
const sideGamesText = (row: JungleAggregate, side: SideLabel) =>
  uiText('analysisDisplaySideValue', {
    side: uiText(side === '蓝方' ? 'roleTableSideBlue' : 'roleTableSideRed'),
    value: uiText('analysisDisplayGames', { count: sideRow(row, side)?.games ?? 0 })
  })
const populations = computed(() => jungleEvidence(games.value))
const evidenceFor = (player: string, side: SideLabel) =>
  populations.value.get(evidenceKey(player, side)) ?? emptyEvidence()
const evidence = (row: JungleAggregate) => evidenceFor(row.player, row.sideLabel)
const layers = (row: JungleAggregate) => [
  { tone: 'total' as const, row, evidence: evidence(row) },
  ...(showSides.value
    ? sides.map((side) => ({
        tone: side === '蓝方' ? ('blue' as const) : ('red' as const),
        row: sideRow(row, side),
        evidence: evidenceFor(row.player, side)
      }))
    : [])
]
const selected = computed(() => totals.value.find((row) => row.player === state.selected))
// Only the rate inside 「胜率 x%」 takes the win-rate colour (design-spec §3.2).
const selectedRate = computed(() =>
  rateSegments(
    (rate) => jungleText('winRate', { rate }),
    formatMetricValue('winRate', selected.value?.winRate)
  )
)
const selectedInterval = computed(() =>
  wilsonInterval(selected.value?.wins ?? 0, selected.value?.games ?? 0)
)
const columns = computed(() => jungleColumns[state.group])
const currentSort = computed(() => state.sorts[state.group] ?? null)
const sortedRows = computed(() =>
  sortJungleRows(
    totals.value.map((row) => ({ row, evidence: evidence(row) })),
    currentSort.value
  )
)
function toggleSort(key: string) {
  state.sorts[state.group] = nextRoleTableSort(currentSort.value, key)
}
function sortActionLabel(key: string, label: string) {
  const next = nextRoleTableSort(currentSort.value, key)
  return uiText(
    next
      ? next.direction === 'descending'
        ? 'roleTableSortDescending'
        : 'roleTableSortAscending'
      : 'roleTableSortClear',
    { label }
  )
}
const ariaSort = (key: string) =>
  currentSort.value?.key === key ? currentSort.value.direction : 'none'
const sortArrow = (key: string) =>
  currentSort.value?.key === key ? (currentSort.value.direction === 'descending' ? '↓' : '↑') : '↕'
const headingLabel = (key: string) =>
  key === 'player'
    ? uiText('roleTableMember')
    : key === 'games'
      ? uiText('roleTableSample')
      : jungleMetricName(key)

// Frozen member/sample columns keep fixed widths, as in the member-role table.
const frozenWidth = 268
const availableWidth = ref(0)
const textWidth = (text: string) =>
  [...text].reduce((width, character) => width + (character.charCodeAt(0) > 127 ? 14 : 8), 0)
function minimumWidth(column: JungleColumn) {
  // Interval plot (~84px), 16px gap and the 84px rate/record block.
  if (column.kind === 'winRate') return 224
  if (column.kind === 'composition')
    return compositionColumnWidth(column.key, {
      labels: compositionDisplay[column.key].segments.map((segment) => jungleText(segment.label)),
      caption: jungleText(compositionDisplay[column.key].center),
      title: jungleText(compositionDisplay[column.key].title)
    })
  // Label, sort arrow, help control and both cell gutters.
  return Math.max(128, textWidth(headingLabel(column.key)) + 96)
}
const columnsMinWidth = computed(() =>
  columns.value.reduce((sum, column) => sum + minimumWidth(column), 0)
)
const tableMinWidth = computed(() => frozenWidth + columnsMinWidth.value)
// Columns keep their content width; only the win-rate bar grows, up to its longest length
// (design-spec §5 数据表). In that cell the 16 gap, the 84 rate/record block and both gutters
// (20 + 20) leave the rest to the bar. Width the table does not need stays on its right.
const RATE_CELL_FIXED = 140
const fittedWidths = computed(() =>
  fitTableColumns(
    columns.value.map((column) => {
      const min = minimumWidth(column)
      return { min, grow: column.kind === 'winRate' ? barGrowth(min - RATE_CELL_FIXED) : 0 }
    }),
    availableWidth.value - frozenWidth
  )
)
const tableWidth = computed(
  () => frozenWidth + fittedWidths.value.reduce((sum, width) => sum + width, 0)
)
function responsiveWidth(column: JungleColumn) {
  const index = columns.value.findIndex((candidate) => candidate.key === column.key)
  return fittedWidths.value[index] ?? minimumWidth(column)
}
let widthObserver: ResizeObserver | null = null
watch(comparison, (element) => {
  widthObserver?.disconnect()
  widthObserver = null
  if (!element || typeof ResizeObserver === 'undefined') return
  widthObserver = new ResizeObserver(() => {
    if (element.clientWidth > 0) availableWidth.value = element.clientWidth
  })
  widthObserver.observe(element)
})

async function toggle(player: string, event: MouseEvent) {
  if (state.selected === player) {
    await closeDetails()
    return
  }
  cancelDetailScroll()
  const request = detailScrollEpoch
  detailTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  state.selected = player
  await nextTick()
  if (state.selected !== player || request !== detailScrollEpoch || !root.value?.isConnected) return
  detailScrollOwner = root.value.closest<HTMLElement>('.member-analysis-scroll')
  if (event.detail === 0) details?.focus({ preventScroll: true })
  details?.scrollIntoView({
    block: 'start',
    behavior: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'instant'
      : 'smooth'
  })
}
async function closeDetails() {
  cancelDetailScroll()
  const player = state.selected
  const trigger = detailTrigger?.isConnected ? detailTrigger : triggers.get(player)
  detailTrigger = null
  state.selected = ''
  await nextTick()
  if (state.selected || !root.value?.isConnected) return
  trigger?.focus({ preventScroll: true })
  trigger?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !root.value?.contains(event.target as Node)) return
  if (state.selected) {
    event.preventDefault()
    void closeDetails()
  }
}
onMounted(() => document.addEventListener('keydown', escape))
onBeforeUnmount(() => {
  cancelDetailScroll()
  widthObserver?.disconnect()
  document.removeEventListener('keydown', escape)
})
watch(
  () => totals.value.map((row) => row.player),
  (names) => {
    if (state.selected && !names.includes(state.selected)) {
      cancelDetailScroll()
      state.selected = ''
      detailTrigger = null
    }
  },
  { immediate: true }
)
</script>
<style scoped>
.jungle-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.jungle-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-left: auto;
}
.side-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  color: var(--ma-muted);
  font-size: 12px;
  cursor: pointer;
}
/* The table sits directly on the page: no frame or fill (design decision 2026-12-17). */
.jungle-table-wrap {
  /* Frozen identity cells stay inside this layer, below the page navigation. */
  position: relative;
  isolation: isolate;
  max-width: 100%;
  overflow-x: auto;
  scroll-padding-left: 268px;
}
.jungle-table {
  --jungle-layer-total: 44px;
  --jungle-layer-side: 24px;
  /* A header with a legend is 72 (design-spec §3.4): 32px title row, 28px legend row, the
     1px divider and the padding. */
  --jungle-head-height: 72px;
  width: 100%;
  /* Sticky cells own their borders; collapsed borders leave seams while scrolling. */
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
/*
 * Most row cells are rendered by child components (JungleCells has several
 * root cells), which do not carry this view's scope attribute. Select them
 * from this view's own rows, so nested detail tables stay unaffected.
 */
.jungle-table tr > :deep(th),
.jungle-table tr > :deep(td) {
  padding: 10px 20px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: right;
  vertical-align: middle;
}
.jungle-table tr > :deep(:not(:last-child)) {
  border-right: 1px solid var(--ma-grid);
}
/* Every group keeps the ring header height, so switching groups keeps rows in place. */
.jungle-table thead tr {
  height: var(--jungle-head-height);
}
/* The header follows the page below the sticky tabs until the table ends (useStickyTableHeader).
   Frozen identity cells keep their own sticky position and higher layer. */
.jungle-table thead tr > :deep(th) {
  position: relative;
  z-index: 3;
  transform: translateY(var(--ma-table-header-offset, 0px));
  padding-top: 4px;
  padding-bottom: 4px;
  background: var(--la-color-bg-primary);
  box-shadow: 0 1px 0 var(--ma-grid-strong);
  white-space: nowrap;
  vertical-align: bottom;
}
.jungle-table tr > :deep(.composition-head),
.jungle-table tr > :deep(.composition-cell) {
  padding-right: 16px;
  padding-left: 16px;
  text-align: left;
}
.jungle-table tbody tr:last-child > :deep(*) {
  border-bottom: 0;
}
/* Each cell keeps its own fill (frozen cells are opaque) and takes the hover layer on top. */
.jungle-table .member-row:hover > :deep(*) {
  background-image: linear-gradient(var(--ma-hover), var(--ma-hover));
}
.jungle-table .member-row.is-selected > :deep(*) {
  background: var(--ma-selected);
}
.member-col {
  width: 168px;
}
.sample-col {
  width: 100px;
}
.jungle-table .member-column,
.jungle-table .member-cell {
  position: sticky;
  left: 0;
  z-index: 2;
  padding-left: 10px;
  background: var(--la-color-bg-primary);
  text-align: left;
}
.jungle-table .sample-column,
.jungle-table .sample-cell {
  position: sticky;
  left: 168px;
  z-index: 2;
  background: var(--la-color-bg-primary);
  box-shadow: 1px 0 0 var(--ma-grid);
}
.jungle-table thead .member-column,
.jungle-table thead .sample-column {
  z-index: 4;
}
.jungle-table thead .sample-column {
  box-shadow:
    1px 0 0 var(--ma-grid),
    0 1px 0 var(--ma-grid-strong);
}
.jungle-layer--total {
  display: flex;
  align-items: center;
  min-height: var(--jungle-layer-total);
}
.jungle-layer--side {
  display: flex;
  align-items: center;
  height: var(--jungle-layer-side);
  font-size: 12px;
  font-weight: 400;
  white-space: nowrap;
}
.member-line {
  gap: 6px;
  min-width: 0;
}
.member-trigger {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 32px;
  padding: 0 4px 0 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: none;
  color: inherit;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
.member-trigger:hover {
  color: var(--la-color-link);
}
.member-chevron {
  flex: none;
  color: var(--ma-muted);
  transition: transform 0.15s;
}
.member-trigger[aria-expanded='true'] .member-chevron {
  transform: rotate(90deg);
  color: var(--la-color-link);
}
.member-name {
  /* Long identities wrap to two lines rather than collapsing to an ellipsis. */
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 18px;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.side-label {
  padding-left: 22px;
}
.jungle-table .sample-column,
.jungle-table .sample-cell {
  padding-left: 8px;
}
.sample-main,
.sample-side {
  justify-content: flex-end;
}
.sample-main {
  white-space: nowrap;
}
.sortable-heading {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}
.member-column .sortable-heading {
  justify-content: flex-start;
}
.sortable-heading :deep(.metric-help) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 24px;
  min-width: 24px;
}
.sort-button {
  display: grid;
  grid-template-columns: max-content 16px;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 4px 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: inherit;
  cursor: pointer;
}
.sort-button:hover {
  color: var(--la-color-link);
}
.metric-heading-name {
  line-height: 21px;
  white-space: nowrap;
}
.sort-direction {
  width: 16px;
  text-align: center;
  /* One sort-mark style in every table. */
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
.jungle-table th[aria-sort='descending'] .sort-button,
.jungle-table th[aria-sort='ascending'] .sort-button {
  color: var(--la-color-link);
  font-weight: 600;
}
/* One divider above, title 16 below it, close at the top right (design-spec §5 详情区): the
   28 title row starts 12 below the divider, so the centred title line sits 16 below it. */
.jungle-details {
  padding-top: 12px;
  border-top: 1px solid var(--ma-grid-strong);
  scroll-margin-top: 12px;
  /* Full-metric columns follow the details width. */
  container-type: inline-size;
  --jungle-sticky-width: 0px;
}
.jungle-details header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}
.jungle-details header h3 {
  min-width: 0;
  overflow-wrap: anywhere;
  margin: 0;
}
.jungle-view h3 {
  margin: 0 0 12px;
}
.jungle-view h4 {
  margin: 16px 0 12px;
}
.jungle-detail-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin: 4px 0 16px;
  font-size: 14px;
  line-height: 1.5;
}
.jungle-detail-summary strong {
  font-weight: 600;
}
.jungle-detail-summary span {
  color: var(--ma-muted);
}
.detail-camp-scroll {
  max-width: 100%;
  overflow-x: auto;
}
.full-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px 24px;
  margin: 24px 0 0;
}
.full-metric {
  border-bottom: 1px solid var(--ma-grid);
  padding-bottom: 12px;
}
.full-side {
  margin-top: 12px;
}
.full-side > span {
  display: block;
  font-size: 12px;
  margin-bottom: 4px;
}
.jungle-table-wrap:focus-visible,
.detail-camp-scroll:focus-visible,
.member-trigger:focus-visible,
.sort-button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.jungle-table-wrap:focus-visible {
  outline-offset: -2px;
}
@container (max-width: 1100px) {
  .full-metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (max-width: 640px) {
  .full-metrics {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  .member-chevron {
    transition: none;
  }
}
</style>
