<template>
  <div ref="root" class="ma-panel ma-workspace pair-view">
    <div class="pair-controls ma-view-toolbar">
      <MemberAnalysisSegments
        :model-value="pairType"
        :options="pairTypeOptions"
        :render-label="renderRolePairSegmentLabel"
        :slot-width="uiLocale().startsWith('zh') ? 90 : 144"
        :ariaLabel="uiText('combinationRoles')"
        @update:model-value="changePairType"
      />
      <MetricSelect
        class="pair-metric-select"
        v-model:value="metric"
        :metrics="rolePairMetricKeys"
        :aria-label="uiText('pairMetricSelect')"
      />
      <NSelect
        :value="sortValue"
        :options="sortOptions"
        :aria-label="uiText('combinationRoleSort')"
        @update:value="selectSort"
        class="pair-sort-select"
      />
      <details ref="sortMenu" class="pair-sort-menu" @keydown.esc.stop.prevent="closeSortMenu">
        <summary :aria-label="uiText('combinationRoleSort')">↕</summary>
        <div class="pair-sort-content">
          <NSelect
            :value="sortValue"
            :options="sortOptions"
            :aria-label="uiText('combinationRoleSort')"
            @update:value="selectSort"
          /><NButton size="small" quaternary @click="closeSortMenu">{{
            uiText('combinationCloseSort')
          }}</NButton>
        </div>
      </details>
      <div v-if="linkedMembers" class="pair-related-controls" role="status" tabindex="-1">
        <NSelect
          v-if="relatedOptions.length"
          :value="relatedValue"
          :options="relatedOptions"
          :render-label="renderRoleSelectLabel"
          :render-tag="renderRoleSelectTag"
          :aria-label="uiText('combinationRelatedRoles')"
          @update:value="selectRelated"
        />
        <span v-else>{{ uiText('combinationNoRelatedRoles') }}</span>
      </div>
      <span class="ma-view-meta">{{ uiText('pairGroupCount', { count: rows.length }) }}</span>
    </div>
    <MemberAnalysisEmpty
      v-if="!rows.length"
      :text="uiText('noData')"
      :action="uiText('resetFilterConditions')"
      @action="store.resetFilters()"
    />
    <template v-else>
      <div class="combination-comparison-grid">
        <div
          class="pair-table-wrap combination-comparison-list"
          tabindex="0"
          role="region"
          :aria-label="uiText('pairComparison')"
        >
          <table class="pair-table" data-pinned-header>
            <colgroup>
              <col class="pair-member-column" />
              <col class="pair-member-column" />
              <col class="pair-sample-column" />
              <col class="pair-rate-column" />
              <col class="pair-metric-column" />
            </colgroup>
            <thead>
              <tr>
                <th
                  v-for="column in sortColumns.filter(
                    (column) => !['wins', 'losses'].includes(column.key)
                  )"
                  :key="column.key"
                  :class="{
                    'pair-member-cell': column.key === 'memberA' || column.key === 'memberB'
                  }"
                  scope="col"
                  :aria-sort="currentSort?.key === column.key ? currentSort.direction : 'none'"
                >
                  <div
                    class="combination-column-heading"
                    :class="{
                      'combination-column-heading--single': !['winRate', metric].includes(
                        column.key
                      )
                    }"
                  >
                    <div class="combination-heading-primary">
                      <button
                        type="button"
                        class="ma-table-sort"
                        :aria-label="sortActionLabel(column.key, column.label)"
                        @click="toggleSort(column.key)"
                      >
                        {{ column.label }}
                        <span aria-hidden="true">{{
                          currentSort?.key === column.key
                            ? currentSort.direction === 'descending'
                              ? '↓'
                              : '↑'
                            : '↕'
                        }}</span>
                      </button>
                      <MetricHelp
                        v-if="column.key === metric"
                        :label="metricLabel ?? ''"
                        :definition="metricOption?.definition ?? ''"
                        icon-only
                      />
                      <MetricHelp
                        v-else-if="column.key === 'winRate'"
                        :label="column.label"
                        :definition="uiText('rateLegend')"
                        icon-only
                      />
                    </div>
                    <div
                      v-if="column.key === 'winRate'"
                      class="pair-rate-axis combination-heading-scale"
                      aria-hidden="true"
                    >
                      <span v-for="tick in [0, 25, 50, 75, 100]" :key="tick">{{ tick }}%</span>
                    </div>
                    <small
                      v-if="column.key === metric"
                      class="pair-scale combination-heading-scale"
                      >{{
                        metricSigned
                          ? `${formatPairMetric(-domain)} · 0 · ${formatPairMetric(domain)}`
                          : `0 · ${formatPairMetric(domain / 2)} · ${formatPairMetric(domain)}`
                      }}</small
                    >
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in rows"
                :key="row.pair"
                :class="{ selected: selected === row.pair }"
                @click="toggleRow(row.pair, $event)"
              >
                <th
                  v-for="(member, index) in [row.memberA, row.memberB]"
                  :key="index"
                  class="pair-member-cell"
                  scope="row"
                >
                  <button
                    type="button"
                    class="role-pair-select"
                    :title="member ?? uiText('combinationIdentityUnavailable')"
                    :aria-label="
                      uiText('pairMemberEvidence', {
                        member: member ?? uiText('combinationIdentityUnavailable'),
                        details: uiText('combinationRoleEvidence')
                      })
                    "
                    :aria-pressed="selected === row.pair"
                    :aria-expanded="selected === row.pair"
                    :aria-controls="detailId"
                    @click.stop="toggleDetail(row.pair, $event)"
                  >
                    <MemberTableIdentity v-if="member" :player="member" /><b v-else>—</b>
                  </button>
                </th>
                <td>
                  {{ uiText('synergyGames', { count: row.games })
                  }}<small>{{
                    uiText('synergyRecord', { wins: row.wins, losses: row.losses })
                  }}</small>
                </td>
                <td>
                  <div class="rate-cell">
                    <WinRateInterval
                      :wins="row.wins"
                      :games="row.games"
                      scale-grid
                      :low="row.games < minimum"
                    />
                    <strong :class="winRateClass(row.winRate)">{{
                      formatMetric(row.winRate, 'pct')
                    }}</strong>
                  </div>
                </td>
                <td>
                  <div class="pair-value">
                    <strong :class="metricClass(metricOption, row[metric])">{{
                      formatPairMetric(row[metric])
                    }}</strong
                    ><span
                      class="pair-track"
                      :class="{ unsigned: !metricSigned }"
                      aria-hidden="true"
                      ><i
                        v-if="finiteOrNull(row[metric]) !== null"
                        :class="metricOption?.tone ? toneClass(row[metric]) : ''"
                        :style="barStyle(row[metric])"
                    /></span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <aside
          v-if="selectedRow"
          :id="detailId"
          class="pair-detail combination-comparison-evidence"
          role="region"
          tabindex="-1"
          :aria-label="uiText('combinationRoleEvidence')"
          @keydown.esc.stop.prevent="closeDetail"
        >
          <header class="pair-detail-heading">
            <h3>{{ selectedIdentity }}</h3>
            <MemberAnalysisDetailClose @click="closeDetail" />
          </header>
          <p class="ma-chart-note pair-detail-record">
            <span class="pair-detail-roles">
              <PositionIcon
                v-for="role in pairRoles[selectedRow.pairType]"
                :key="role"
                :position="role"
                class="pair-detail-role-icon"
                aria-hidden="true"
              />{{ pairName(selectedRow.pairType) }}
            </span>
            <span
              >·
              {{
                uiText('synergyRecord', { wins: selectedRow.wins, losses: selectedRow.losses })
              }}</span
            >
          </p>
          <div class="pair-link-action">
            <NButton
              size="small"
              secondary
              :disabled="!evidence"
              @click="openSynergy(selectedRow)"
              >{{ uiText('combinationOpenMembers') }}</NButton
            ><span v-if="!evidence">{{ uiText('combinationIdentityUnavailable') }}</span>
          </div>
          <dl class="pair-detail-summary">
            <div>
              <dt>{{ uiText('synergyJointRate') }}</dt>
              <dd :class="winRateClass(selectedRow.winRate)">
                {{ formatMetric(selectedRow.winRate, 'pct') }}
              </dd>
            </div>
            <div>
              <dt>{{ uiText('synergyInterval') }}</dt>
              <dd>
                {{
                  interval
                    ? formatMetric(interval.low, 'pct') + '–' + formatMetric(interval.high, 'pct')
                    : '—'
                }}
              </dd>
            </div>
          </dl>
          <section
            v-for="group in detailGroups"
            :key="group.key"
            class="pair-detail-group"
            :aria-label="group.label"
          >
            <h4>{{ group.label }}</h4>
            <dl>
              <div v-for="option in group.options" :key="option.value">
                <dt>
                  <MetricHelp :label="option.label" :definition="option.definition" />
                </dt>
                <dd :class="option.winRate ? winRateClass(selectedRow[option.value]) : undefined">
                  {{ formatRolePairMetric(selectedRow[option.value], option) }}
                </dd>
              </div>
            </dl>
          </section>
          <div class="pair-side-results">
            <span
              v-for="side in sideRows(selectedRow)"
              :key="side.sideLabel"
              :class="side.sideLabel === '蓝方' ? 'ma-blue' : 'ma-red'"
              >{{
                uiText('pairSideResult', {
                  side: uiText(side.sideLabel === '蓝方' ? 'evidenceBlueSide' : 'evidenceRedSide'),
                  sample: uiText('synergyGames', { count: side.games }),
                  rate: formatMetric(side.winRate, 'pct')
                })
              }}</span
            >
          </div>
          <p class="pair-reference">
            <MetricHelp
              :label="uiText('pairOpggReference')"
              :definition="uiText('pairOpggReferenceHelp')"
            /><span>{{
              uiText('pairOpggReferenceValue', {
                value:
                  selectedRow.counterMean === null
                    ? uiText('pairNoOpggReference')
                    : formatSigned(selectedRow.counterMean * 100, 1)
              })
            }}</span>
          </p>
        </aside>
        <aside
          v-else
          class="combination-comparison-evidence combination-comparison-placeholder"
          :aria-label="uiText('combinationEvidencePlaceholder')"
        >
          <h3>{{ uiText('combinationEvidencePlaceholder') }}</h3>
        </aside>
      </div>
      <SynergyHeroStats
        v-if="heroStats"
        :key="JSON.stringify([pairType, selected])"
        :stats="heroStats"
        :minimum="minimum"
        scope="role-pair"
      />
    </template>
  </div>
