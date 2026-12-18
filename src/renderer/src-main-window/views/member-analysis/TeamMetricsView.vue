<template>
  <section
    ref="container"
    class="ma-panel ma-page-wide team-metrics-view"
    :aria-label="uiText('teamTableTitle')"
  >
    <div class="team-metrics-toolbar">
      <NSelect
        v-model:value="group"
        :options="groupOptions"
        :aria-label="uiText('teamTableChooseGroup')"
      />
      <label v-if="store.analysisSide === 'all'" class="team-metrics-side">
        {{ uiText('roleTableSplitSides') }}
        <NSwitch
          v-model:value="sideBreakdown"
          size="small"
          :aria-label="uiText('roleTableSplitSides')"
        />
      </label>
    </div>
    <MemberAnalysisEmpty
      v-if="!games.length"
      :text="uiText('teamTableEmpty')"
      :action="uiText('resetFilterConditions')"
      @action="store.resetFilters()"
    />
    <div v-else class="team-metrics-tables">
      <div
        v-for="(tableSections, tableIndex) in tables"
        :key="tableIndex"
        class="team-metrics-scroll"
        tabindex="0"
        role="region"
        :aria-label="uiText('teamTableScroll')"
      >
        <table
          data-pinned-header
          :aria-label="
            tables.length > 1
              ? uiText('teamTableNumbered', { index: tableIndex + 1 })
              : uiText('teamTableTitle')
          "
        >
          <thead>
            <tr>
              <th scope="col">{{ uiText('teamTableMetric') }}</th>
              <th
                v-for="column in columns"
                :key="column.index"
                scope="col"
                :class="{ 'team-metrics-primary': column.index === 0 }"
              >
                {{ column.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-for="section in tableSections" :key="section.label">
              <tr class="team-metrics-group">
                <th :colspan="columns.length + 1" scope="colgroup">
                  {{ teamMetricGroupLabel(section.label) }}
                </th>
              </tr>
              <tr
                v-for="row in section.rows"
                :key="row.key"
                :class="{ 'team-metrics-key': keyMetrics.has(row.key) }"
              >
                <th scope="row">
                  <MetricHelp :label="row.label" :definition="row.definition" />
                </th>
                <td
                  v-for="column in columns"
                  :key="column.index"
                  :class="{
                    'team-metrics-primary': column.index === 0,
                    'ma-positive': row.cells[column.index].tone === 'positive',
                    'ma-negative': row.cells[column.index].tone === 'negative',
                    'team-metrics-missing': row.cells[column.index].value === '—'
                  }"
                >
                  {{ row.cells[column.index].value }}
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { computed, ref } from 'vue'
import { NSelect, NSwitch } from 'naive-ui'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import MetricHelp from './MetricHelp.vue'
import { teamMetricGroupLabel, teamMetricGroups, teamMetricRows } from './team-metrics'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { uiText } from './ui-text'
import { useStickyTableHeader } from './useStickyTableHeader'

const container = ref<HTMLElement | null>(null)
const { width } = useElementSize(container)
useStickyTableHeader(container)
const store = useMemberAnalysisStore()
const { games } = useMemberAnalysisData()
const group = ref('全部指标')
const sideBreakdown = ref(true)
const groupOptions = computed(() =>
  teamMetricGroups.map((value) => ({ label: teamMetricGroupLabel(value), value }))
)
const keyMetrics = new Set([
  'winRate',
  'gold15',
  'gold20',
  'killConversionRate',
  'highCostDeathRate',
  'objectiveFightWinRate',
  'crossMapTradeRate'
])
const rows = computed(() => teamMetricRows(games.value))
const sections = computed(() =>
  teamMetricGroups
    .slice(1)
    .filter((label) => group.value === '全部指标' || group.value === label)
    .map((label) => ({ label, rows: rows.value.filter((row) => row.group === label) }))
)
// Read down the left table, then the right; keep every metric exactly once.
const tables = computed(() => {
  if (width.value < 1360) return [sections.value]
  const visibleRows = sections.value.flatMap((section) => section.rows)
  if (visibleRows.length < 2) return [sections.value]
  const target = Math.ceil(visibleRows.length / 2)
  const boundaries = sections.value
    .slice(0, -1)
    .map((_, index) =>
      sections.value.slice(0, index + 1).reduce((count, section) => count + section.rows.length, 0)
    )
  const midpoint = boundaries.length
    ? boundaries.reduce((best, boundary) =>
        Math.abs(boundary - target) < Math.abs(best - target) ? boundary : best
      )
    : target
  return [visibleRows.slice(0, midpoint), visibleRows.slice(midpoint)].map((half) =>
    sections.value
      .map((section) => ({ ...section, rows: half.filter((row) => row.group === section.label) }))
      .filter((section) => section.rows.length)
  )
})
const columns = computed(() =>
  store.analysisSide === 'all' && sideBreakdown.value
    ? [
        { label: uiText('teamTableTotal'), index: 0 },
        { label: uiText('tableCompareBlueSide'), index: 1 },
        { label: uiText('tableCompareRedSide'), index: 2 }
      ]
    : [
        {
          label: uiText(
            store.analysisSide === 'all'
              ? 'teamTableTotal'
              : store.analysisSide === 'Blue'
                ? 'tableCompareBlueSide'
                : 'tableCompareRedSide'
          ),
          index: 0
        }
      ]
)
</script>
<style scoped>
.team-metrics-view {
  min-width: 0;
  font-size: 14px;
}
.team-metrics-toolbar {
  display: flex;
  gap: 16px;
  align-items: center;
  flex-wrap: wrap;
}
/* Only here: wide enough for the longest group in Chinese and English ("Overview and objectives"). */
.team-metrics-toolbar :deep(.n-select) {
  width: 210px;
  max-width: 100%;
}
.team-metrics-side {
  display: flex;
  gap: 8px;
  align-items: center;
}
/* Each table takes its content width; side by side they sit 48 apart, and the width they do not
   need stays on the right (design-spec §5 数据表). A box narrower than a table scrolls it. */
.team-metrics-tables {
  display: grid;
  grid-template-columns: repeat(v-bind('tables.length'), minmax(0, max-content));
  justify-content: start;
  gap: 16px var(--ma-table-pair-gap);
  align-items: start;
}
/* Tables sit directly on the page: no frame or fill (design decision 2026-12-17). */
.team-metrics-scroll {
  max-width: 100%;
  overflow-x: auto;
}
table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 4px 20px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: right;
  min-width: 144px;
  vertical-align: middle;
  box-sizing: border-box;
}
th:first-child {
  text-align: left;
  min-width: 220px;
  padding-left: 16px;
}
/* The header follows the page below the sticky tabs until its table ends (useStickyTableHeader). */
thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  height: 40px;
  background: var(--la-color-bg-primary);
  border-bottom-color: var(--ma-grid-strong);
  white-space: nowrap;
}
tbody tr:not(.team-metrics-group) {
  /* Data rows 48 (design-spec §3.4). */
  height: 48px;
}
tbody tr:last-child > * {
  border-bottom: 0;
}
.team-metrics-group th {
  text-align: left;
  height: 48px;
  padding: 16px 16px 8px;
  background: var(--la-card-surface-95);
  border-bottom-color: var(--ma-grid-strong);
  color: var(--la-color-text-primary);
  font-weight: 600;
}
.team-metrics-primary {
  background: color-mix(in srgb, var(--ma-grid) 45%, transparent);
}
/* The pinned header passes over rows: its tint sits on an opaque page fill. */
thead th.team-metrics-primary {
  background: linear-gradient(
      color-mix(in srgb, var(--ma-grid) 45%, transparent),
      color-mix(in srgb, var(--ma-grid) 45%, transparent)
    )
    var(--la-color-bg-primary);
}
.team-metrics-key > th,
.team-metrics-key > td {
  color: var(--la-color-text-primary);
}
td.team-metrics-missing {
  color: var(--ma-muted);
  font-weight: 400;
}
td.ma-positive {
  color: var(--ma-positive);
}
td.ma-negative {
  color: var(--ma-negative);
}
tbody tr:not(.team-metrics-group):hover {
  background: var(--ma-hover);
}
/* The 总计 column's tint gives way, so the hovered row reads as one strip. */
tbody tr:not(.team-metrics-group):hover > .team-metrics-primary {
  background: transparent;
}
.team-metrics-scroll:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
</style>
