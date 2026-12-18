<template>
  <div ref="roleRoot" class="ma-panel ma-page-wide role-view">
    <!-- When the filters leave no match, one empty state replaces chart and table (design-spec §4.6). -->
    <MemberAnalysisEmpty
      v-if="!games.length"
      :text="uiText('roleCompareEmpty')"
      :action="uiText('roleCompareClear')"
      @action="store.resetFilters()"
    />
    <MemberRoleComparison v-if="games.length" />
    <section v-if="games.length" class="role-full-metrics" :aria-label="uiText('roleFullMetrics')">
      <div class="role-comparison">
        <div ref="groupToolbar" class="toolbar">
          <MemberAnalysisSegments
            class="role-group-tabs"
            :model-value="group"
            :options="groupOptions"
            :ariaLabel="uiText('roleFullMetrics')"
            ariaControls="role-group-panel"
            @update:model-value="selectGroup"
          />
          <label v-if="store.analysisSide === 'all'" class="side-toggle">
            <span>{{ uiText('roleTableSplitSides') }}</span>
            <NSwitch
              v-model:value="store.sideBreakdown"
              size="small"
              :aria-label="uiText('roleTableSplitSides')"
            />
          </label>
        </div>

        <div
          class="role-sections"
          id="role-group-panel"
          role="tabpanel"
          :aria-label="roleGroupLabel(group)"
        >
          <section v-if="!visibleRoleSections.length" class="role-section">
            <header class="role-heading">
              <MemberAnalysisSegments
                :model-value="selectedTableRole"
                :options="tableRoleOptions"
                :render-label="renderRoleSegmentLabel"
                :slot-width="96"
                :ariaLabel="uiText('roleTableSelectRole')"
                @update:model-value="selectTableRole"
              />
            </header>
            <MemberAnalysisEmpty
              :text="uiText('roleTableNoRoleData')"
              :action="uiText('resetFilterConditions')"
              @action="store.resetFilters()"
            />
          </section>
          <section v-for="section in visibleRoleSections" :key="section.role" class="role-section">
            <header class="role-heading">
              <MemberAnalysisSegments
                :model-value="selectedTableRole"
                :options="tableRoleOptions"
                :render-label="renderRoleSegmentLabel"
                :slot-width="96"
                :ariaLabel="uiText('roleTableSelectRole')"
                @update:model-value="selectTableRole"
              />
              <p class="role-member-count">
                {{ uiText('roleTableMembers', { count: section.members }) }}
              </p>
            </header>

            <div class="role-table-wrap">
              <table
                class="role-table"
                data-pinned-header
                :class="{ 'has-side-breakdown': showSideBreakdown }"
                :style="{ minWidth: `${tableMinWidth}px`, width: `${tableWidth}px` }"
              >
                <colgroup>
                  <col class="member-col" />
                  <col class="sample-col" />
                  <col
                    v-for="column in visualColumns"
                    :key="column.key"
                    :style="{
                      width: `${responsiveTableColumnWidth(column)}px`
                    }"
                  />
                </colgroup>
                <thead>
                  <tr>
                    <th
                      v-for="column in tableColumns"
                      :key="column.key"
                      scope="col"
                      :class="{
                        'member-column': column.key === 'player',
                        'sample-column': column.key === 'games',
                        'gank-window-column': column.key === 'gankWindows'
                      }"
                      :aria-sort="
                        currentSort?.key === columnSortKey(column.key)
                          ? currentSort.direction
                          : 'none'
                      "
                    >
                      <div
                        class="sortable-heading"
                        :class="{ 'gank-window-heading': column.key === 'gankWindows' }"
                      >
                        <button
                          v-if="column.key !== 'gankWindows'"
                          type="button"
                          class="sort-button"
                          :aria-label="
                            sortActionLabel(
                              column.key === 'gankWindows' ? gankWindowSort : column.key,
                              column.key === 'gankWindows'
                                ? metricName(gankWindowSort)
                                : column.label
                            )
                          "
                          @click="
                            toggleSort(column.key === 'gankWindows' ? gankWindowSort : column.key)
                          "
                        >
                          <span class="metric-heading-text">
                            <span class="metric-heading-name">{{ column.displayName }}</span>
                          </span>
                          <span class="sort-direction" aria-hidden="true">{{
                            currentSort?.key === columnSortKey(column.key)
                              ? currentSort.direction === 'descending'
                                ? '↓'
                                : '↑'
                              : '↕'
                          }}</span>
                        </button>
                        <span v-else class="metric-heading-name">
                          {{ column.displayName }}
                        </span>
                        <MetricHelp
                          v-if="column.description && column.key !== 'gankWindows'"
                          :label="column.label"
                          :definition="column.description"
                          icon-only
                        />
                      </div>
                      <div v-if="column.key === 'gankWindows'" class="gank-window-help">
                        <span class="sort-direction" aria-hidden="true">{{
                          currentSort?.key === columnSortKey(column.key)
                            ? currentSort.direction === 'descending'
                              ? '↓'
                              : '↑'
                            : '↕'
                        }}</span>
                        <MetricHelp
                          :label="column.label"
                          :definition="column.description"
                          icon-only
                        />
                      </div>
                      <div
                        v-if="column.key === 'gankWindows'"
                        class="gank-window-axis"
                        role="group"
                        :aria-label="uiText('roleGankWindowSort')"
                      >
                        <button
                          v-for="(key, index) in gankWindowKeys"
                          :key="key"
                          type="button"
                          :aria-label="sortActionLabel(key, metricName(key))"
                          :aria-pressed="currentSort?.key === key"
                          @click="chooseGankWindowSort(key)"
                        >
                          <span>{{ gankWindowLabels[index] }}</span>
                        </button>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, rowIndex) in section.rows" :key="rowKey(row)">
                    <th class="member-cell" scope="row">
                      <span class="member-line">
                        <MemberProfileAvatar
                          :icon-id="store.memberProfileIcons[row.player] ?? null"
                          :size="28"
                        />
                        <NTooltip
                          trigger="manual"
                          :placement="accountsForRow(row).length ? 'right-start' : 'top'"
                          :theme-overrides="
                            accountsForRow(row).length ? accountTooltipTheme : undefined
                          "
                          :show="(hoveredMemberName ?? focusedMemberName) === rowKey(row)"
                          :style="{
                            maxWidth: 'min(360px, calc(100vw - 32px))',
                            overflowWrap: 'anywhere'
                          }"
                        >
                          <template #trigger>
                            <span
                              class="member-name"
                              tabindex="0"
                              :aria-label="masked(row.player)"
                              :aria-describedby="`${memberTooltipId}-${section.role}-${rowIndex}`"
                              @focus="focusedMemberName = rowKey(row)"
                              @blur="focusedMemberName = null"
                              @mouseenter="showHoveredMember(rowKey(row))"
                              @mouseleave="scheduleMemberHoverClose(rowKey(row))"
                              @keydown.esc.prevent.stop="closeMemberName"
                              >{{ short(row.player) }}</span
                            >
                          </template>
                          <div
                            :id="`${memberTooltipId}-${section.role}-${rowIndex}`"
                            role="tooltip"
                            @mouseenter="showHoveredMember(rowKey(row))"
                            @mouseleave="scheduleMemberHoverClose(rowKey(row))"
                          >
                            <ul
                              v-if="accountsForRow(row).length"
                              class="member-account-tooltip"
                              role="list"
                            >
                              <li v-for="account in accountsForRow(row)" :key="account.riotId">
                                <span>{{ masked(account.riotId) }}</span>
                                <span class="member-account-tooltip__count">{{
                                  uiText('analysisDisplayGames', { count: account.games })
                                }}</span>
                              </li>
                            </ul>
                            <template v-else>{{ masked(row.player) }}</template>
                          </div>
                        </NTooltip>
                      </span>
                    </th>
                    <td class="sample-cell">
                      <div class="sample-main">
                        <strong>{{ uiText('analysisDisplayGames', { count: row.games }) }}</strong>
                      </div>
                      <span v-if="showSideBreakdown" class="side-samples">
                        <b class="blue">{{
                          sideValue(
                            '蓝方',
                            uiText('analysisDisplayGames', { count: sideGames(row, '蓝方') }),
                            true
                          )
                        }}</b>
                        <b class="red">{{
                          sideValue(
                            '红方',
                            uiText('analysisDisplayGames', { count: sideGames(row, '红方') }),
                            true
                          )
                        }}</b>
                      </span>
                    </td>
                    <td
                      v-for="column in visualColumns"
                      :key="column.key"
                      class="metric-cell"
                      :class="{
                        'win-rate-cell': column.key === 'winRate',
                        'gank-window-cell': column.key === 'gankWindows'
                      }"
                    >
                      <template v-if="column.key === 'gankWindows'">
                        <LaneGankWindowBars
                          :values="gankWindowKeys.map((key) => row[key])"
                          :breakdown="
                            showSideBreakdown
                              ? [
                                  {
                                    label: uiText('tableCompareBlueSide'),
                                    tone: 'blue' as const,
                                    values: gankWindowKeys.map((key) => sideRow(row, '蓝方')?.[key])
                                  },
                                  {
                                    label: uiText('tableCompareRedSide'),
                                    tone: 'red' as const,
                                    values: gankWindowKeys.map((key) => sideRow(row, '红方')?.[key])
                                  }
                                ]
                              : undefined
                          "
                          :max="gankWindowMax"
                        />
                      </template>
                      <template v-else-if="column.key === 'winRate'">
                        <div class="rate-stack">
                          <div class="rate-cell">
                            <WinRateInterval
                              class="rate-axis"
                              :wins="row.wins"
                              :games="row.games"
                              :low="row.games < minimum"
                            />
                            <div class="rate-numbers">
                              <strong :class="winRateClass(row[column.key])">{{
                                display(column.key, row[column.key])
                              }}</strong>
                              <small>{{
                                uiText('analysisDisplayWinsLosses', {
                                  wins: row.wins,
                                  losses: row.games - row.wins
                                })
                              }}</small>
                            </div>
                          </div>
                          <template v-if="showSideBreakdown">
                            <div
                              v-for="side in ['蓝方', '红方'] as const"
                              :key="side"
                              class="rate-cell"
                            >
                              <WinRateInterval
                                class="rate-axis"
                                :wins="sideRow(row, side)?.wins ?? 0"
                                :games="sideRow(row, side)?.games ?? 0"
                                :low="(sideRow(row, side)?.games ?? 0) < minimum"
                              />
                              <b class="rate-numbers" :class="side === '蓝方' ? 'blue' : 'red'">{{
                                sideValue(side, sideDisplay(row, side, column.key))
                              }}</b>
                            </div>
                          </template>
                        </div>
                      </template>
                      <strong v-else :class="column.signed ? toneClass(row[column.key]) : ''">
                        {{ display(column.key, row[column.key]) }}
                      </strong>
                      <span
                        v-if="
                          showSideBreakdown &&
                          column.key !== 'gankWindows' &&
                          column.key !== 'winRate'
                        "
                        class="side-values"
                      >
                        <b class="blue">{{
                          sideValue('蓝方', sideDisplay(row, '蓝方', column.key), true)
                        }}</b>
                        <b class="red">{{
                          sideValue('红方', sideDisplay(row, '红方', column.key), true)
                        }}</b>
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <section
          v-if="group === 'gankDeaths' && selectedTableRole !== 'JUNGLE'"
          class="gank-evidence"
          aria-labelledby="gank-evidence-title"
        >
          <header class="gank-evidence__header">
            <div>
              <h3 id="gank-evidence-title">{{ uiText('roleTableGankEvidence') }}</h3>
            </div>
            <NTooltip
              v-if="evidenceOptions.length"
              :show="evidenceSelectFocused && !!selectedEvidenceLabel"
              placement="top"
            >
              <template #trigger>
                <NSelect
                  v-model:value="selectedEvidenceKey"
                  class="gank-evidence__select"
                  :options="evidenceOptions"
                  :render-label="renderEvidenceLabel"
                  :render-tag="renderEvidenceTag"
                  :aria-label="uiText('roleTableGankSelect')"
                  :aria-description="selectedEvidenceLabel"
                  @focus="evidenceSelectFocused = true"
                  @blur="evidenceSelectFocused = false"
                />
              </template>
              <span class="gank-evidence__identity-hint">{{ selectedEvidenceLabel }}</span>
            </NTooltip>
          </header>

          <MemberAnalysisEmpty v-if="!availableLaneGankGames" :text="uiText('dataNeedsRefresh')" />
          <MemberAnalysisEmpty
            v-else-if="!selectedEvidence.length"
            :text="uiText('roleTableGankEmpty')"
          />
          <div v-else class="gank-evidence__table-wrap">
            <table class="gank-evidence__table" data-pinned-header>
              <thead>
                <tr>
                  <th>{{ uiText('roleTableDateSide') }}</th>
                  <th>{{ uiText('roleTableMemberChampion') }}</th>
                  <th>{{ uiText('tierRole') }}</th>
                  <th>{{ uiText('roleTableTime') }}</th>
                  <th>{{ uiText('roleTableEnemyJungler') }}</th>
                  <th>{{ uiText('roleTableInvolvement') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="event in selectedEvidence"
                  :key="`${event.gameId}-${event.timestampSec}-${event.victimPlayer}`"
                >
                  <td class="ma-row-name">
                    {{ event.date }} ·
                    {{
                      uiText(event.side === 'Blue' ? 'tableCompareBlueSide' : 'tableCompareRedSide')
                    }}
                  </td>
                  <td>{{ championLabel(event.victimChampion) }}</td>
                  <td>
                    <span class="gank-victim-role">
                      <PositionIcon
                        v-if="isCanonicalRole(event.victimRole)"
                        class="gank-victim-role-icon"
                        :position="event.victimRole"
                        aria-hidden="true"
                      />
                      <span>{{
                        isCanonicalRole(event.victimRole)
                          ? analysisRoleName(event.victimRole)
                          : event.victimRole || '—'
                      }}</span>
                    </span>
                  </td>
                  <td>{{ formatEventTime(event.timestampSec) }}</td>
                  <td>{{ championLabel(event.enemyJunglerChampion) }}</td>
                  <td>
                    {{
                      uiText(event.involvement === 'killer' ? 'roleTableKill' : 'roleTableAssist')
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { memberOrder } from './visualization'
import { modernChampionEntries } from './modern-champion-resources'
import { uiText } from './ui-text'
import { analysisRoleName } from './role-metric-copy'
import { renderRoleSegmentLabel } from './role-select-label'
import type { RoleSelectOption } from './role-select-label'
import type { SelectOption } from 'naive-ui'
import { NSelect, NSwitch, NTooltip } from 'naive-ui'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import {
  computed,
  h,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useId,
  watch,
  watchEffect
} from 'vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { useStreamerModeMaskedText } from '@renderer-shared/composables/useStreamerModeMaskedText'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { aggregateRolesBySide, laneGankDeathEvidence } from './analytics'
import { roleMetricGroups } from './metric-defs'
import {
  formatMetricValue,
  metricBySource,
  metricGroupName,
  metricHelp,
  metricName,
  metricSigned
} from './metrics'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { finiteOrNull, winRateClass } from './visualization'
import { isSignalMetric } from './signal-metrics'
import WinRateInterval from './WinRateInterval.vue'
import MemberRoleComparison from './MemberRoleComparison.vue'
import MemberProfileAvatar from './MemberProfileAvatar.vue'
import LaneGankWindowBars, {
  laneGankWindowKeys,
  laneGankWindowLabels
} from './LaneGankWindowBars.vue'
import MetricHelp from './MetricHelp.vue'
import { nextRoleTableSort, sortRoleTableRows, type RoleTableSort } from './role-table-sort'
import { barGrowth, fitTableColumns } from './table-columns'
import { useStickyTableHeader, type StickyTableHeaderFrame } from './useStickyTableHeader'

const store = useMemberAnalysisStore()
const league = useLeagueClientStore()
const championKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9\p{L}]/gu, '')
// Labels use the same client gameData resource as hero pools and filters.
// Canonical event identities and aggregation keys remain unchanged.
const championLabels = computed(() => {
  const labels = new Map<string, string>()
  for (const [, champion] of modernChampionEntries(league.gameData.champions)) {
    if (!champion.name.trim()) continue
    labels.set(championKey(champion.alias), champion.name)
    labels.set(championKey(champion.name), champion.name)
  }
  return labels
})
const championLabel = (canonical: string) =>
  championLabels.value.get(championKey(canonical)) ?? canonical
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const { games, windowGames } = useMemberAnalysisData()
const { masked } = useStreamerModeMaskedText()
const group = ref<keyof typeof roleMetricGroups>('core')
const focusedMemberName = ref<string | null>(null)
const hoveredMemberName = ref<string | null>(null)
const memberTooltipId = useId()
const accountTooltipTheme = {
  color: 'rgb(from var(--la-color-select-menu-bg) r g b)',
  textColor: 'var(--la-color-text-primary)'
}
let memberHoverTimer: ReturnType<typeof setTimeout> | undefined
function showHoveredMember(key: string) {
  clearTimeout(memberHoverTimer)
  hoveredMemberName.value = key
}
function scheduleMemberHoverClose(key: string) {
  if (hoveredMemberName.value !== key) return
  clearTimeout(memberHoverTimer)
  memberHoverTimer = setTimeout(() => {
    hoveredMemberName.value = null
  }, 180)
}
function closeMemberName() {
  clearTimeout(memberHoverTimer)
  focusedMemberName.value = null
  hoveredMemberName.value = null
}
watch(
  () => Boolean(hoveredMemberName.value || focusedMemberName.value),
  (open, _previous, onCleanup) => {
    if (!open || typeof document === 'undefined') return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMemberName()
    }
    document.addEventListener('keydown', dismiss, true)
    onCleanup(() => document.removeEventListener('keydown', dismiss, true))
  }
)
const roleRoot = ref<HTMLElement | null>(null)
const groupToolbar = ref<HTMLElement | null>(null)
const roleGroupLabel = (key: keyof typeof roleMetricGroups) => metricGroupName(key)
const groupOptions = computed(() =>
  (Object.keys(roleMetricGroups) as (keyof typeof roleMetricGroups)[]).map((value) => ({
    value,
    label: roleGroupLabel(value)
  }))
)
function selectGroup(value: string | number) {
  if (typeof value === 'string' && Object.hasOwn(roleMetricGroups, value)) {
    closeMemberName()
    group.value = value as keyof typeof roleMetricGroups
  }
}
const availableTableWidth = ref(0)
// Where each role table's header pins: under its role heading, which pins under the toolbar.
const roleHeaderTops = new WeakMap<HTMLElement, number>()
function layoutRoleStack({ scrollerTop, stickyBottom }: StickyTableHeaderFrame) {
  const root = roleRoot.value
  const toolbar = groupToolbar.value
  if (!root || !toolbar) return
  const width = root.querySelector<HTMLElement>('.role-table-wrap')?.clientWidth ?? 0
  if (width > 0) availableTableWidth.value = width
  const navHeight = stickyBottom - scrollerTop
  const toolbarHeight = toolbar.getBoundingClientRect().height
  root.style.setProperty('--role-tab-offset', `${navHeight}px`)
  root.style.setProperty('--role-toolbar-height', `${toolbarHeight}px`)
  for (const section of root.querySelectorAll<HTMLElement>('.role-section')) {
    const heading = section.querySelector<HTMLElement>('.role-heading')
    const table = section.querySelector<HTMLTableElement>('.role-table-wrap table')
    const thead = table?.tHead
    if (!heading || !table || !thead) continue
    const headingHeight = heading.getBoundingClientRect().height
    section.style.setProperty('--role-heading-height', `${headingHeight}px`)
    const header = thead.getBoundingClientRect()
    const sectionTop = section.getBoundingClientRect().top + section.clientTop
    const sectionBottom = sectionTop + section.clientHeight
    const stickyTop = stickyBottom + toolbarHeight
    const nativeHeadingTop = Math.min(
      Math.max(sectionTop, stickyTop),
      sectionBottom - headingHeight
    )
    const groupedHeadingTop = Math.min(
      Math.max(sectionTop, stickyTop),
      sectionBottom - headingHeight - header.height
    )
    // Leave the section as one heading/header stack, not overlapping rows.
    heading.style.setProperty(
      '--role-heading-end-offset',
      `${groupedHeadingTop - nativeHeadingTop}px`
    )
    // The line the header stops at, under the pinned heading (not where it is now: the browser
    // pins the header, and a line that moves with the page would hold it).
    roleHeaderTops.set(
      table,
      Math.min(stickyTop, sectionBottom - headingHeight - header.height) + headingHeight
    )
  }
}
const { queue: queueSticky } = useStickyTableHeader(roleRoot, {
  active: () => props.active,
  observe: () => [groupToolbar.value],
  beforeSync: layoutRoleStack,
  // Other tables (the gank evidence) pin under the toolbar while it is pinned.
  pinTop: (table, line) =>
    roleHeaderTops.get(table) ??
    Math.max(line, groupToolbar.value?.getBoundingClientRect().bottom ?? line)
})
watch(
  () => props.active,
  (active) => {
    if (!active) closeMemberName()
  },
  { flush: 'post' }
)
onDeactivated(closeMemberName)
onBeforeUnmount(closeMemberName)
const groupSorts = ref<Partial<Record<keyof typeof roleMetricGroups, RoleTableSort>>>({})
const currentSort = computed(() => groupSorts.value[group.value] ?? null)
function toggleSort(key: string) {
  groupSorts.value[group.value] = nextRoleTableSort(currentSort.value, key)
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
const rows = computed(() =>
  aggregateRolesBySide(
    windowGames.value,
    store.analysisSide,
    store.filters.matchRole,
    store.filters.participant,
    store.sideBreakdown,
    group.value === 'signals'
  )
)
watch([group, rows, () => store.sideBreakdown], () => nextTick(queueSticky))
const minimum = computed(() => {
  const size = store.sampleSize
  return size === 'all' || size > 50 ? 8 : size > 20 ? 5 : 3
})
const roleOrder = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
type Role = (typeof roleOrder)[number]
const isCanonicalRole = (role: unknown): role is Role => roleOrder.some((value) => value === role)
function sideValue(side: '蓝方' | '红方', value: string, short = false) {
  return uiText('analysisDisplaySideValue', {
    side: uiText(
      side === '蓝方'
        ? short
          ? 'roleTableSideBlue'
          : 'tableCompareBlueSide'
        : short
          ? 'roleTableSideRed'
          : 'tableCompareRedSide'
    ),
    value
  })
}
// Columns hold `aggregateRoles` keys; the name, i and format are the catalog metric's.
const metricId = (key: string) => metricBySource('role', key)?.id ?? key
const gankWindowKeys = laneGankWindowKeys
const gankWindowLabels = laneGankWindowLabels
const gankWindowSort = ref<string>('laneGankBefore3')
const columnSortKey = (key: string) => (key === 'gankWindows' ? gankWindowSort.value : key)
function chooseGankWindowSort(key: string) {
  if (!gankWindowKeys.some((value) => value === key)) return
  gankWindowSort.value = key
  toggleSort(key)
}
const gankWindowMax = computed(() =>
  Math.max(
    0,
    ...rows.value.flatMap((row) =>
      gankWindowKeys.map((key) => {
        const value = row[key]
        return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0
      })
    )
  )
)
const visualColumns = computed(() =>
  roleMetricGroups[group.value].columns
    .filter(
      (key) =>
        key !== 'games' &&
        !gankWindowKeys.some((window) => window === key && window !== 'laneGankBefore3')
    )
    .map((key) => {
      if (key === 'laneGankBefore3') {
        const label = uiText('roleGankWindows')
        return {
          key: 'gankWindows',
          label,
          displayName: label,
          description: uiText('roleGankWindowsHelp'),
          signed: false
        }
      }
      const id = metricId(key)
      const name = metricName(id)
      return {
        key,
        label: name,
        displayName: name,
        // The win-rate cell draws the interval: its i says how it is computed, then how to read
        // the dot and line (user decision 2026-12-18). The 17 signal columns keep no i.
        description: isSignalMetric(key)
          ? ''
          : key === 'winRate'
            ? uiText('rateColumnHelp', {
                definition: metricHelp(id),
                legend: uiText('rateLegend')
              })
            : metricHelp(id),
        signed: metricSigned(id)
      }
    })
)
const tableColumns = computed(() => [
  {
    key: 'player',
    label: uiText('roleTableMember'),
    displayName: uiText('roleTableMember'),
    description: ''
  },
  {
    key: 'games',
    label: uiText('roleTableSample'),
    displayName: uiText('roleTableSample'),
    description: ''
  },
  ...visualColumns.value
])
function tableColumnWidth(column: { key: string; displayName: string }) {
  if (column.key === 'gankWindows') return 324
  const labelWidth = [...column.displayName].reduce(
    (width, character) => width + (character.charCodeAt(0) > 127 ? 14 : 8),
    0
  )
  // Reserve both cell gutters, the sort arrow and the help control. Only
  // long labels grow their column; do not widen every metric unnecessarily.
  return Math.max(184, labelWidth + 96)
}
const metricColumnsMinWidth = computed(() =>
  visualColumns.value.reduce((sum, column) => sum + tableColumnWidth(column), 0)
)
const tableMinWidth = computed(() => 268 + metricColumnsMinWidth.value)
// Columns keep their content width; only the win-rate bar grows, up to its longest length
// (design-spec §5 数据表). In that cell the gutters (20 + 20), the gap (20) and the 96 numbers
// block leave the rest to the bar. Width the table does not need stays on its right.
const RATE_CELL_FIXED = 156
const fittedColumnWidths = computed(() =>
  fitTableColumns(
    visualColumns.value.map((column) => {
      const min = tableColumnWidth(column)
      return { min, grow: column.key === 'winRate' ? barGrowth(min - RATE_CELL_FIXED) : 0 }
    }),
    availableTableWidth.value - 268
  )
)
const tableWidth = computed(
  () => 268 + fittedColumnWidths.value.reduce((sum, width) => sum + width, 0)
)
function responsiveTableColumnWidth(column: { key: string; displayName: string }) {
  const index = visualColumns.value.findIndex((candidate) => candidate.key === column.key)
  return fittedColumnWidths.value[index] ?? tableColumnWidth(column)
}
const showSideBreakdown = computed(() => store.analysisSide === 'all' && store.sideBreakdown)
const sideRows = computed(() => {
  const map = new Map<string, (typeof rows.value)[number]>()
  for (const row of rows.value) map.set(`${row.role}|${row.player}|${row.sideLabel}`, row)
  return map
})
// 被抓统计 for 打野 keeps the normal table; its cells read 「—」 (design-spec §8 成员分路).
const roleSections = computed(() =>
  roleOrder
    .map((role) => {
      const sectionRows = rows.value.filter(
        (row) => row.role === role && (!showSideBreakdown.value || row.sideLabel === '总计')
      )
      const order = memberOrder(
        sectionRows.map((row) => row.player),
        store.settings?.members ?? []
      )
      sectionRows.sort((a, b) => order.indexOf(a.player) - order.indexOf(b.player))
      return {
        role,
        rows: sortRoleTableRows(sectionRows, currentSort.value),
        members: new Set(sectionRows.map((row) => row.player)).size,
        games: sectionRows.reduce((sum, row) => sum + row.games, 0)
      }
    })
    .filter((section) => section.rows.length)
)
const selectedTableRole = ref<Role>('TOP')
const tableRoleOptions = computed(() =>
  roleOrder.map((role) => ({ value: role, label: analysisRoleName(role) }))
)
function selectTableRole(value: string | number) {
  const role = roleOrder.find((key) => key === value)
  if (role) selectedTableRole.value = role
}
const visibleRoleSections = computed(() =>
  roleSections.value.filter((section) => section.role === selectedTableRole.value)
)
watch([selectedTableRole, group], () => {
  closeMemberName()
  evidenceSelectFocused.value = false
  nextTick(queueSticky)
})
const short = (value: string) => value.split('#')[0]
const rowKey = (row: { role: string; player: string }) => `${row.role}|${row.player}`
const accountSamples = computed(() => {
  const rows = new Map<string, { member: string; counts: Map<string, number> }>()
  for (const game of windowGames.value) {
    for (const row of game.players) {
      const key = rowKey(row)
      let sample = rows.get(key)
      if (!sample) {
        sample = { member: row.player, counts: new Map() }
        rows.set(key, sample)
      }
      const riotId = row.accountRiotId ?? row.player
      sample.counts.set(riotId, (sample.counts.get(riotId) ?? 0) + 1)
    }
  }
  const configured = new Map<string, string[]>()
  const ambiguous = new Set<string>()
  if (!store.overview?.accountBindingsOutdated) {
    for (const member of store.settings?.members ?? []) {
      const id = `${member.gameName}#${member.tagLine}`
      if (configured.has(id)) ambiguous.add(id)
      configured.set(
        id,
        (member.alternateAccounts ?? []).map(({ gameName, tagLine }) => `${gameName}#${tagLine}`)
      )
    }
  }
  return new Map(
    [...rows].flatMap(([key, { member, counts }]) => {
      const bound = ambiguous.has(member) ? [] : (configured.get(member) ?? [])
      const ids = new Set([member, ...bound, ...counts.keys()])
      if (ids.size === 1) return []
      return [
        [key, [...ids].map((riotId) => ({ riotId, games: counts.get(riotId) ?? 0 }))] as const
      ]
    })
  )
})
const accountsForRow = (row: { role: string; player: string }) =>
  accountSamples.value.get(rowKey(row)) ?? []
const sideRow = (row: { role: string; player: string }, sideLabel: '蓝方' | '红方') =>
  sideRows.value.get(`${row.role}|${row.player}|${sideLabel}`)
const sideGames = (row: { role: string; player: string }, sideLabel: '蓝方' | '红方') =>
  sideRow(row, sideLabel)?.games ?? 0
const sideDisplay = (
  row: { role: string; player: string },
  sideLabel: '蓝方' | '红方',
  key: string
) => {
  const selected = sideRow(row, sideLabel)
  return selected ? display(key, selected[key]) : '—'
}
const display = (key: string, value: unknown) => formatMetricValue(metricId(key), value)
const toneClass = (value: unknown) => {
  const number = finiteOrNull(value)
  return number === null || number === 0 ? '' : number > 0 ? 'ma-positive' : 'ma-negative'
}
const evidenceRows = computed(() =>
  rows.value.filter(
    (row) =>
      row.role === selectedTableRole.value &&
      (!showSideBreakdown.value || row.sideLabel === '总计') &&
      row.role !== 'JUNGLE' &&
      row.laneGankEligibleGames !== null
  )
)
const evidenceOptions = computed(() =>
  evidenceRows.value.map((row) => ({
    label: `${analysisRoleName(row.role)} · ${row.player}`,
    role: row.role,
    memberLabel: row.player,
    value: `${row.role}|${row.player}`
  }))
)
const selectedEvidenceKey = ref('')
const evidenceSelectFocused = ref(false)
const selectedEvidenceLabel = computed(
  () =>
    evidenceOptions.value.find((option) => option.value === selectedEvidenceKey.value)?.label ?? ''
)
function renderEvidenceLabel(option: SelectOption) {
  const metadata = option as RoleSelectOption
  const label = typeof option.label === 'string' ? option.label : ''
  const ellipsis = {
    minWidth: '0',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  } as const
  if (!isCanonicalRole(metadata.role)) return h('span', { title: label, style: ellipsis }, label)
  return h(
    'span',
    {
      title: label,
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        minWidth: '0',
        width: '100%',
        maxWidth: '100%',
        whiteSpace: 'nowrap',
        lineHeight: '22px'
      }
    },
    [
      h(
        'span',
        { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', flex: 'none' } },
        [
          h(PositionIcon, {
            position: metadata.role,
            'aria-hidden': 'true',
            class: 'ma-lane-icon',
            style: { flex: 'none' }
          }),
          h('span', analysisRoleName(metadata.role))
        ]
      ),
      h('span', { style: { flex: 'none' } }, '·'),
      h(
        'span',
        { title: metadata.memberLabel, style: { ...ellipsis, flex: '1' } },
        metadata.memberLabel
      )
    ]
  )
}
const renderEvidenceTag = ({ option }: { option: SelectOption }) => renderEvidenceLabel(option)
watchEffect(() => {
  if (!evidenceOptions.value.some((option) => option.value === selectedEvidenceKey.value))
    selectedEvidenceKey.value = evidenceOptions.value[0]?.value ?? ''
})
const selectedEvidenceRow = computed(() =>
  evidenceRows.value.find((row) => `${row.role}|${row.player}` === selectedEvidenceKey.value)
)
const selectedEvidence = computed(() => {
  const selected = selectedEvidenceRow.value
  return selected ? laneGankDeathEvidence(windowGames.value, selected.player, selected.role) : []
})
const availableLaneGankGames = computed(
  () => windowGames.value.filter((game) => game.laneGankDeaths?.status === 'available').length
)
const formatEventTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, '0')}`
</script>

<style scoped>
.role-full-metrics {
  border-top: 1px solid var(--ma-grid);
  padding-top: 12px;
}
.metric-help {
  font: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  padding: 4px 0;
  min-height: 32px;
  text-align: inherit;
  cursor: pointer;
}
.gank-evidence {
  scroll-margin-top: 12px;
}

.role-view {
  /* Keep view-local controls directly below the native analysis-tab nav. */
  --role-tab-offset: 50px;
  --role-toolbar-height: 48px;
  --role-heading-height: 50px;
  /* Table header 40, rows 48 (design-spec §3.4). */
  --role-row-height: 48px;
  --role-table-heading-height: 40px;
}
.role-comparison {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.toolbar {
  position: sticky;
  z-index: 4;
  top: var(--role-tab-offset);
  display: flex;
  min-height: 36px;
  box-sizing: border-box;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 7px 0;
  background: var(--la-color-bg-primary);
}
.side-toggle {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  color: var(--ma-muted);
  font-size: 12px;
  cursor: pointer;
}
.role-sections {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
/* Tables sit directly on the page: no frame or fill (design decision 2026-12-17). */
.role-section {
  overflow: visible;
}
.role-heading {
  position: sticky;
  z-index: 3;
  top: calc(var(--role-tab-offset) + var(--role-toolbar-height));
  transform: translateY(var(--role-heading-end-offset, 0px));
  display: flex;
  min-height: var(--role-heading-height);
  box-sizing: border-box;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  /* Opaque while pinned, so scrolled rows never show through. */
  background: var(--la-color-bg-primary);
}
.role-member-count {
  margin: 0;
  color: var(--ma-muted);
  font-size: 14px;
}
.role-table-wrap {
  /* Bound frozen column/header layers to this table. They may overlap body
     cells inside it, but cannot rise above the role heading or group toolbar. */
  position: relative;
  isolation: isolate;
  z-index: 1;
  max-width: 100%;
  overflow-x: auto;
  scroll-padding-left: 268px;
}
.role-table {
  --gank-window-track-height: 40px;
  width: 100%;
  /* Sticky cells must own their borders. Collapsed borders can stay in the
     scrolling paint layer and expose a device-pixel seam between frozen cells. */
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
  font-size: 14px;
}
.role-table th,
.role-table td {
  padding: 8px 20px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: right;
  vertical-align: middle;
}
.role-table tr > :not(:last-child) {
  border-right: 1px solid var(--ma-grid);
}
.role-table tbody th,
.role-table tbody td {
  padding-top: 2px;
  padding-bottom: 2px;
}
.role-table tbody .member-cell {
  padding-block: 8px;
  font-weight: 600;
}
.role-table.has-side-breakdown tbody tr {
  height: 72px;
}
.role-table tbody td.win-rate-cell {
  padding-left: 20px;
}
.role-table thead th {
  padding-top: 1px;
  padding-bottom: 1px;
  position: relative;
  z-index: 3;
  top: auto;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background: var(--la-color-bg-primary);
  /* The translated header needs opaque paint beneath its translucent divider;
     otherwise scrolling body glyphs can show through this horizontal seam. */
  box-shadow:
    0 1px 0 var(--ma-grid-strong),
    0 2px 0 var(--la-color-bg-primary);
  white-space: nowrap;
  height: var(--role-table-heading-height);
  box-sizing: border-box;
}
.role-table tbody tr:last-child > * {
  border-bottom: 0;
}
.role-table tbody tr:hover {
  background: var(--ma-hover);
}
/* Frozen cells keep their opaque fill and take the hover layer on top. */
.role-table tbody tr:hover > .member-cell,
.role-table tbody tr:hover > .sample-cell {
  background-image: linear-gradient(var(--ma-hover), var(--ma-hover));
}
.role-table tbody tr {
  height: var(--role-row-height);
}
.role-table .member-col {
  width: 168px;
}
.role-table .sample-col {
  width: 100px;
}
.role-table .member-column,
.role-table .member-cell {
  position: sticky;
  top: auto;
  left: 0;
  z-index: 2;
  background: var(--la-color-bg-primary);
  text-align: left;
  padding-left: 10px;
}
.role-table .sample-column,
.role-table .sample-cell {
  position: sticky;
  top: auto;
  left: 168px;
  z-index: 2;
  background: var(--la-color-bg-primary);
  box-shadow: 1px 0 0 var(--ma-grid);
}
.role-table thead .member-column,
.role-table thead .sample-column {
  z-index: 4;
}
.role-table thead .sample-column {
  box-shadow:
    1px 0 0 var(--ma-grid),
    0 1px 0 var(--ma-grid-strong),
    0 2px 0 var(--la-color-bg-primary);
}
.sample-cell small {
  display: block;
  margin-top: 3px;
  color: var(--ma-muted);
  font-size: 12px;
  line-height: 16px;
}
.sortable-heading {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}
/* Reserve a separate help target at the full header-row center. The title is
   intentionally on its upper line; the help follows the other column icons. */
.gank-window-help {
  position: absolute;
  top: 0;
  bottom: 0;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.gank-window-help :deep(.metric-help) {
  width: 24px;
}
.role-table td.gank-window-cell {
  padding-right: 64px;
}
.gank-window-column .gank-window-heading {
  position: absolute;
  top: 0;
  left: 20px;
  right: 64px;
  height: 24px;
}
.gank-window-axis {
  position: absolute;
  bottom: 0;
  left: 20px;
  right: 64px;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 1px;
  height: 24px;
}
.gank-window-axis button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--ma-muted);
  font: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
}
/* Hover and pressed differ (design-spec §5): hover is the gray layer, pressed the selected fill.
   Text turns the normal text colour: the link colour stays under 4.5:1 on these fills in light. */
.gank-window-axis button:hover {
  background: var(--ma-hover);
  color: var(--la-color-text-primary);
}
.gank-window-axis button[aria-pressed='true'] {
  background: var(--ma-selected);
  color: var(--la-color-text-primary);
  font-weight: 600;
}
.gank-window-axis button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
}
.sample-main {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  white-space: nowrap;
}
.sortable-heading :deep(.metric-help) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 24px;
  min-width: 24px;
}
.sortable-heading .sort-button {
  flex: 0 0 auto;
  min-width: max-content;
}
.member-column .sortable-heading {
  justify-content: flex-start;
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
  white-space: normal;
  cursor: pointer;
}
.metric-heading-text {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
}
.metric-heading-name {
  display: block;
  line-height: 21px;
  white-space: nowrap;
}
.sort-direction {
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
.sort-button:hover {
  color: var(--la-color-link);
}
.sort-button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.role-table th[aria-sort='descending'] .sort-button,
.role-table th[aria-sort='ascending'] .sort-button {
  color: var(--la-color-link);
  font-weight: 600;
}
/* Member cell: 28 avatar + name (design-spec §3.4, §5). */
.member-line {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.member-line > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.member-name:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
  border-radius: 3px;
}
.member-account-tooltip {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  font-size: 14px;
  line-height: 1.5;
  list-style: none;
}
.member-account-tooltip li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 12px;
}
.member-account-tooltip li > :first-child {
  overflow-wrap: anywhere;
}
.member-account-tooltip__count {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.member-cell small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.member-cell small {
  margin-top: 3px;
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
}
.side-samples {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 5px;
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.side-samples b,
.side-values b {
  font-weight: 400;
  white-space: nowrap;
}
.side-samples .blue,
.side-values .blue {
  color: var(--ma-blue);
}
.side-samples .red,
.side-values .red {
  color: var(--ma-red);
}
.metric-heading.explained {
  border-bottom: 1px dotted currentcolor;
  cursor: help;
}
.metric-heading:focus-visible {
  outline: 1px solid var(--la-color-link);
  outline-offset: 3px;
}
.metric-cell {
  width: 98px;
  font-variant-numeric: tabular-nums;
}
.metric-cell > strong {
  font-size: 14px;
}
.side-values {
  display: grid;
  justify-content: end;
  gap: 1px;
  margin-top: 5px;
  font-size: 12px;
  line-height: 1.25;
}
.rate-stack {
  display: flex;
  flex-direction: column;
  gap: 0;
  line-height: 1.5;
  white-space: nowrap;
}
.rate-numbers strong {
  font-size: 14px;
  font-weight: 600;
}
.rate-numbers small {
  display: block;
  color: var(--ma-muted);
  font-size: 12px;
  line-height: 14px;
  font-weight: 400;
}
.rate-axis {
  min-width: 0;
  flex: 1 1 0;
  transform: translateX(10px);
}
.rate-cell :deep(.no-rate) {
  font-size: 12px;
  line-height: 14px;
}
.rate-cell {
  display: flex;
  align-items: center;
  gap: 20px;
}
.rate-numbers {
  flex: 0 0 96px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.rate-numbers.blue {
  color: var(--ma-blue);
  font-size: 12px;
  font-weight: 400;
  line-height: 14px;
}
.rate-numbers.red {
  color: var(--ma-red);
  font-size: 12px;
  font-weight: 400;
  line-height: 14px;
}
/* A secondary section: 24 below the table (12 gap + 12), its title 12 above its rows. */
.gank-evidence {
  overflow: clip;
  margin-top: 12px;
}
.gank-evidence__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 0 0 12px;
}
.gank-evidence__header h3 {
  margin: 0;
}
.gank-evidence__select {
  width: 220px;
  flex: none;
}
.gank-evidence__table-wrap {
  overflow-x: auto;
}
.gank-evidence__table {
  width: 100%;
  min-width: 760px;
  /* The pinned header moves (useStickyTableHeader); cells must own their borders. */
  border-collapse: separate;
  border-spacing: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.gank-victim-role {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  line-height: 1.5;
  white-space: nowrap;
}
.gank-evidence__identity-hint {
  display: block;
  max-width: min(360px, calc(100vw - 32px));
  white-space: normal;
  overflow-wrap: anywhere;
}
.gank-victim-role-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--ma-lane-icon-size);
  height: var(--ma-lane-icon-size);
  flex: none;
  font-size: var(--ma-lane-icon-size);
  line-height: 1;
}
.gank-victim-role-icon :deep(svg) {
  display: block;
}
.gank-evidence__table th,
.gank-evidence__table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: left;
  white-space: nowrap;
}
.gank-evidence__table tbody tr:last-child td {
  border-bottom: 0;
}
.gank-evidence__table thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background: var(--la-color-bg-primary);
}
@media (max-width: 920px) {
  .role-view {
    --role-toolbar-height: 72px;
  }
  .gank-evidence__header {
    align-items: stretch;
    flex-direction: column;
  }
  .gank-evidence__select {
    width: 100%;
  }
  .toolbar {
    align-items: flex-start;
    flex-direction: column;
    justify-content: center;
  }
}
</style>