</template>
<script setup lang="ts">
import { NButton, NSelect } from 'naive-ui'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import MetricSelect from './components/MetricSelect.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MemberAnalysisDetailClose from './components/MemberAnalysisDetailClose.vue'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import {
  renderRolePairSegmentLabel,
  renderRoleSelectLabel,
  renderRoleSelectTag
} from './role-select-label'
import { formatMetric } from './metric-defs'
import MetricHelp from './MetricHelp.vue'
import MemberTableIdentity from './MemberTableIdentity.vue'
import { finiteOrNull, formatSigned, winRateClass } from './visualization'
import WinRateInterval from './WinRateInterval.vue'
import SynergyHeroStats from './SynergyHeroStats.vue'
import { sharedHeroStats } from './synergy-analysis'
import { wilsonInterval } from './visualization'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import './combination-comparison.css'
import { uiLocale, uiText } from './ui-text'
import { metricGroupName } from './metrics'
import {
  type RolePairMetricOption,
  aggregateRolePairMetrics,
  formatRolePairMetric,
  rolePairMetricGroups,
  rolePairMetricKeys,
  rolePairMetricOptions
} from './role-pair-metrics'
import { nextRoleTableSort, sortAnalysisTableRows, type RoleTableSort } from './role-table-sort'
import {
  relatedRolePairs,
  rolePairMembers,
  rolePairEvidence,
  type CombinationMembers,
  type RolePairLink
} from './combination-navigation'
import { useStickyTableHeader } from './useStickyTableHeader'
const props = defineProps<{ linkedContext?: CombinationMembers | null }>()
const emit = defineEmits<{ 'open-synergy': [link: RolePairLink] }>()
const root = ref<HTMLElement | null>(null)
useStickyTableHeader(root)
const { pairs, games } = useMemberAnalysisData()
const linkedMembers = computed(() => props.linkedContext ?? null)
const pairNameKeys = {
  upper_pair: 'combinationUpperPair',
  mid_jg_pair: 'combinationMidPair',
  bot_pair: 'combinationBotPair'
} as const
const pairName = (value: keyof typeof pairNameKeys) => uiText(pairNameKeys[value])
const pairRoles = {
  upper_pair: ['TOP', 'JUNGLE'],
  mid_jg_pair: ['MIDDLE', 'JUNGLE'],
  bot_pair: ['BOTTOM', 'UTILITY']
} as const
const pairType = ref<keyof typeof pairNameKeys>('upper_pair')
const pairTypeOptions = computed(() =>
  (Object.keys(pairNameKeys) as (keyof typeof pairNameKeys)[]).map((value) => ({
    value,
    label: pairName(value)
  }))
)
function changePairType(value: string | number) {
  if (value === 'upper_pair' || value === 'mid_jg_pair' || value === 'bot_pair')
    pairType.value = value
}
const metricOptions = computed(rolePairMetricOptions)
const detailGroups = computed(() =>
  rolePairMetricGroups.map((group) => ({
    key: group,
    label: metricGroupName(group),
    options: metricOptions.value.filter((option) => option.group === group)
  }))
)
const metric = ref('upperGold15')
const metricOption = computed(() =>
  metricOptions.value.find((option) => option.value === metric.value)
)
const detailId = useId()
const metricLabel = computed(() => metricOption.value?.label)
const metricSigned = computed(() => metricOption.value?.signed ?? true)
// Values and scale ends use the metric's one format (signs, digit grouping, %).
const formatPairMetric = (value: unknown) => formatRolePairMetric(value, metricOption.value)
const eligiblePairs = computed(() =>
  pairs.value.filter((row) => row.games >= (store.sampleSize === 1 ? 1 : minimum.value))
)
const defaultRows = computed(() =>
  eligiblePairs.value
    .filter((row) => row.pairType === pairType.value && row.sideLabel === '总计')
    .sort((a, b) => b.games - a.games)
    .map((row) => {
      const members = rolePairMembers(games.value, row)
      const metrics = aggregateRolePairMetrics(
        row,
        rolePairEvidence(games.value, row)?.gamesList ?? []
      )
      return {
        ...row,
        ...metrics.values,
        losses: row.games - row.wins,
        memberA: members?.[0] ?? null,
        memberB: members?.[1] ?? null
      }
    })
)
const pairSorts = ref<Partial<Record<keyof typeof pairNameKeys, RoleTableSort>>>({})
const currentSort = computed(() => pairSorts.value[pairType.value] ?? null)
const sortColumns = computed(() => [
  { key: 'memberA', label: uiText('synergyMemberA') },
  { key: 'memberB', label: uiText('synergyMemberB') },
  { key: 'games', label: uiText('synergyJointGames') },
  { key: 'winRate', label: uiText('tierWinRate') },
  { key: 'wins', label: uiText('pairMetricWins') },
  { key: 'losses', label: uiText('pairMetricLosses') },
  { key: metric.value, label: metricLabel.value ?? '' }
])
const rows = computed(() =>
  sortAnalysisTableRows(defaultRows.value, currentSort.value, ['memberA', 'memberB'])
)
const identities = computed(
  () => new Map(rows.value.map((row) => [row.pair, rolePairMembers(games.value, row)]))
)
const related = computed(() =>
  linkedMembers.value ? relatedRolePairs(eligiblePairs.value, games.value, linkedMembers.value) : []
)
const relatedOptions = computed(() =>
  related.value.map((row) => ({
    value: JSON.stringify([row.pairType, row.pair]),
    roles: pairRoles[row.pairType],
    memberLabel: cleanPair(row.pair),
    label: `${pairName(row.pairType)} · ${cleanPair(row.pair)}`
  }))
)
const relatedValue = computed(() =>
  selected.value ? JSON.stringify([pairType.value, selected.value]) : null
)
let detailTrigger: HTMLElement | null = null
function openSynergy(row: (typeof pairs.value)[number]) {
  const members = identities.value.get(row.pair)
  if (members) emit('open-synergy', { pairType: row.pairType, pair: row.pair, members })
}
async function selectRelated(value: string) {
  const match = related.value.find((row) => JSON.stringify([row.pairType, row.pair]) === value)
  if (!match) return
  pairType.value = match.pairType
  selected.value = match.pair
  await nextTick()
  detailTrigger = root.value?.querySelector<HTMLElement>('button[aria-pressed="true"]') ?? null
  root.value?.querySelector<HTMLElement>('.pair-detail')?.focus({ preventScroll: true })
}
async function selectMembers(members: CombinationMembers) {
  const candidates = relatedRolePairs(eligiblePairs.value, games.value, members)
  const match =
    candidates.find((row) => row.pairType === pairType.value && row.pair === selected.value) ??
    candidates.find((row) => row.pairType === pairType.value) ??
    candidates[0]
  if (!match) {
    selected.value = ''
    await nextTick()
    root.value
      ?.querySelector<HTMLElement>('.pair-related-controls')
      ?.scrollIntoView({ block: 'center' })
    root.value?.querySelector<HTMLElement>('.pair-related-controls')?.focus({ preventScroll: true })
    return
  }
  await selectRelated(JSON.stringify([match.pairType, match.pair]))
  root.value?.querySelector<HTMLElement>('.pair-detail')?.scrollIntoView({ block: 'center' })
}
defineExpose({ selectMembers })
function toggleSort(key: string) {
  pairSorts.value[pairType.value] = nextRoleTableSort(currentSort.value, key)
}
function sortActionLabel(key: string, label: string) {
  const next = nextRoleTableSort(currentSort.value, key)
  return uiText(
    next ? (next.direction === 'descending' ? 'sortDescending' : 'sortAscending') : 'sortDefault',
    { label }
  )
}
watch(metric, (next, previous) => {
  for (const type of Object.keys(pairNameKeys) as (keyof typeof pairNameKeys)[]) {
    const sort = pairSorts.value[type]
    if (sort?.key === previous) pairSorts.value[type] = { ...sort, key: next }
  }
})
// Rates fill the bar at 100%; other values scale to the largest one shown.
const domain = computed(() => {
  const format = metricOption.value?.format
  if (format === 'pct') return 1
  const largest = Math.max(
    0,
    ...rows.value.map((row) => Math.abs(finiteOrNull(row[metric.value]) ?? 0))
  )
  return Math.max(format === 'pp' ? 0.01 : 1, largest)
})
const barStyle = (value: unknown) => {
  const n = finiteOrNull(value) ?? 0
  return {
    width: `${(Math.abs(n) / domain.value) * (metricSigned.value ? 50 : 100)}%`,
    left: metricSigned.value ? `${n < 0 ? 50 - (Math.abs(n) / domain.value) * 50 : 50}%` : '0%'
  }
}
const selected = ref('')
const sortMenu = ref<HTMLDetailsElement | null>(null)
function closeSortMenu() {
  if (sortMenu.value) {
    sortMenu.value.open = false
    sortMenu.value.querySelector('summary')?.focus()
  }
}
const store = useMemberAnalysisStore()
const minimum = computed(() => {
  const size = store.sampleSize
  return size === 'all' || size > 50 ? 5 : size > 20 ? 3 : 2
})
const selectedRow = computed(() => rows.value.find((row) => row.pair === selected.value))
const selectedIdentity = computed(() => {
  const row = selectedRow.value
  return row?.memberA && row.memberB ? `${row.memberA} × ${row.memberB}` : (row?.pair ?? '')
})
const evidence = computed(() =>
  selectedRow.value ? rolePairEvidence(games.value, selectedRow.value) : null
)
const heroStats = computed(() =>
  evidence.value && selectedRow.value
    ? sharedHeroStats({
        playerA: evidence.value.members[0],
        playerB: evidence.value.members[1],
        games: selectedRow.value.games,
        gamesList: evidence.value.gamesList
      })
    : null
)
const interval = computed(() =>
  selectedRow.value ? wilsonInterval(selectedRow.value.wins, selectedRow.value.games) : null
)
const sortValue = computed(() =>
  currentSort.value ? JSON.stringify(currentSort.value) : 'default'
)
const sortOptions = computed(() => [
  { value: 'default', label: uiText('combinationDefaultSort') },
  ...sortColumns.value.flatMap((column) =>
    ['descending', 'ascending'].map((direction) => ({
      value: JSON.stringify({ key: column.key, direction }),
      label: uiText(direction === 'descending' ? 'sortDescending' : 'sortAscending', {
        label: column.label
      })
    }))
  )
])
function selectSort(value: string) {
  pairSorts.value[pairType.value] = value === 'default' ? null : JSON.parse(value)
}

