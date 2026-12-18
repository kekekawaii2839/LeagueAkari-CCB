<template>
  <div class="ma-evidence">
    <NDataTable
      :flex-height="bounded"
      :style="bounded ? { height: `${viewportHeight}px` } : undefined"
      :columns="tableColumns"
      :data="games"
      :row-key="(game: MemberAnalysisGame) => game.gameId"
      :pagination="games.length > 10 ? { page, pageSize: 10 } : false"
      :scroll-x="scrollX"
      :bordered="false"
      size="small"
      class="member-analysis-metric-table"
      :data-pinned-header="bounded ? undefined : ''"
      @update:page="changePage"
    />
  </div>
</template>
<script setup lang="ts">
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { NButton, NDataTable, type DataTableColumns, type DataTableSortOrder } from 'naive-ui'
import { computed, h, ref, watch } from 'vue'

import { uiText } from './ui-text'

const props = withDefaults(
  defineProps<{
    games: MemberAnalysisGame[]
    columns: DataTableColumns<MemberAnalysisGame>
    contextKey: string
    scrollX?: number
    viewportHeight?: number
    navigateToMatch: (game: MemberAnalysisGame) => void
  }>(),
  { scrollX: 720 }
)
const bounded = computed(
  () =>
    typeof props.viewportHeight === 'number' &&
    Number.isFinite(props.viewportHeight) &&
    props.viewportHeight > 0
)
const page = ref(1)
function changePage(value: number) {
  page.value = value
}
watch(
  () => props.contextKey,
  () => {
    page.value = 1
  }
)
watch(
  () => props.games.length,
  (count) => {
    page.value = Math.min(page.value, Math.max(1, Math.ceil(count / 10)))
  }
)
const renderNavigationButton = (game: MemberAnalysisGame) =>
  h(
    NButton,
    {
      size: 'small',
      quaternary: true,
      'aria-label': uiText('evidenceOpenMatchNamed', { match: game.date }),
      onClick: (event: MouseEvent) => {
        if (bounded.value) event.stopPropagation()
        return props.navigateToMatch(game)
      }
    },
    { default: () => uiText('evidenceOpenMatch') }
  )
const tableColumns = computed<DataTableColumns<MemberAnalysisGame>>(() => [
  { title: uiText('evidenceDate'), key: 'date', width: 125, className: 'ma-row-name' },
  {
    title: uiText('evidenceOutcomeSide'),
    key: 'result',
    width: 130,
    render: (game) =>
      uiText('evidenceResultLine', {
        outcome: uiText(game.win ? 'versionTrendWin' : 'versionTrendLoss'),
        side: uiText(game.side === 'Blue' ? 'evidenceBlue' : 'evidenceRed')
      })
  },
  ...props.columns.map((column) => {
    if (!('sorter' in column) || !column.sorter || column.renderSorter) return column
    const label = typeof column.title === 'string' ? column.title : uiText('versionTrendMetric')
    return {
      ...column,
      // Keep Naive's comparator, order cycle and header click handling. A native
      // button adds the same keyboard entry as role-table headings; its click
      // bubbles to that existing handler exactly once.
      renderSorter: ({ order }: { order: DataTableSortOrder }) =>
        h(
          'button',
          {
            type: 'button',
            class: ['evidence-sort-button', { 'is-sorted': !!order }],
            'aria-label': uiText(
              order === 'ascend'
                ? 'evidenceSortAscending'
                : order === 'descend'
                  ? 'evidenceSortDescending'
                  : 'evidenceUnsorted',
              { label }
            )
          },
          h(
            'span',
            { class: 'evidence-sort-direction', 'aria-hidden': 'true' },
            order === 'ascend' ? '↑' : order === 'descend' ? '↓' : '↕'
          )
        )
    }
  }),
  {
    title: '',
    key: 'detail',
    width: 115,
    render: renderNavigationButton
  }
])
</script>
<style scoped>
.ma-evidence {
  min-width: 0;
}
.member-analysis-metric-table {
  border-top: 1px solid var(--ma-grid-strong);
  --n-td-color: transparent !important;
  --n-th-color: transparent !important;
  --n-td-color-hover: var(--ma-hover-solid) !important;
}
.member-analysis-metric-table :deep(.n-data-table-th),
.member-analysis-metric-table :deep(.n-data-table-td) {
  box-sizing: border-box;
  padding-block: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
/* Header 40, rows 48 (design-spec §3.4). */
.member-analysis-metric-table :deep(.n-data-table-th) {
  height: 40px;
}
.member-analysis-metric-table :deep(.n-data-table-td) {
  height: 48px;
}
/* Without its own height the list scrolls with the page: the header stays below the sticky
   tabs until the list ends (the owning view's useStickyTableHeader), on the page colour. */
.member-analysis-metric-table[data-pinned-header] :deep(.n-data-table-thead .n-data-table-th) {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background: var(--la-color-bg-primary);
}
.member-analysis-metric-table :deep(.evidence-sort-button) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 24px;
  width: 24px;
  min-height: 32px;
  margin-left: 4px;
  padding: 0 4px;
  box-sizing: border-box;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.member-analysis-metric-table :deep(.evidence-sort-direction) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 21px;
  line-height: 21px;
  text-align: center;
  white-space: nowrap;
  /* One sort-mark style in every table. */
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
.member-analysis-metric-table :deep(.evidence-sort-button:hover),
.member-analysis-metric-table :deep(.evidence-sort-button.is-sorted) {
  color: var(--la-color-link);
}
.member-analysis-metric-table :deep(.evidence-sort-button.is-sorted) {
  font-weight: 600;
}
.member-analysis-metric-table :deep(.evidence-sort-button:focus-visible) {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
</style>
