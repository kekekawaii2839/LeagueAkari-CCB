<template>
  <div class="ma-native-data-view ma-page-narrow champion-tier" @keydown.esc="closeDetail">
    <div class="tier-workspace" :class="{ 'has-selection': selectedRow }">
      <div class="tier-list">
        <MemberAnalysisSegments
          class="tier-role-switch"
          :model-value="role"
          :options="roleOptions"
          :render-label="renderRoleSegmentLabel"
          :slot-width="96"
          :ariaLabel="uiText('tierRole')"
          @update:model-value="selectRole"
        />
        <div class="tier-lookup">
          <div class="tier-context">
            <span class="ma-data-context">{{
              uiText('tierCoverage', {
                games: result.games
              })
            }}</span>
          </div>
          <NInput
            :value="filterInput"
            :placeholder="uiText('tierSearch')"
            :input-props="{ 'aria-label': uiText('tierSearch') }"
            clearable
            @update:value="handleFilterUpdate"
            @compositionstart="handleFilterCompositionStart"
            @compositionend="handleFilterCompositionEnd"
          />

          <div
            class="tier-table-scroll"
            tabindex="0"
            role="region"
            :aria-label="uiText('tierTable')"
          >
            <MemberAnalysisEmpty
              v-if="!sortedRows.length"
              :text="uiText(eligibleRows.length ? 'tierSearchEmpty' : 'tierMinimumEmpty')"
              :action="eligibleRows.length ? undefined : uiText('resetFilterConditions')"
              @action="store.resetFilters()"
            />
            <table v-if="sortedRows.length" class="tier-table" :aria-label="uiText('tierTable')">
              <colgroup>
                <col
                  v-for="column in columns"
                  :key="column.key"
                  :style="{ '--tier-column': column.width }"
                />
              </colgroup>
              <thead>
                <tr>
                  <th
                    v-for="column in columns"
                    :key="column.key"
                    scope="col"
                    :aria-sort="sort?.key === column.key ? sort.direction : 'none'"
                  >
                    <button
                      type="button"
                      class="tier-sort-trigger"
                      :aria-label="sortLabel(column)"
                      @click="cycleSort(column.key)"
                    >
                      <span class="tier-heading-label">{{ uiText(column.label) }}</span
                      ><span class="tier-sort-mark" aria-hidden="true">{{
                        sort?.key === column.key
                          ? sort.direction === 'descending'
                            ? '↓'
                            : '↑'
                          : '↕'
                      }}</span>
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in sortedRows"
                  :key="row.key"
                  :class="{ 'tier-selected': selectedChampion === row.key }"
                  :aria-selected="selectedChampion === row.key"
                  @click="selectChampion(row.key)"
                >
                  <th scope="row">
                    <button
                      type="button"
                      :ref="(el) => setHeroButton(row.key, el)"
                      class="tier-champion tier-champion-button"
                      :aria-label="
                        uiText(role === 'all' ? 'tierOpenRoleMembers' : 'tierOpenMembers', {
                          champion: championName(row),
                          role: roleLabel(row.role)
                        })
                      "
                      :aria-pressed="selectedChampion === row.key"
                      :aria-expanded="selectedChampion === row.key"
                      aria-controls="tier-member-detail"
                      @click.stop="selectChampion(row.key)"
                    >
                      <ChampionIcon :champion-id="row.championId ?? -1" class="tier-icon" /><span
                        class="tier-champion-name"
                        >{{ championName(row)
                        }}<small v-if="role === 'all'" class="tier-role-label"
                          ><PositionIcon :position="row.role" aria-hidden="true" />{{
                            roleLabel(row.role)
                          }}</small
                        ></span
                      >
                    </button>
                  </th>
                  <td class="tier-level">
                    <span class="tier-statistic"
                      ><span
                        :class="row.tier === null ? 'tier-unrated' : 'tier-value'"
                        :data-tier="row.tier"
                        >{{
                          row.tier === null
                            ? uiText('tierUnrated')
                            : row.tier === 0
                              ? 'OP'
                              : row.tier
                        }}</span
                      ></span
                    >
                  </td>
                  <td :class="winRateClass(row.winRate)">
                    {{ percent(row.winRate) }}
                  </td>
                  <td>
                    {{ percent(row.pickRate) }}
                  </td>
                  <td>{{ row.games }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <aside
        id="tier-member-detail"
        ref="detailElement"
        tabindex="-1"
        class="tier-detail"
        :aria-label="uiText('tierDetailTitle')"
      >
        <header ref="detailHeading" class="tier-detail-heading">
          <h3>{{ uiText('tierDetailTitle') }}</h3>
          <MemberAnalysisDetailClose v-if="selectedRow" @click="closeDetail" />
        </header>
        <template v-if="selectedRow">
          <div class="tier-detail-hero">
            <ChampionIcon :champion-id="selectedRow.championId ?? -1" class="tier-icon" /><strong>{{
              championName(selectedRow)
            }}</strong
            ><span
              :class="selectedRow.tier === null ? 'tier-unrated' : 'tier-value'"
              :data-tier="selectedRow.tier"
              >{{
                selectedRow.tier === null
                  ? uiText('tierUnrated')
                  : selectedRow.tier === 0
                    ? 'OP'
                    : uiText('tierLevel', { tier: selectedRow.tier })
              }}</span
            >
          </div>
          <p class="tier-detail-context">
            {{
              uiText('tierMemberRange', {
                role: roleLabel(selectedRow.role),
                games: selectedRow.games,
                members: selectedMembers.length
              })
            }}
          </p>
          <p v-if="selectedDetail" class="tier-detail-record">
            {{ detailRecord.before
            }}<span :class="winRateClass(selectedDetail.wins / selectedDetail.games)">{{
              detailRecord.value
            }}</span
            >{{ detailRecord.after }}
          </p>

          <section class="tier-detail-section">
            <h4 class="tier-section-title">{{ uiText('tierMemberTitle') }}</h4>
            <MemberAnalysisEmpty
              v-if="!selectedMembers.length"
              :text="uiText('tierMembersUnavailable')"
            />
            <table
              v-if="selectedMembers.length"
              class="tier-member-table"
              data-pinned-header
              :aria-label="uiText('tierMemberTable', { champion: championName(selectedRow) })"
            >
              <!-- Member column 168 at every width (design-spec §3.4); the rest share the remainder. -->
              <colgroup>
                <col style="width: 168px" />
                <col />
                <col />
                <col />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{{ uiText('tierMemberPlayer') }}</th>
                  <th scope="col">{{ uiText('tierGames') }}</th>
                  <th scope="col">{{ uiText('tierMemberRecord') }}</th>
                  <th scope="col">{{ metricName('kda') }}</th>
                  <th scope="col">{{ metricName('gd15') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="member in selectedMembers" :key="member.player">
                  <th scope="row" class="tier-player-id">
                    <MemberTableIdentity :player="member.player" />
                  </th>
                  <td>{{ member.games }}</td>
                  <td>
                    {{ uiText('tierMemberResult', { wins: member.wins, losses: member.losses })
                    }}<small class="tier-metric-note"
                      ><span :class="winRateClass(member.winRate)">{{
                        percent(member.winRate)
                      }}</span></small
                    >
                  </td>
                  <td>
                    {{ metricValue('kda', member.kda.value) }}
                  </td>
                  <td>
                    <span :class="tone(member.gd15.value)">{{
                      metricValue('gd15', member.gd15.value)
                    }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          <template v-if="selectedDetail">
            <section class="tier-detail-section">
              <h4 class="tier-section-title">{{ uiText('tierCoreTitle') }}</h4>
              <table
                class="tier-member-table tier-core-table"
                data-pinned-header
                :aria-label="uiText('tierCoreTable', { champion: championName(selectedRow) })"
              >
                <colgroup>
                  <col style="width: 40%" />
                  <col style="width: 32%" />
                  <col style="width: 28%" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{{ uiText('tierCoreMetric') }}</th>
                    <th scope="col">{{ uiText('tierCoreValue') }}</th>
                    <th scope="col">
                      <MetricHelp
                        :label="uiText('tierCompareHeader')"
                        :definition="
                          uiText('tierBaselineNote', { role: roleLabel(selectedRow.role) })
                        "
                      />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="metric in coreMetrics" :key="metric.key">
                    <th scope="row">
                      <MetricHelp
                        v-if="metric.description"
                        :label="metric.label"
                        :definition="metric.description"
                      /><span v-else>{{ metric.label }}</span>
                    </th>
                    <td class="tier-core-value">
                      <span :class="metric.tone">{{ metric.value }}</span>
                    </td>
                    <td class="tier-core-compare">{{ metric.compare }}</td>
                  </tr>
                </tbody>
              </table>
            </section>

            <section class="tier-detail-section">
              <h4 class="tier-section-title">{{ uiText('tierSplitTitle') }}</h4>
              <ul class="tier-splits">
                <li v-for="split in splitRows" :key="split.key">
                  <span :class="split.className">{{ split.label }}</span>
                  <span class="ma-bar" aria-hidden="true"
                    ><i :class="split.barClass" :style="{ width: `${(split.rate ?? 0) * 100}%` }"
                  /></span>
                  <span class="tier-split-value"
                    ><template v-if="split.parts"
                      >{{ split.parts.before
                      }}<span :class="winRateClass(split.rate)">{{ split.parts.value }}</span
                      >{{ split.parts.after }}</template
                    ><template v-else>{{ split.text }}</template></span
                  >
                </li>
              </ul>
            </section>
          </template>

          <template v-if="selectedDetail">
            <section class="tier-detail-section">
              <h4 class="tier-section-title">{{ uiText('tierTeammatesTitle') }}</h4>
              <MemberAnalysisEmpty
                v-if="!selectedDetail.teammates.length"
                :text="uiText('tierTeammatesEmpty')"
              />
              <ul v-else class="tier-teammates">
                <li
                  v-for="mate in selectedDetail.teammates.slice(0, TEAMMATE_LIMIT)"
                  :key="`${mate.role}:${mate.champion}`"
                >
                  <ChampionIcon
                    :champion-id="championIdOf(mate.champion) ?? -1"
                    class="tier-mini-icon"
                  />
                  <span class="tier-teammate-name"
                    >{{ championLabel(mate.champion)
                    }}<small class="tier-role-label"
                      ><PositionIcon :position="mate.role" aria-hidden="true" />{{
                        roleLabel(mate.role)
                      }}</small
                    ></span
                  >
                  <span class="tier-split-value"
                    >{{ teammateRecord(mate).before
                    }}<span :class="winRateClass(mate.wins / mate.games)">{{
                      teammateRecord(mate).value
                    }}</span
                    >{{ teammateRecord(mate).after }}</span
                  >
                </li>
              </ul>
            </section>

            <section class="tier-detail-section">
              <h4 class="tier-section-title">{{ uiText('tierRecentTitle') }}</h4>
              <table
                class="tier-member-table tier-recent-table"
                data-pinned-header
                :aria-label="uiText('tierRecentTable', { champion: championName(selectedRow) })"
              >
                <colgroup>
                  <col />
                  <col style="width: 168px" />
                  <col />
                  <col />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{{ uiText('tierRecentDate') }}</th>
                    <th scope="col" class="tier-recent-player">{{ uiText('tierMemberPlayer') }}</th>
                    <th scope="col">{{ uiText('tierRecentKda') }}</th>
                    <th scope="col">{{ metricName('gd15') }}</th>
                    <th scope="col">{{ uiText('tierRecentResult') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="game in recentGames" :key="`${game.gameId}:${game.player}`">
                    <th scope="row">
                      <button
                        type="button"
                        class="tier-recent-open"
                        :aria-label="uiText('evidenceOpenMatchNamed', { match: game.gameId })"
                        @click="openMatch(game.gameId)"
                      >
                        <span>{{ game.date ?? '—' }}</span
                        ><small
                          v-if="game.side"
                          :class="game.side === 'Blue' ? 'ma-blue' : 'ma-red'"
                          >{{ uiText(game.side === 'Blue' ? 'synergyBlue' : 'synergyRed') }}</small
                        >
                      </button>
                    </th>
                    <td class="tier-recent-player">
                      <MemberTableIdentity v-if="game.player" :player="game.player" /><template
                        v-else
                        >—</template
                      >
                    </td>
                    <td>{{ kdaText(game) }}</td>
                    <td :class="tone(game.gd15)">{{ metricValue('gd15', game.gd15) }}</td>
                    <td>{{ uiText(game.win ? 'synergyWin' : 'synergyLoss') }}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          </template>
        </template>
      </aside>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch, type ComponentPublicInstance } from 'vue'
import { NInput } from 'naive-ui'
import MemberAnalysisDetailClose from './components/MemberAnalysisDetailClose.vue'
import MemberTableIdentity from './MemberTableIdentity.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useCompositionAwareInput } from '@renderer-shared/composables/useCompositionAwareInput'
import { useChampionNameMatch } from '@renderer-shared/composables/useChampionNameMatch'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import {
  aggregateChampionDetail,
  aggregateChampionMembers,
  aggregateChampionTiers,
  CHAMPION_DETAIL_CORE_METRICS,
  CHAMPION_DETAIL_EARLY_METRICS,
  LOCAL_TIER_MIN_GAMES,
  type ChampionDetailMetric,
  type ChampionRecentGame,
  type LocalTierRow
} from './champion-tier'
import MetricHelp from './MetricHelp.vue'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import { formatMetric } from './metric-defs'
import { formatMetricValue, metricById, metricHelp, metricName, metricSigned } from './metrics'
import { renderRoleSegmentLabel } from './role-select-label'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { modernChampionEntries } from './modern-champion-resources'
import { uiText } from './ui-text'
import { useStickyTableHeader } from './useStickyTableHeader'
import { formatSigned, rateSegments, wilsonInterval, winRateClass } from './visualization'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import './champion-tier-colors.css'
const { games } = useMemberAnalysisData()
const store = useMemberAnalysisStore()
const selectedChampion = ref<string | null>(null)
const heroButtons = new Map<string, HTMLButtonElement>()
const detailElement = ref<HTMLElement | null>(null)
const detailHeading = ref<HTMLElement | null>(null)
// The detail pane scrolls on its own: its tables pin under the pane's pinned title.
useStickyTableHeader(detailElement, {
  pinTop: (_table, line) =>
    Math.max(line, detailHeading.value?.getBoundingClientRect().bottom ?? line)
})
const TEAMMATE_LIMIT = 5
const RECENT_LIMIT = 5
function setHeroButton(name: string, element: Element | ComponentPublicInstance | null) {
  if (element) heroButtons.set(name, element as HTMLButtonElement)
  else heroButtons.delete(name)
}
function closeDetail() {
  const previous = selectedChampion.value
  if (!previous) return
  selectedChampion.value = null
  nextTick(() => {
    const button = heroButtons.get(previous)
    button?.focus?.({ preventScroll: true })
    const scroller = button?.closest?.('.tier-table-scroll') as HTMLElement | null
    if (!button || !scroller) return
    const row = button.getBoundingClientRect()
    const frame = scroller.getBoundingClientRect()
    const header = scroller.querySelector('thead th')?.getBoundingClientRect().height ?? 0
    const top = frame.top + header + 4
    const bottom = frame.top + scroller.clientHeight - 4
    if (row.top < top) scroller.scrollTop -= top - row.top
    else if (row.bottom > bottom) scroller.scrollTop += row.bottom - bottom
  })
}
function selectChampion(name: string) {
  if (selectedChampion.value === name) closeDetail()
  else {
    selectedChampion.value = name
    nextTick(() => {
      const detail = detailElement.value
      const workspace = detail?.parentElement
      if (!detail || !workspace || typeof getComputedStyle === 'undefined') return
      detail.scrollTop = 0
      if (getComputedStyle(workspace).gridTemplateColumns.trim().split(/\s+/).length === 1) {
        detail.focus({ preventScroll: true })
      }
    })
  }
}
const league = useLeagueClientStore(),
  extra = useExtraAssetsStore(),
  resources = useAkariResourceProvider()
const role = ref('all')
type SortKey = 'champion' | 'tier' | 'winRate' | 'pickRate' | 'games'
const sort = ref<{ key: SortKey; direction: 'ascending' | 'descending' } | null>({
  key: 'tier',
  direction: 'ascending'
})
const { match } = useChampionNameMatch()
const {
  inputValue: filterInput,
  committedValue: filterText,
  handleUpdateValue: handleFilterUpdate,
  handleCompositionStart: handleFilterCompositionStart,
  handleCompositionEnd: handleFilterCompositionEnd
} = useCompositionAwareInput()
const championName = (row: LocalTierRow) =>
  row.championId ? resources.champions.name(row.championId) || row.champion : row.champion
const columns = [
  { key: 'champion', label: 'tierChampion', width: '196px' },
  { key: 'tier', label: 'tierLocalColumn', width: '112px' },
  { key: 'winRate', label: 'tierWinRate', width: '100px' },
  { key: 'pickRate', label: 'tierPickRate', width: '100px' },
  { key: 'games', label: 'tierGames', width: '68px' }
] as const
function cycleSort(key: SortKey) {
  const first = key === 'champion' || key === 'tier' ? 'ascending' : 'descending'
  sort.value =
    sort.value?.key !== key
      ? { key, direction: first }
      : sort.value.direction === first
        ? { key, direction: first === 'ascending' ? 'descending' : 'ascending' }
        : null
}
const sortLabel = (column: (typeof columns)[number]) =>
  uiText('tierSortHeader', {
    column: uiText(column.label),
    order: uiText(
      sort.value?.key === column.key
        ? sort.value.direction === 'ascending'
          ? 'tierAscending'
          : 'tierDescending'
        : 'tierDefault'
    )
  })
const roleOptions = computed(() => [
  { value: 'all', label: uiText('versionTrendAllRoles') },
  ...['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'].map((value, index) => ({
    value,
    label: uiText(
      (['tierTop', 'tierJungle', 'tierMiddle', 'tierBottom', 'tierSupport'] as const)[index]
    )
  }))
])
function selectRole(value: string | number) {
  if (roleOptions.value.some((option) => option.value === value)) role.value = String(value)
}
const roleLabel = (value: string) =>
  roleOptions.value.find((option) => option.value === value)?.label ?? value
const normalize = (name: string) => name.toLowerCase().replace(/[^a-z0-9\p{L}]/gu, '')
const championIds = computed(() => {
  const index = new Map<string, number>()
  for (const [, hero] of modernChampionEntries(extra.heroListMap)) {
    for (const name of [hero.alias, hero.name, hero.title])
      if (name) index.set(normalize(name), Number(hero.heroId))
  }
  for (const [, hero] of modernChampionEntries(league.gameData.champions)) {
    for (const name of [hero.alias, hero.name]) if (name) index.set(normalize(name), hero.id)
  }
  return index
})
const result = computed(() =>
  aggregateChampionTiers(
    games.value,
    role.value,
    (name) => championIds.value.get(normalize(name)) ?? null
  )
)
const percent = (value: number | null) => formatMetric(value, 'pct')

const eligibleRows = computed(() =>
  result.value.rows.filter((row) => row.games >= LOCAL_TIER_MIN_GAMES)
)
const sortedRows = computed(() => {
  const query = filterText.value.trim()
  // Stable ties retain domain order; unavailable values remain last in either direction.
  return eligibleRows.value
    .filter(
      (row) =>
        !query ||
        match(query, championName(row), row.championId ?? undefined) ||
        (normalize(row.champion).includes(normalize(query)) && normalize(query).length > 0)
    )
    .toSorted((a, b) => {
      if (!sort.value) return 0
      const { key, direction } = sort.value,
        sign = direction === 'ascending' ? 1 : -1
      if (key === 'champion') return sign * championName(a).localeCompare(championName(b))
      if (a[key] === null) return b[key] === null ? 0 : 1
      if (b[key] === null) return -1
      return sign * (a[key]! - b[key]!)
    })
})
const selectedRow = computed(
  () => sortedRows.value.find((row) => row.key === selectedChampion.value) ?? null
)
const selectedMembers = computed(() =>
  selectedRow.value
    ? aggregateChampionMembers(
        games.value,
        selectedRow.value.champion,
        selectedRow.value.role,
        store.settings?.members ?? []
      )
    : []
)
const selectedDetail = computed(() =>
  selectedRow.value
    ? aggregateChampionDetail(games.value, selectedRow.value.champion, selectedRow.value.role)
    : null
)
const championIdOf = (name: string) => championIds.value.get(normalize(name)) ?? null
const championLabel = (name: string) => {
  const id = championIdOf(name)
  return (id && resources.champions.name(id)) || name
}
// The detail's metrics are catalog ids: one name, i (with the unit) and format.
const metricValue = (key: ChampionDetailMetric, value: number | null) =>
  formatMetricValue(key, value)
// Round before signing so floating-point noise never reads as "−0" or "−0.0".
const signedText = (value: number, digits: number) => {
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits
  return formatSigned(rounded === 0 ? 0 : rounded, digits)
}
// Signed laning differences keep the shared edge/deficit tones; other values stay neutral.
const tone = (value: number | null) =>
  value === null || value === 0 ? '' : value > 0 ? 'ma-positive' : 'ma-negative'
/**
 * The difference from the role, written as the metric's own differences are (design-spec §4.7):
 * rates in percentage points with 1 decimal, gold whole, other values 2 decimals.
 */
function differenceText(key: ChampionDetailMetric, left: number | null, right: number | null) {
  if (left === null || right === null) return '—'
  const format = metricById(key)?.format
  const difference = left - right
  // No unit suffix: percentage points are named in the column help, other units in each metric's.
  if (format === 'goldDiff') return formatMetric(difference, 'goldDiff')
  if (format === 'pct') return signedText(difference * 100, 1)
  return signedText(difference, Math.abs(difference) >= 100 ? 0 : 2)
}
function metricRows(keys: readonly ChampionDetailMetric[]) {
  const detail = selectedDetail.value
  if (!detail) return []
  return keys.map((key) => {
    const summary = detail.metrics[key]
    const baseline = detail.baseline[key].value
    return {
      key,
      label: metricName(key),
      description: metricHelp(key),
      value:
        key === 'fbRate' && summary.value !== null
          ? uiText('tierEventRate', {
              rate: metricValue(key, summary.value),
              events: summary.events,
              games: summary.validGames
            })
          : metricValue(key, summary.value),
      tone: metricSigned(key) ? tone(summary.value) : '',
      compare: differenceText(key, summary.value, baseline)
    }
  })
}
// One table, one "vs role" header: core metrics followed by the 15-minute laning rows.
const coreMetrics = computed(() =>
  metricRows([...CHAMPION_DETAIL_CORE_METRICS, ...CHAMPION_DETAIL_EARLY_METRICS])
)
const splitRows = computed(() => {
  const detail = selectedDetail.value
  if (!detail) return []
  const row = (
    key: string,
    label: string,
    group: { games: number; wins: number },
    className = '',
    barClass = ''
  ) => ({
    key,
    label,
    className,
    barClass,
    rate: group.games ? group.wins / group.games : null,
    // Only the rate inside the phrase takes the win-rate colour.
    parts: group.games
      ? rateSegments(
          (rate) => uiText('tierSplitRate', { rate, wins: group.wins, games: group.games }),
          percent(group.wins / group.games)
        )
      : null,
    text: group.games ? '' : uiText('tierSplitNone')
  })
  return [
    ...detail.sides.map((side) =>
      row(
        side.side,
        uiText(side.side === 'Blue' ? 'synergyBlue' : 'synergyRed'),
        side,
        side.side === 'Blue' ? 'ma-blue' : 'ma-red',
        side.side === 'Blue' ? 'blue' : 'red'
      )
    ),
    ...detail.patches.map((patch) =>
      row(
        `patch:${patch.patch ?? ''}`,
        patch.patch ? uiText('tierPatch', { patch: patch.patch }) : uiText('tierPatchUnknown'),
        patch
      )
    )
  ]
})
const detailRecord = computed(() => {
  const detail = selectedDetail.value
  if (!detail) return { before: '', value: '', after: '' }
  return rateSegments(
    (rate) =>
      uiText('tierDetailRecord', {
        wins: detail.wins,
        losses: detail.games - detail.wins,
        rate,
        interval: intervalText(detail.wins, detail.games)
      }),
    percent(detail.wins / detail.games)
  )
})
const teammateRecord = (mate: { games: number; wins: number }) =>
  rateSegments(
    (rate) => uiText('tierTeammateRecord', { games: mate.games, wins: mate.wins, rate }),
    percent(mate.wins / mate.games)
  )
const recentGames = computed(() => selectedDetail.value?.recent.slice(0, RECENT_LIMIT) ?? [])
// Same route as other evidence: the match list locates and expands the match at full width.
const openMatch = (gameId: number) => {
  if (!selectedRow.value) return
  store.navigateToMatch(
    gameId,
    uiText('tierRecentSource', { champion: championName(selectedRow.value) })
  )
}
const kdaText = (game: ChampionRecentGame) =>
  [game.kills, game.deaths, game.assists].some((value) => value === null)
    ? '—'
    : `${game.kills}/${game.deaths}/${game.assists}`
const intervalText = (wins: number, total: number) => {
  const interval = wilsonInterval(wins, total)
  return interval
    ? `${formatMetric(interval.low, 'pct')}–${formatMetric(interval.high, 'pct')}`
    : '—'
}
// A selection that left the results is cleared silently (design-spec §5).
watch(sortedRows, (rows) => {
  if (selectedChampion.value && !rows.some((row) => row.key === selectedChampion.value))
    selectedChampion.value = null
})
</script>
<style scoped>
.member-analysis-page .champion-tier {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
  gap: 4px;
  /* Narrow page width: 584px table + 24px gap + the detail column. */
  container: champion-tier / inline-size;
}
.tier-context {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  align-items: baseline;
}
.tier-role-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
.tier-role-label :deep(.n-icon) {
  flex: none;
  font-size: var(--ma-lane-icon-size);
}
/* Keep the full switch height inside the column; it scrolls sideways when narrow. */
.tier-list > .tier-role-switch {
  flex: none;
}
.tier-lookup {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 4px;
}
.tier-table-scroll {
  min-width: 0;
  max-width: 100%;
  overflow: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  flex: 1 1 0;
  min-height: 0;
  overscroll-behavior: contain;
  /* Columns measure this box (inside the scrollbar gutter) to share any extra width. */
  container: tier-table / inline-size;
}
.tier-table {
  width: 576px;
  min-width: 576px;
  table-layout: fixed;
  border-collapse: collapse;
  font-size: 14px;
  text-align: left;
  background: var(--la-color-bg-primary);
}
/* Each column is its listed width (196 + 112 + 100 + 100 + 68 = 576) plus an equal fifth of any
   extra width of the table box (user decision 2026-12-17). Two columns side by side leave no
   extra; below 576 there is none either and the table scrolls sideways in its box. */
.tier-table col {
  width: calc(var(--tier-column) + max(0px, (100cqw - 576px) / 5));
}
.tier-table th,
.tier-table td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--ma-grid);
  vertical-align: middle;
}
.tier-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  /* Opaque only so scrolled rows never show through: exactly the page colour, no strip. */
  background: var(--la-color-bg-primary);
}
.tier-table td {
  text-align: right;
  padding-right: 26px;
}
.tier-table .tier-level {
  text-align: center;
  padding-inline: 8px;
}
.tier-table tbody tr:hover {
  background: var(--ma-hover);
}
/* The frozen hero cell keeps its opaque fill and takes the hover layer on top. */
.tier-table tbody tr:hover > :first-child {
  background-image: linear-gradient(var(--ma-hover), var(--ma-hover));
}
.tier-table tr > :first-child {
  position: sticky;
  left: 0;
  background: var(--la-color-bg-primary);
  z-index: 1;
}
.tier-table thead tr > :first-child {
  background: var(--la-color-bg-primary);
  z-index: 3;
}
/* Match hero-pool header buttons: native semantics, ↕/↑/↓, inherited type and theme focus. */
.tier-sort-trigger {
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 12px;
  align-items: center;
  align-content: center;
  column-gap: 6px;
  min-height: 32px;
  color: inherit;
  font: inherit;
  line-height: 1.5;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  text-align: right;
  width: 100%;
  white-space: nowrap;
}
.tier-table th:first-child .tier-sort-trigger {
  grid-template-columns: max-content 12px;
  justify-content: flex-start;
  text-align: left;
  /* Line the label up with the champion name after the row avatar and its 8px gap. */
  padding-left: calc(var(--ma-champion-size-row) + 8px);
}
.tier-table th:nth-child(2) .tier-sort-trigger {
  grid-template-columns: 12px minmax(0, 1fr) 12px;
  text-align: center;
}
.tier-table th:nth-child(2) .tier-sort-trigger::before {
  content: '';
}
.tier-sort-mark {
  flex: none;
  width: 12px;
  text-align: center;
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
.tier-sort-trigger:focus-visible,
.tier-table-scroll:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.tier-champion {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tier-icon {
  width: var(--ma-champion-size-row);
  height: var(--ma-champion-size-row);
  flex: none;
}
.tier-champion-name {
  overflow-wrap: anywhere;
}
.tier-statistic {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.tier-value {
  font-weight: 600;
}
.tier-workspace {
  flex: 1 1 0;
  min-height: 0;
  height: 100%;
  display: grid;
  /* Reserve 8px for the native vertical scrollbar beside the table. */
  grid-template-columns: 584px minmax(0, 1fr);
  align-items: stretch;
  gap: 24px;
  min-width: 0;
}
.tier-list {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 4px;
}
.tier-detail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding-right: 8px;
  background: var(--la-color-bg-primary);
  min-width: 0;
  padding-left: 16px;
  border-left: 1px solid var(--ma-grid-strong);
}
.tier-detail:focus-visible {
  outline: 2px solid var(--la-color-text-primary);
  outline-offset: 4px;
}
.tier-detail > * {
  flex-shrink: 0;
}
.tier-detail-heading {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--la-color-bg-primary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 34px;
}
.tier-detail-heading h3 {
  margin: 0;
}
.tier-section-title {
  margin: 16px 0 0;
}
.tier-detail-hero {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.tier-detail-hero .tier-icon {
  width: var(--ma-champion-size-tile);
  height: var(--ma-champion-size-tile);
}
.tier-detail-hero strong {
  overflow-wrap: anywhere;
  font-size: 14px;
  font-weight: 500;
}
/* The context line under the hero is secondary (12); a section's empty message stays 14. */
.tier-detail-context {
  color: var(--ma-muted);
  font-size: 12px;
  line-height: 1.5;
  margin-top: 12px;
}
.tier-detail-section > .tier-detail-context {
  font-size: 14px;
}
.tier-member-table {
  width: 100%;
  table-layout: fixed;
  /* The pinned header moves (useStickyTableHeader); cells own their borders. */
  border-collapse: separate;
  border-spacing: 0;
  margin-top: 12px;
  font-size: 14px;
}
/* Tables with a member column keep it 168 at every pane width (design-spec §3.4); the other
   columns share the rest by their content. */
.tier-member-table:not(.tier-core-table) {
  table-layout: auto;
}
/* While the pane scrolls, each table's header stays under the pane title until the table ends. */
.tier-member-table thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background: var(--la-color-bg-primary);
}
.tier-member-table th,
.tier-member-table td {
  padding: 8px 4px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: right;
  vertical-align: middle;
  overflow-wrap: anywhere;
}
.tier-member-table th:first-child {
  text-align: left;
}
/* Header 40, rows 48 (design-spec §3.4). */
.tier-member-table thead th {
  box-sizing: border-box;
  height: 40px;
  padding-block: 0;
}
.tier-member-table tbody > tr > * {
  box-sizing: border-box;
  height: 48px;
  padding-block: 0;
}
.tier-member-table .tier-player-id {
  font-weight: 600;
}
.tier-detail-record {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.tier-detail-section {
  margin-top: 8px;
  padding-bottom: 4px;
}
.tier-core-table :deep(.metric-help:focus-visible),
.tier-recent-open:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.tier-core-table tbody th {
  line-height: 1.5;
}
.tier-core-value {
  font-weight: 600;
}
.tier-member-table .tier-core-compare {
  color: var(--ma-muted);
}
.tier-metric-note {
  display: block;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
  color: var(--ma-muted);
}
.tier-member-table td,
.tier-member-table tbody th {
  font-variant-numeric: tabular-nums;
}
.tier-core-table thead th,
.tier-recent-table thead th {
  vertical-align: bottom;
}
/* The help button keeps its 32px target; centre the row so its label lines up. */
.tier-core-table thead th {
  vertical-align: middle;
}
.tier-splits,
.tier-teammates {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
}
.tier-splits li {
  display: grid;
  grid-template-columns: minmax(72px, max-content) minmax(48px, 1fr) max-content;
  align-items: center;
  gap: 12px;
  padding: 6px 0;
  border-bottom: 1px solid var(--ma-grid);
  font-size: 14px;
  line-height: 1.5;
}
.tier-split-value {
  font-size: 14px;
  white-space: nowrap;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.tier-teammates li {
  display: grid;
  grid-template-columns: var(--ma-champion-size-row) minmax(0, 1fr) max-content;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px solid var(--ma-grid);
  font-size: 14px;
  line-height: 1.5;
}
.tier-mini-icon {
  width: var(--ma-champion-size-row);
  height: var(--ma-champion-size-row);
}
.tier-teammate-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.tier-recent-table tbody th {
  font-weight: 400;
}
.tier-member-table .tier-recent-player {
  text-align: left;
}
.tier-recent-open {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  box-sizing: border-box;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: left;
  cursor: pointer;
}
.tier-recent-open:hover > span {
  text-decoration: underline;
}
.tier-recent-open small {
  font-size: 12px;
}
.tier-table tbody tr {
  cursor: pointer;
}
.tier-table tbody tr.tier-selected,
.tier-table tbody tr.tier-selected > :first-child {
  background: var(--ma-selected);
}
.tier-champion-button {
  width: 100%;
  box-sizing: border-box;
  border: 0;
  padding: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.tier-champion-button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
/* Stacked (user decision 2026-12-17, design-spec §8 英雄 Tier): search, table and detail fill the
   content width; the role switch keeps its own width. The extra table width is shared evenly by
   the columns (see .tier-table col); numbers stay right-aligned, Tier centred. */
@container champion-tier (max-width:1058px) {
  .tier-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
  .tier-list,
  .tier-detail {
    width: 100%;
  }
  .tier-list > .tier-role-switch {
    align-self: flex-start;
    max-width: 100%;
  }
  .tier-table {
    width: 100%;
  }
  /* One divider above; the 28 title row starts 12 below it, so the title sits 16 below
     (design-spec §5 详情区). */
  .tier-detail {
    display: none;
    box-sizing: border-box;
    padding-top: 12px;
    padding-left: 0;
    border-top: 1px solid var(--ma-grid-strong);
    border-left: 0;
  }
  .tier-detail-heading {
    min-height: 28px;
  }
  .tier-table-scroll {
    overflow-x: auto;
  }
  .tier-workspace.has-selection .tier-list {
    display: none;
  }
  .tier-workspace.has-selection .tier-detail {
    display: flex;
  }
}
</style>