function toggleRow(pair: string, event: MouseEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, input, select, textarea, [role="button"]')) return
  return toggleDetail(pair, event)
}
async function toggleDetail(pair: string, event?: Event) {
  const closing = selected.value === pair
  const source = (event?.currentTarget ?? document.activeElement) as HTMLElement | null
  const trigger = source?.matches?.('tr')
    ? source.querySelector<HTMLElement>('.role-pair-select')
    : source
  const scrolls = closing
    ? [source?.closest('.combination-comparison-list'), source?.closest('.member-analysis-scroll')]
        .filter((element): element is HTMLElement => !!element)
        .map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft }))
    : []
  detailTrigger = trigger
  selected.value = closing ? '' : pair
  if (!closing) {
    await nextTick()
    const detail = root.value?.querySelector<HTMLElement>('.pair-detail')
    const list = root.value?.querySelector<HTMLElement>('.pair-table-wrap')
    if (detail && list && detail.getBoundingClientRect().left <= list.getBoundingClientRect().left)
      detail.scrollIntoView({ block: 'start' })
    detail?.focus({ preventScroll: true })
  }
  if (closing) {
    await nextTick()
    root.value?.getBoundingClientRect()
    for (const { element, top, left } of scrolls) {
      element.scrollTop = top
      element.scrollLeft = left
    }
    trigger?.focus({ preventScroll: true })
  }
}
async function closeDetail() {
  selected.value = ''
  await nextTick()
  if (detailTrigger?.isConnected) {
    detailTrigger.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    detailTrigger.focus({ preventScroll: true })
  }
}
watch(rows, (value) => {
  if (selected.value && !value.some((row) => row.pair === selected.value)) {
    selected.value = ''
  }
})
const cleanPair = (value: string) =>
  value
    .split(' + ')
    .map((name) => name.split('#')[0])
    .join(' × ')
const sideRows = (row: (typeof pairs.value)[number]) =>
  pairs.value.filter(
    (candidate) =>
      candidate.pair === row.pair &&
      candidate.pairType === row.pairType &&
      candidate.sideLabel !== '总计'
  )
const toneClass = (value: unknown) => {
  const n = finiteOrNull(value)
  return n === null || n === 0 ? '' : n > 0 ? 'ma-positive' : 'ma-negative'
}
// 资源团胜率 takes the win-rate band on its number only; its bar stays uncoloured.
const metricClass = (option: RolePairMetricOption | undefined, value: unknown) =>
  option?.winRate ? winRateClass(value) : option?.tone ? toneClass(value) : ''
</script>
<style scoped>
.pair-view.ma-workspace {
  container-type: inline-size;
  font-size: 14px;
  line-height: 1.5;
}
.pair-view > .ma-chart-note {
  margin: 0;
}
.pair-controls,
.pair-related-controls,
.pair-link-action,
.pair-detail-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.pair-controls :deep(.n-select) {
  width: var(--ma-select-metric);
}
.pair-controls :deep(.pair-sort-select) {
  width: var(--ma-select-sort);
}
.pair-sort-menu {
  display: none;
  position: relative;
}
.pair-sort-menu > summary {
  display: flex;
  align-items: center;
  justify-content: center;
  list-style: none;
  width: 32px;
  min-height: 32px;
  box-sizing: border-box;
  padding: 0;
  border: 1px solid var(--ma-grid-strong);
  border-radius: var(--ma-radius-control);
  background: var(--la-color-bg-primary);
  cursor: pointer;
  font: inherit;
}
.pair-sort-content {
  position: absolute;
  top: 36px;
  right: 0;
  z-index: 10;
  width: 230px;
  padding: 12px;
  background: var(--la-color-bg-primary);
  border: 1px solid var(--ma-grid-strong);
  border-radius: var(--ma-radius-control);
}
.pair-sort-content :deep(.n-select) {
  width: var(--ma-select-sort);
  max-width: 100%;
}
.pair-related-controls :deep(.n-select) {
  width: var(--ma-select-role-pair);
  max-width: 100%;
}
.pair-related-controls {
  min-width: 0;
  max-width: 100%;
}
.pair-related-controls > span {
  overflow-wrap: anywhere;
}
.pair-table {
  border-collapse: collapse;
  width: 100%;
  min-width: 1016px;
  table-layout: fixed;
  font-variant-numeric: tabular-nums;
}
.pair-table th,
.pair-table td {
  padding: 8px 12px;
  text-align: right;
  border-bottom: 1px solid var(--ma-grid);
}
.pair-member-column {
  width: 168px;
}
.pair-sample-column {
  width: 130px;
}
.pair-rate-column {
  width: calc(100% - 706px);
}
.pair-metric-column {
  width: 240px;
}
.pair-table .pair-member-cell {
  text-align: left;
}
.pair-table thead th {
  height: 72px;
  box-sizing: border-box;
}
.role-pair-select {
  display: block;
  width: 100%;
  border: 0;
  border-radius: var(--ma-radius-control);
  padding: 2px 0;
  min-height: 32px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}
.role-pair-select b {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-weight: 500;
}
.pair-table small {
  display: block;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
}
.pair-table tbody th,
.pair-table tbody td {
  /* Rows 48 (design-spec §3.4). */
  height: 48px;
  box-sizing: border-box;
  vertical-align: middle;
}
.pair-table tbody tr:hover {
  background: var(--ma-hover);
}
.pair-table tbody tr.selected {
  background: var(--ma-selected);
}
.pair-table td:nth-child(4) strong {
  font-weight: 500;
}
.rate-cell {
  display: flex;
  align-items: center;
  gap: 12px;
}
.rate-cell > strong {
  min-width: 52px;
  font-weight: 500;
}
.rate-cell :deep(.win-rate-interval) {
  flex: 1;
}
.pair-rate-axis {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}
.pair-scale {
  margin-top: 4px;
}
.pair-value {
  display: grid;
  gap: 4px;
}
.pair-value strong {
  font-size: 14px;
  font-weight: 500;
}
.pair-track {
  position: relative;
  display: block;
  height: 10px;
  background: linear-gradient(var(--ma-grid), var(--ma-grid)) center/100% 1px no-repeat;
}
/* Zero line 1px dashed (design-spec §6). */
.pair-track::after {
  content: '';
  position: absolute;
  left: 50%;
  top: -3px;
  bottom: -3px;
  width: 0;
  border-left: 1px dashed var(--ma-muted);
}
.pair-track.unsigned::after {
  left: 0;
}
.pair-track i {
  position: absolute;
  height: 100%;
  background: currentColor;
  border-radius: 2px;
}
.pair-detail {
  padding-top: 12px;
  border-top: 1px solid var(--ma-grid-strong);
  font-size: 14px;
}
.pair-detail-heading {
  justify-content: space-between;
}
.pair-detail-heading h3 {
  margin: 0;
  overflow-wrap: anywhere;
}
.pair-detail > .ma-chart-note {
  margin: 8px 0;
}
.pair-detail-record {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}
.pair-detail-roles {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.pair-detail-role-icon {
  flex: none;
  font-size: var(--ma-lane-icon-size);
}
.pair-detail dl {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 24px;
  margin: 12px 0;
}
.pair-detail dl > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid var(--ma-grid);
}
.pair-detail dt {
  color: var(--ma-muted);
}
.pair-detail dd {
  margin: 0;
  text-align: right;
  white-space: nowrap;
}
.pair-detail-group {
  margin-top: 12px;
}
.pair-detail-group:last-of-type {
  margin-bottom: 16px;
}
.pair-detail-group h4 {
  margin: 0;
  padding-bottom: 4px;
  border-bottom: 1px solid var(--ma-grid);
  line-height: 1.5;
}
.pair-side-results {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.pair-reference {
  font-size: 14px;
  margin: 12px 0;
}
@container (min-width:1560px) {
  .pair-detail {
    border-top: 0;
    border-left: 1px solid var(--ma-grid-strong);
    padding: 0 0 0 24px;
  }
  .pair-detail dl {
    grid-template-columns: minmax(0, 1fr);
  }
}
@container (max-width:680px) {
  .pair-detail dl {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-height: 600px) {
  .pair-controls {
    gap: 8px;
  }
  .pair-controls :deep(.pair-sort-select) {
    display: none;
  }
  .pair-sort-menu {
    display: block;
  }
  .pair-controls > .ma-view-meta {
    flex-basis: auto;
    margin-left: auto;
  }
  .pair-table thead th {
    height: 72px;
    box-sizing: border-box;
    padding-top: 6px;
    padding-bottom: 6px;
  }
}
</style>
