<template>
  <section ref="root" class="ma-panel fight-overview" :aria-label="t('title')">
    <MemberAnalysisEmpty v-if="supported === false" :text="t('unsupported')" />
    <MemberAnalysisLoading v-else-if="supported === undefined" page />
    <template v-else>
      <div class="fight-toolbar">
        <MemberAnalysisSegments
          :model-value="filters.group"
          :options="groupOptions"
          :slot-width="112"
          :ariaLabel="t('group')"
          @update:model-value="setGroup"
        />
        <div class="fight-summary">
          <span v-if="waveSummary" class="fight-coverage">
            <strong>{{ waveSummary }}</strong>
          </span>
          <span v-if="coverage.pending">
            {{ t('pending', { count: integer(coverage.pending) })
            }}<template v-if="scanPaused"> · {{ t('paused') }}</template>
          </span>
          <NButton
            v-if="scanPaused && coverage.pending"
            size="small"
            secondary
            @click="emit('resume')"
          >
            {{ t('resume') }}
          </NButton>
          <!-- Matches that failed to read are left out without a prompt (design-spec §4.6); the
               failed state below keeps 「重试」 when nothing could be read. -->
          <!-- Detection diagnostics are a development view (design-spec §2). -->
          <NButton
            v-if="devMode"
            ref="debugButton"
            secondary
            :aria-expanded="!!debugOpen"
            @click="emit('toggle-debug')"
          >
            {{ t(debugOpen ? 'closeDebug' : 'openDebug') }}
          </NButton>
        </div>
        <span class="fight-sr" role="status">{{ coverage.pending ? '' : waveSummary }}</span>
      </div>

      <div class="fight-card">
        <header class="fight-card-head">
          <div class="fight-filters" role="group" :aria-label="t('filters')">
            <label class="fight-field">
              <span>{{ t('member') }}</span>
              <NSelect
                size="small"
                class="fight-member"
                :value="filters.member"
                :options="members"
                :consistent-menu-width="false"
                :aria-label="t('member')"
                @update:value="setMember"
              />
            </label>
            <label class="fight-field">
              <span>{{ t('role') }}</span>
              <NSelect
                size="small"
                class="fight-role"
                :value="filters.role"
                :options="roles"
                :consistent-menu-width="false"
                :render-label="renderRoleSelectLabel"
                :render-tag="renderRoleSelectTag"
                :aria-label="t('role')"
                @update:value="setRole"
              />
            </label>
            <label v-if="filters.member !== 'all'" class="fight-field">
              <span>{{ t('scope') }}</span>
              <NSelect
                size="small"
                class="fight-scope"
                :value="filters.scope"
                :options="scopes"
                :consistent-menu-width="false"
                :aria-label="t('scope')"
                @update:value="setScope"
              />
            </label>
          </div>
        </header>

        <MemberAnalysisEmpty
          v-if="!coverage.total"
          :text="t('emptyMatches')"
          :action="uiText('resetFilterConditions')"
          @action="emit('clear-filters')"
        />
        <MemberAnalysisLoading v-else-if="emptyState === 'loading'" :page="!debugOpen" />
        <MemberAnalysisAlert
          v-else-if="emptyState === 'failed'"
          :title="t('failed')"
          @retry="emit('retry')"
        />
        <MemberAnalysisEmpty v-else-if="emptyState" :text="t(emptyState)" />
        <template v-else>
          <div
            ref="tableWrap"
            class="fight-table-wrap"
            role="region"
            tabindex="0"
            :aria-label="t('scroll')"
          >
            <table
              class="fight-table"
              data-pinned-header
              :aria-label="t('table')"
              :style="{
                minWidth: `${tableMinWidth}px`,
                width: `${tableWidth}px`,
                '--fight-group-width': `${frozen.group}px`
              }"
            >
              <colgroup>
                <col :style="{ width: `${frozen.group}px` }" />
                <col :style="{ width: `${frozen.sample}px` }" />
                <col
                  v-for="column in metricColumns"
                  :key="column.key"
                  :style="{ width: `${columnWidth(column.min)}px` }"
                />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" class="fight-group-col" :aria-sort="ariaSort(['label'])">
                    <button
                      type="button"
                      class="fight-sort"
                      :aria-label="sortLabel('label', groupHead)"
                      @click="toggleSort('label')"
                    >
                      <span>{{ groupHead }}</span
                      ><span class="fight-sort-arrow" aria-hidden="true">{{
                        sortArrow('label')
                      }}</span>
                    </button>
                  </th>
                  <th scope="col" class="fight-sample-col" :aria-sort="ariaSort(['games'])">
                    <button
                      type="button"
                      class="fight-sort"
                      :aria-label="sortLabel('games', t('sample'))"
                      @click="toggleSort('games')"
                    >
                      <span>{{ t('sample') }}</span
                      ><span class="fight-sort-arrow" aria-hidden="true">{{
                        sortArrow('games')
                      }}</span>
                    </button>
                  </th>
                  <th scope="col" :aria-sort="ariaSort(['wavesPerGame'])">
                    <div class="fight-head-line">
                      <button
                        type="button"
                        class="fight-sort"
                        :aria-label="sortLabel('wavesPerGame', metricName('fightWavesPerGame'))"
                        @click="toggleSort('wavesPerGame')"
                      >
                        <span>{{ metricName('fightWavesPerGame') }}</span
                        ><span class="fight-sort-arrow" aria-hidden="true">{{
                          sortArrow('wavesPerGame')
                        }}</span>
                      </button>
                      <MetricHelp
                        :label="metricName('fightWavesPerGame')"
                        :definition="metricHelp('fightWavesPerGame')"
                        icon-only
                      />
                    </div>
                    <div class="fight-axis fight-axis--frequency" aria-hidden="true">
                      <span>{{ integer(0) }}</span
                      ><span>{{ integer(frequencyMax) }}</span>
                    </div>
                  </th>
                  <th scope="col" :aria-sort="ariaSort(['averageKillDiff'])">
                    <div class="fight-head-line">
                      <button
                        type="button"
                        class="fight-sort"
                        :aria-label="
                          sortLabel('averageKillDiff', metricName('fightAverageKillDiff'))
                        "
                        @click="toggleSort('averageKillDiff')"
                      >
                        <span>{{ metricName('fightAverageKillDiff') }}</span
                        ><span class="fight-sort-arrow" aria-hidden="true">{{
                          sortArrow('averageKillDiff')
                        }}</span>
                      </button>
                      <MetricHelp
                        :label="metricName('fightAverageKillDiff')"
                        :definition="metricHelp('fightAverageKillDiff')"
                        icon-only
                      />
                    </div>
                    <div class="fight-axis fight-axis--diff" aria-hidden="true">
                      <span>{{ signed(-killDiffMax) }}</span
                      ><span>{{ integer(0) }}</span
                      ><span>{{ signed(killDiffMax) }}</span>
                    </div>
                  </th>
                  <th scope="col" :aria-sort="ariaSort(['ahead', 'even', 'behind'])">
                    <div class="fight-head-line">
                      <span class="fight-head-title">{{ t('exchange') }}</span>
                      <span class="fight-sort-arrow" aria-hidden="true">{{
                        groupArrow(['ahead', 'even', 'behind'])
                      }}</span>
                      <MetricHelp
                        :label="t('exchange')"
                        :definition="t('exchangeHelp')"
                        icon-only
                      />
                    </div>
                    <div class="fight-legend" role="group" :aria-label="t('exchange')">
                      <template v-for="item in exchangeLegend" :key="item.key">
                        <button
                          v-if="item.sort"
                          type="button"
                          class="fight-legend-item"
                          :aria-pressed="currentSort?.key === item.sort"
                          :aria-label="
                            sortLabel(
                              item.sort,
                              t('segmentTitle', { title: t('exchange'), segment: t(item.label) })
                            )
                          "
                          @click="toggleSort(item.sort)"
                        >
                          <i :class="`fight-swatch--${item.key}`" aria-hidden="true" />{{
                            t(item.label)
                          }}
                        </button>
                        <span v-else class="fight-legend-item"
                          ><i :class="`fight-swatch--${item.key}`" aria-hidden="true" />{{
                            t(item.label)
                          }}</span
                        >
                      </template>
                    </div>
                  </th>
                  <th scope="col" :aria-sort="ariaSort(['own', 'enemy'])">
                    <div class="fight-head-line">
                      <span class="fight-head-title">{{ t('resource') }}</span>
                      <span class="fight-sort-arrow" aria-hidden="true">{{
                        groupArrow(['own', 'enemy'])
                      }}</span>
                      <MetricHelp
                        :label="t('resource')"
                        :definition="t('resourceHelp')"
                        icon-only
                      />
                      <NSelect
                        size="small"
                        class="fight-resource-filter"
                        :value="filters.resource"
                        :options="resources"
                        :consistent-menu-width="false"
                        :aria-label="t('resourceFilter')"
                        @update:value="setResource"
                      />
                    </div>
                    <div class="fight-legend" role="group" :aria-label="t('resource')">
                      <template v-for="item in resourceLegend" :key="item.key">
                        <button
                          v-if="item.sort"
                          type="button"
                          class="fight-legend-item"
                          :aria-pressed="currentSort?.key === item.sort"
                          :aria-label="
                            sortLabel(
                              item.sort,
                              t('segmentTitle', { title: t('resource'), segment: t(item.label) })
                            )
                          "
                          @click="toggleSort(item.sort)"
                        >
                          <i :class="`fight-swatch--${item.key}`" aria-hidden="true" />{{
                            t(item.label)
                          }}
                        </button>
                        <span v-else class="fight-legend-item"
                          ><i :class="`fight-swatch--${item.key}`" aria-hidden="true" />{{
                            t(item.label)
                          }}</span
                        >
                      </template>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="{ row, label } in sortedItems"
                  :key="row.key"
                  class="fight-row"
                  :class="{ 'is-selected': selectedKey === row.key }"
                  @click="onRowClick(row.key, $event)"
                >
                  <th
                    scope="row"
                    class="fight-group-cell"
                    :class="{ 'is-player': filters.group === 'member' }"
                  >
                    <button
                      :ref="(el) => setTrigger(row.key, el)"
                      type="button"
                      class="fight-row-trigger"
                      :aria-expanded="selectedKey === row.key"
                      aria-controls="teamfight-details"
                      :aria-label="t(selectedKey === row.key ? 'closeRow' : 'openRow', { label })"
                      @click.stop="toggle(row.key, $event)"
                    >
                      <NIcon
                        class="fight-chevron"
                        :component="ChevronRightRound"
                        :size="16"
                        aria-hidden="true"
                      />
                      <ChampionIcon
                        v-if="filters.group === 'champion'"
                        :champion-id="championId(row.label) ?? -1"
                        class="fight-champion-icon"
                        aria-hidden="true"
                      />
                      <PositionIcon
                        v-else-if="filters.group === 'role' && Object.hasOwn(roleCopy, row.label)"
                        :position="row.label"
                        class="fight-role-icon"
                        aria-hidden="true"
                      />
                      <svg
                        v-else-if="filters.group === 'zone'"
                        class="fight-zone-icon"
                        viewBox="0 0 16 16"
                        aria-hidden="true"
                      >
                        <rect x="0.75" y="0.75" width="14.5" height="14.5" rx="2" />
                        <polygon v-if="row.label === 'top-side'" points="1,1 12,1 1,12" />
                        <polygon
                          v-else-if="row.label === 'mid'"
                          points="11,1 15,1 15,5 5,15 1,15 1,11"
                        />
                        <polygon v-else-if="row.label === 'bottom-side'" points="15,5 15,15 5,15" />
                        <text v-else x="8" y="11.5" text-anchor="middle">?</text>
                      </svg>
                      <!-- A member row reads like every table's member cell (design-spec §3.4). -->
                      <MemberTableIdentity
                        v-if="filters.group === 'member'"
                        :player="row.label"
                        :name="label"
                      />
                      <span v-else class="fight-row-label">{{ label }}</span>
                    </button>
                  </th>
                  <td class="fight-sample-cell">
                    <strong>{{ t('sampleGames', { count: integer(row.readyGames) }) }}</strong>
                    <small>{{
                      row.denominatorGames || row.waves
                        ? t('sampleWaves', { count: integer(row.waves) })
                        : t('missing')
                    }}</small>
                  </td>
                  <td>
                    <div v-if="row.wavesPerGame !== null" class="fight-metric">
                      <span class="fight-track fight-track--frequency" aria-hidden="true">
                        <span
                          class="fight-fill fight-fill--frequency"
                          :style="{ width: `${(row.wavesPerGame / frequencyMax) * 100}%` }"
                        />
                      </span>
                      <strong class="fight-value">{{
                        formatMetricValue('fightWavesPerGame', row.wavesPerGame)
                      }}</strong>
                    </div>
                    <template v-else>{{ t('missing') }}</template>
                  </td>
                  <td>
                    <div class="fight-metric">
                      <span class="fight-track fight-track--diff" aria-hidden="true">
                        <span class="fight-zero" />
                        <span
                          v-if="tone(row.averageKillDiff)"
                          class="fight-fill"
                          :class="row.averageKillDiff! > 0 ? 'is-positive' : 'is-negative'"
                          :style="{
                            width: `${Math.min(1, Math.abs(row.averageKillDiff!) / killDiffMax) * 50}%`
                          }"
                        />
                      </span>
                      <strong class="fight-value" :class="tone(row.averageKillDiff)">{{
                        formatMetricValue('fightAverageKillDiff', row.averageKillDiff)
                      }}</strong>
                    </div>
                  </td>
                  <td>
                    <template v-if="row.waves">
                      <div class="fight-stack-label">
                        <span aria-hidden="true">{{
                          t('exchangeCounts', exchangeCounts(row))
                        }}</span>
                        <span class="fight-sr">{{ t('exchangeLabel', exchangeCounts(row)) }}</span>
                      </div>
                      <div class="fight-stack" aria-hidden="true">
                        <span
                          v-for="segment in segments(row, exchangeKeys)"
                          :key="segment.key"
                          :class="`fight-swatch--${segment.key}`"
                          :style="{ width: `${segment.width}%` }"
                        />
                      </div>
                    </template>
                    <template v-else>{{ t('missing') }}</template>
                  </td>
                  <td>
                    <template v-if="row.waves">
                      <div class="fight-stack-label">
                        <span aria-hidden="true">{{
                          t('resourceOwn', { count: integer(resourceTotal(row.ownResources)) })
                        }}</span>
                        <small aria-hidden="true"
                          >{{ t('resourceNone', { count: integer(row.noResource) })
                          }}<template v-if="row.unknownResource">
                            · {{ t('resourceUnknown', { count: integer(row.unknownResource) }) }}
                          </template></small
                        >
                        <span aria-hidden="true">{{
                          t('resourceEnemy', { count: integer(resourceTotal(row.enemyResources)) })
                        }}</span>
                        <span class="fight-sr">{{ resourceLabel(row) }}</span>
                      </div>
                      <div class="fight-stack" aria-hidden="true">
                        <span
                          v-for="segment in segments(row, resourceKeys)"
                          :key="segment.key"
                          :class="`fight-swatch--${segment.key}`"
                          :style="{ width: `${segment.width}%` }"
                        />
                      </div>
                      <div class="fight-resource-icons">
                        <div v-for="side in resourceSides" :key="side.key">
                          <span
                            v-for="kind in nonzeroKinds(row[side.key])"
                            :key="kind"
                            class="fight-resource"
                            :data-resource="kind"
                            :title="resourceCountLabel(side.label, kind, row[side.key][kind]!)"
                          >
                            <component
                              :is="resourceIcons[kind]"
                              v-if="resourceIcons[kind]"
                              aria-hidden="true"
                            />
                            <span v-else class="fight-resource-symbol" aria-hidden="true">{{
                              resourceSymbol(kind)
                            }}</span>
                            <b aria-hidden="true">{{ integer(row[side.key][kind]!) }}</b>
                            <span class="fight-sr">{{
                              resourceCountLabel(side.label, kind, row[side.key][kind]!)
                            }}</span>
                          </span>
                        </div>
                      </div>
                    </template>
                    <template v-else>{{ t('missing') }}</template>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <TeamfightRowDetails
            v-if="selected"
            id="teamfight-details"
            :ref="setDetails"
            :key="selected.row.key"
            :row="selected.row"
            :label="selected.label"
            :resource="filters.resource"
            :diagnostics-supported="!!diagnosticsSupported && !!readDiagnostics"
            :read-diagnostics="readDiagnostics"
            @close="closeDetails"
            @open-match="emit('open-match', $event)"
          />
        </template>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import {
  TEAMFIGHT_OVERVIEW_RESOURCE_KINDS,
  type TeamfightDiagnostics
} from '@shared/shards/member-analysis/teamfight'
import { ChevronRightRound } from '@vicons/material'
import { NButton, NIcon, NSelect } from 'naive-ui'
import {
  type ComponentPublicInstance,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch
} from 'vue'

import MetricHelp from '../MetricHelp.vue'
import { formatMetricValue, metricHelp, metricName } from '../metrics'
import MemberTableIdentity from '../MemberTableIdentity.vue'
import { isIdentifiedChampion } from '../champion-pools'
import MemberAnalysisSegments from '../components/MemberAnalysisSegments.vue'
import MemberAnalysisAlert from '../components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../components/MemberAnalysisLoading.vue'
import { modernChampionEntries } from '../modern-champion-resources'
import { type RoleTableSort, nextRoleTableSort, sortAnalysisTableRows } from '../role-table-sort'
import { renderRoleSelectLabel, renderRoleSelectTag } from '../role-select-label'
import { uiText } from '../ui-text'
import { useStickyTableHeader } from '../useStickyTableHeader'
import { fitTableColumns } from '../table-columns'
import TeamfightRowDetails from './TeamfightRowDetails.vue'
import { overviewText as t } from './overview-copy'
import {
  integer,
  resourceCopy,
  resourceIcons,
  resourceKinds,
  resourceSymbol,
  roleCopy,
  signed,
  timeCopy,
  tone,
  zoneCopy
} from './overview-display'
import {
  type TeamfightOverviewFilters,
  type TeamfightOverviewResourceCountKind,
  type TeamfightOverviewRow,
  availableTeamfightGroups,
  type buildTeamfightOverview,
  defaultTeamfightGroup,
  teamfightResourceTotal as resourceTotal,
  teamfightRowShares
} from './overview-domain'

type Model = ReturnType<typeof buildTeamfightOverview>
type Row = TeamfightOverviewRow
type Filters = TeamfightOverviewFilters
type Group = Filters['group']
type TextKey = Parameters<typeof t>[0]
type SortKey =
  | 'label'
  | 'games'
  | 'wavesPerGame'
  | 'averageKillDiff'
  | 'ahead'
  | 'even'
  | 'behind'
  | 'own'
  | 'enemy'

const props = defineProps<{
  filters: Filters
  model: Model
  memberOptions: { value: string; label: string }[]
  supported: boolean | undefined
  scanPaused: boolean
  debugOpen?: boolean
  diagnosticsSupported?: boolean
  readDiagnostics?: (gameId: number) => Promise<MemberAnalysisResult<TeamfightDiagnostics>>
}>()
const emit = defineEmits<{
  'update:filters': [value: Filters]
  retry: []
  'clear-filters': []
  resume: []
  'toggle-debug': []
  'open-match': [gameId: number]
}>()

const gameData = useAkariResourceProvider()
const extraAssets = useExtraAssetsStore()
const leagueClient = useLeagueClientStore()
const canonicalChampion = (name: string) => name.toLowerCase().replace(/[^a-z0-9\p{L}]/gu, '')
const championIds = computed(() => {
  const ids = new Map<string, number>()
  const index = (id: string, ...names: (string | undefined)[]) => {
    for (const name of names) if (name) ids.set(canonicalChampion(name), Number(id))
  }
  for (const [id, hero] of modernChampionEntries(extraAssets.heroListMap))
    index(id, hero.alias, hero.name)
  for (const [id, hero] of modernChampionEntries(leagueClient.gameData.champions))
    index(id, hero.alias, hero.name)
  return ids
})
function championId(label: string) {
  if (!isIdentifiedChampion(label)) return
  const id = championIds.value.get(canonicalChampion(label)) ?? Number(label)
  return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

const groupCopy = {
  time: { control: 'byTime', head: 'groupTime' },
  zone: { control: 'byZone', head: 'groupZone' },
  role: { control: 'byRole', head: 'groupRole' },
  member: { control: 'byMember', head: 'groupMember' },
  champion: { control: 'byChampion', head: 'groupChampion' }
} satisfies Record<Group, { control: TextKey; head: TextKey }>
const groups = computed(() => availableTeamfightGroups(props.filters.member, props.filters.role))
const groupOptions = computed(() =>
  groups.value.map((value) => ({ value, label: t(groupCopy[value].control) }))
)
const groupHead = computed(() => t(groupCopy[props.filters.group].head))
const members = computed(() => [{ value: 'all', label: t('allMembers') }, ...props.memberOptions])
const roles = computed(() => [
  { value: 'all', label: t('allRoles') },
  ...Object.entries(roleCopy).map(([value, label]) => ({ value, label: t(label) }))
])
const scopes = computed(() => [
  { value: 'all', label: t('scopeAll') },
  { value: 'involved', label: t('scopeInvolved') }
])
const resources = computed(() =>
  (['any', ...TEAMFIGHT_OVERVIEW_RESOURCE_KINDS] as const).map((value) => ({
    value,
    label: t(resourceCopy[value])
  }))
)

function update(filters: Filters) {
  // A changed comparison has different rows; its details would describe another sample.
  selectedKey.value = ''
  emit('update:filters', filters)
}
function setAppearance(patch: Partial<Pick<Filters, 'member' | 'role'>>) {
  const filters = { ...props.filters, ...patch }
  if (filters.member === 'all') filters.scope = 'all'
  filters.group = defaultTeamfightGroup(filters.member, filters.role)
  update(filters)
}
function setMember(member: Filters['member']) {
  if (member !== props.filters.member && members.value.some((option) => option.value === member))
    setAppearance({ member })
}
function setRole(role: Filters['role']) {
  if (role !== props.filters.role && roles.value.some((option) => option.value === role))
    setAppearance({ role })
}
function setScope(scope: Filters['scope']) {
  if (props.filters.member !== 'all' && scopes.value.some((option) => option.value === scope))
    update({ ...props.filters, scope })
}
function setGroup(group: string | number) {
  const value = groups.value.find((item) => item === group)
  if (value && value !== props.filters.group) update({ ...props.filters, group: value })
}
function setResource(resource: Filters['resource']) {
  // Resource type changes only the objective columns, so an open row stays open.
  if (resources.value.some((option) => option.value === resource))
    emit('update:filters', { ...props.filters, resource })
}

const devMode = import.meta.env.DEV
const coverage = computed(() => props.model.coverage)
const waveSummary = computed(() =>
  coverage.value.total && coverage.value.ready > coverage.value.identityUnknown
    ? t('waveCount', { count: integer(coverage.value.waves) })
    : ''
)
const emptyState = computed<TextKey | null>(() => {
  if (!coverage.value.ready) {
    if (coverage.value.pending) return props.scanPaused ? 'paused' : 'loading'
    return coverage.value.errors ? 'failed' : 'noTimelines'
  }
  return props.model.rows.length ? null : 'noRows'
})

function rowLabel(label: string) {
  switch (props.filters.group) {
    case 'time':
      return t(timeCopy[label] ?? 'missing')
    case 'zone':
      return t(zoneCopy[label] ?? 'unknownZone')
    case 'role':
      return t(roleCopy[label as keyof typeof roleCopy] ?? 'missing')
    case 'member':
      return props.memberOptions.find((option) => option.value === label)?.label ?? label
    case 'champion': {
      if (!isIdentifiedChampion(label)) return t('unknownChampion')
      const id = championId(label)
      return id === undefined ? label : gameData.champions.name(id)
    }
  }
}

// Sorting: one optional sort per comparison, as in the other member tables.
const sorts = reactive<Partial<Record<Group, RoleTableSort>>>({})
const currentSort = computed(() => sorts[props.filters.group] ?? null)
const items = computed(() =>
  props.model.rows.map((row) => {
    const shares = teamfightRowShares(row)
    return {
      row,
      label: rowLabel(row.label),
      games: row.readyGames,
      wavesPerGame: row.wavesPerGame,
      averageKillDiff: row.averageKillDiff,
      ahead: shares?.ahead ?? null,
      even: shares?.even ?? null,
      behind: shares?.behind ?? null,
      own: shares?.own ?? null,
      enemy: shares?.enemy ?? null
    }
  })
)
const sortedItems = computed(() => sortAnalysisTableRows(items.value, currentSort.value, ['label']))
function toggleSort(key: SortKey) {
  sorts[props.filters.group] = nextRoleTableSort(currentSort.value, key)
}
function sortLabel(key: SortKey, label: string) {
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
const ariaSort = (keys: SortKey[]) =>
  currentSort.value && keys.includes(currentSort.value.key as SortKey)
    ? currentSort.value.direction
    : 'none'
const sortArrow = (key: SortKey) =>
  currentSort.value?.key === key ? (currentSort.value.direction === 'descending' ? '↓' : '↑') : '↕'
const groupArrow = (keys: SortKey[]) =>
  ariaSort(keys) === 'none' ? '' : ariaSort(keys) === 'descending' ? '↓' : '↑'

// One scale per column across rows: frequency from zero, kill difference around zero.
const frequencyMax = computed(() =>
  Math.max(1, Math.ceil(Math.max(0, ...props.model.rows.map((row) => row.wavesPerGame ?? 0))))
)
const killDiffMax = computed(() =>
  Math.max(
    0.5,
    Math.ceil(
      Math.max(0, ...props.model.rows.map((row) => Math.abs(row.averageKillDiff ?? 0))) * 2
    ) / 2
  )
)

type ShareKey =
  'ahead' | 'even' | 'behind' | 'unknownKills' | 'own' | 'none' | 'unknownResource' | 'enemy'
const exchangeKeys = ['ahead', 'even', 'behind', 'unknownKills'] as const
const resourceKeys = ['own', 'none', 'unknownResource', 'enemy'] as const
const exchangeLegend = [
  { key: 'ahead', label: 'legendAhead', sort: 'ahead' },
  { key: 'even', label: 'legendEven', sort: 'even' },
  { key: 'behind', label: 'legendBehind', sort: 'behind' },
  { key: 'unknownKills', label: 'legendUnknown', sort: null }
] as const satisfies readonly { key: ShareKey; label: TextKey; sort: SortKey | null }[]
const resourceLegend = [
  { key: 'own', label: 'legendOwn', sort: 'own' },
  { key: 'none', label: 'legendNone', sort: null },
  { key: 'unknownResource', label: 'legendUnknownOwner', sort: null },
  { key: 'enemy', label: 'legendEnemy', sort: 'enemy' }
] as const satisfies readonly { key: ShareKey; label: TextKey; sort: SortKey | null }[]
function segments(row: Row, keys: readonly ShareKey[]) {
  const shares = teamfightRowShares(row)
  if (!shares) return []
  return keys.filter((key) => shares[key] > 0).map((key) => ({ key, width: shares[key] * 100 }))
}
function exchangeCounts(row: Row) {
  return { ahead: integer(row.ahead), even: integer(row.even), behind: integer(row.behind) }
}
function resourceLabel(row: Row) {
  return t('resourceLabel', {
    own: integer(resourceTotal(row.ownResources)),
    none: integer(row.noResource),
    unknown: integer(row.unknownResource),
    enemy: integer(resourceTotal(row.enemyResources))
  })
}
const resourceSides = [
  { key: 'ownResources', label: 'legendOwn' },
  { key: 'enemyResources', label: 'legendEnemy' }
] as const
const nonzeroKinds = (counts: Row['ownResources']) => resourceKinds.filter((kind) => counts[kind])
function resourceCountLabel(
  side: TextKey,
  kind: TeamfightOverviewResourceCountKind,
  count: number
) {
  return t('resourceCountLabel', {
    side: t(side),
    resource: t(resourceCopy[kind]),
    count: integer(count)
  })
}

// Frozen group/sample columns keep fixed widths. Metric columns keep their content width (their
// bars are fixed); width the table does not need stays on its right (design-spec §5 数据表).
const frozen = { group: 180, sample: 120 }
const metricColumns = [
  // 168 keeps 「场均团战波数」, its sort arrow and its i on one line, level with the next header.
  { key: 'frequency', min: 168 },
  { key: 'killDiff', min: 176 },
  // Wide enough for each legend on one line in both languages: the header stays 72.
  { key: 'exchange', min: 290 },
  { key: 'resource', min: 340 }
] as const
const metricMinWidth = metricColumns.reduce((sum, column) => sum + column.min, 0)
const tableMinWidth = frozen.group + frozen.sample + metricMinWidth
const availableWidth = ref(0)
const fittedWidths = computed(() =>
  fitTableColumns(metricColumns, availableWidth.value - frozen.group - frozen.sample)
)
const tableWidth = computed(
  () => frozen.group + frozen.sample + fittedWidths.value.reduce((sum, width) => sum + width, 0)
)
function columnWidth(min: number) {
  const index = metricColumns.findIndex((column) => column.min === min)
  return fittedWidths.value[index] ?? min
}
const tableWrap = ref<HTMLElement | null>(null)
let widthObserver: ResizeObserver | null = null
let widthFrame = 0
watch(tableWrap, (element) => {
  widthObserver?.disconnect()
  widthObserver = null
  if (!element || typeof ResizeObserver === 'undefined') return
  // Resize columns in the next frame: their new widths change the table height, which
  // the observer would otherwise report again within the same frame.
  widthObserver = new ResizeObserver(() => {
    cancelAnimationFrame(widthFrame)
    widthFrame = requestAnimationFrame(() => {
      if (element.clientWidth > 0) availableWidth.value = element.clientWidth
    })
  })
  widthObserver.observe(element)
})

// Row details: one row at a time; Esc closes them.
const root = ref<HTMLElement | null>(null)
// The table and the detail tables keep their headers below the sticky tabs.
useStickyTableHeader(root)
const debugButton = ref<ComponentPublicInstance | null>(null)
const selectedKey = ref('')
const selected = computed(() =>
  sortedItems.value.find((item) => item.row.key === selectedKey.value)
)
const triggers = new Map<string, HTMLElement>()
let details: HTMLElement | null = null
let detailTrigger: HTMLElement | null = null
const setTrigger = (key: string, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) triggers.set(key, el)
  else triggers.delete(key)
}
const setDetails = (el: Element | ComponentPublicInstance | null) => {
  const element = el && '$el' in el ? el.$el : el
  details = element instanceof HTMLElement ? element : null
}
const reducedMotion = () =>
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
function onRowClick(key: string, event: MouseEvent) {
  const target = event.target as Element | null
  // Controls inside the row keep their own action; text selection is not a click.
  if (target?.closest?.('button, a, input, select, .n-base-selection')) return
  if (globalThis.getSelection?.()?.toString()) return
  const trigger = triggers.get(key)
  void toggle(key, { currentTarget: trigger ?? null, detail: event.detail })
}
async function toggle(key: string, event: { currentTarget: EventTarget | null; detail: number }) {
  if (selectedKey.value === key) {
    await closeDetails()
    return
  }
  detailTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  selectedKey.value = key
  await nextTick()
  if (selectedKey.value !== key || !root.value?.isConnected) return
  if (event.detail === 0) details?.focus({ preventScroll: true })
  details?.scrollIntoView?.({ block: 'nearest', behavior: reducedMotion() })
}
async function closeDetails() {
  const key = selectedKey.value
  const trigger = detailTrigger?.isConnected ? detailTrigger : triggers.get(key)
  detailTrigger = null
  selectedKey.value = ''
  await nextTick()
  if (selectedKey.value || !root.value?.isConnected) return
  trigger?.focus({ preventScroll: true })
  trigger?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}
function focusControl(control: ComponentPublicInstance | null) {
  const element = control?.$el
  if (element instanceof HTMLElement) {
    element.focus({ preventScroll: true })
    element.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }
}
/** Returns focus to the diagnostics toggle after diagnostics close. */
async function focusDebugToggle() {
  await nextTick()
  focusControl(debugButton.value)
}
defineExpose({ focusDebugToggle })
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !root.value?.contains(event.target as Node)) return
  if (selectedKey.value) {
    event.preventDefault()
    void closeDetails()
  }
}
onMounted(() => document.addEventListener('keydown', escape))
onBeforeUnmount(() => {
  if (widthFrame) cancelAnimationFrame(widthFrame)
  widthObserver?.disconnect()
  document.removeEventListener('keydown', escape)
})
watch(
  () => props.model.rows.map((row) => row.key),
  (keys) => {
    // A selection that left the results is cleared silently (design-spec §5).
    if (selectedKey.value && !keys.includes(selectedKey.value)) {
      selectedKey.value = ''
      detailTrigger = null
    }
  }
)
</script>

<style scoped>
.fight-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 16px;
}
.fight-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin-left: auto;
  color: var(--ma-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.fight-summary strong {
  color: var(--la-color-text-primary);
  font-weight: 600;
}
/* The table sits directly on the page: no frame or fill (design decision 2026-12-17).
   Its filter line stays above the table, on the page's own left edge. */
.fight-card {
  min-width: 0;
}
.fight-card-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  box-sizing: border-box;
  padding: 0 0 12px;
}
.fight-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 18px;
}
.fight-field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
  color: var(--ma-muted);
  font-size: 14px;
}
.fight-field > span {
  flex: none;
  white-space: nowrap;
}
/* A fixed width with a percentage cap: inside the shrink-to-fit label a
 * percentage width is cyclic and collapses the select to its current text. */
.fight-member,
.fight-role,
.fight-scope {
  min-width: 0;
  max-width: 100%;
}
/* Shared per-kind widths (member-analysis-visuals.css); the scope picker exists only here. */
.fight-member {
  width: var(--ma-select-member);
}
.fight-role {
  width: var(--ma-select-role);
}
/* Only here: fits "All fights in the member’s matches". */
.fight-scope {
  width: 280px;
}
.fight-table-wrap {
  /* Frozen identity cells stay inside this layer, below the page navigation. */
  position: relative;
  isolation: isolate;
  max-width: 100%;
  overflow-x: auto;
  scroll-padding-left: 300px;
}
.fight-table {
  width: 100%;
  /* Sticky cells own their borders; collapsed borders leave seams while scrolling. */
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.fight-table th,
.fight-table td {
  padding: 10px 14px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: left;
  vertical-align: top;
}
/* The header follows the page below the sticky tabs until the table ends (useStickyTableHeader). */
.fight-table thead th {
  position: relative;
  z-index: 3;
  transform: translateY(var(--ma-table-header-offset, 0px));
  padding-top: 6px;
  padding-bottom: 6px;
  background: var(--la-color-bg-primary);
  box-shadow: 0 1px 0 var(--ma-grid-strong);
  white-space: nowrap;
  vertical-align: bottom;
}
/* A header with legends is 72 (design-spec §3.4); the rows keep the height their bars need. */
.fight-table thead th {
  box-sizing: border-box;
  height: 72px;
}
.fight-table small {
  display: block;
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.5;
}
.fight-table tbody tr:last-child > * {
  border-bottom: 0;
}
.fight-group-col,
.fight-group-cell {
  position: sticky;
  left: 0;
  z-index: 2;
  background: var(--la-color-bg-primary);
}
.fight-sample-col,
.fight-sample-cell {
  position: sticky;
  left: var(--fight-group-width);
  z-index: 2;
  background: var(--la-color-bg-primary);
  box-shadow: 1px 0 0 var(--ma-grid);
  text-align: right !important;
}
.fight-table thead .fight-group-col,
.fight-table thead .fight-sample-col {
  position: sticky;
  z-index: 4;
}
.fight-table thead .fight-sample-col {
  box-shadow:
    1px 0 0 var(--ma-grid),
    0 1px 0 var(--ma-grid-strong);
}
.fight-row {
  cursor: pointer;
}
.fight-row:hover > * {
  background-image: linear-gradient(var(--ma-hover), var(--ma-hover));
}
.fight-row.is-selected > * {
  background-image: linear-gradient(var(--ma-selected), var(--ma-selected));
}
.fight-head-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0 4px;
}
.fight-head-line :deep(.metric-help) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 24px;
}
.fight-head-title {
  line-height: 32px;
}
.fight-sort {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.fight-sample-col .fight-sort {
  flex-direction: row;
}
.fight-sort:hover {
  color: var(--la-color-link);
}
.fight-table th[aria-sort='descending'] .fight-sort,
.fight-table th[aria-sort='ascending'] .fight-sort {
  color: var(--la-color-link);
  font-weight: 600;
}
/* One sort-mark style in every table, sorted or not. */
.fight-sort-arrow {
  min-width: 12px;
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
}
/* Fits the longest type in both languages ("小龙／远古龙", "Other objectives"). */
.fight-resource-filter {
  width: 148px;
  max-width: 100%;
  margin-left: auto;
}
.fight-axis {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font-size: 12px;
  /* Scale labels are secondary text, not the header's 500. */
  font-weight: 400;
  line-height: 1.4;
}
.fight-axis--frequency {
  width: 88px;
}
.fight-axis--diff {
  width: 104px;
}
.fight-legend {
  display: flex;
  flex-wrap: nowrap;
  gap: 0 4px;
  margin-top: 2px;
}
.fight-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 22px;
  margin-left: -4px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: var(--ma-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 400;
  white-space: nowrap;
}
button.fight-legend-item {
  position: relative;
  cursor: pointer;
}
/* The 22px item keeps its look; an invisible band gives a 24px tall hit area (§3.4). */
button.fight-legend-item::after {
  position: absolute;
  top: 50%;
  right: 0;
  left: 0;
  height: 24px;
  transform: translateY(-50%);
  content: '';
}
/* Hover and pressed differ (design-spec §5): hover is the gray layer, pressed the selected fill.
   Text turns the normal text colour: the link colour stays under 4.5:1 on these fills in light. */
button.fight-legend-item:hover {
  background: var(--ma-hover);
  color: var(--la-color-text-primary);
}
button.fight-legend-item[aria-pressed='true'] {
  background: var(--ma-selected);
  color: var(--la-color-text-primary);
  font-weight: 600;
}
.fight-legend-item > i {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.fight-row-trigger {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  min-height: 32px;
  padding: 0 4px 0 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: none;
  color: inherit;
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}
.fight-row-trigger:hover {
  color: var(--la-color-link);
}
/* Row names are 400 (design-spec §3.3); a member row's player ID stays 600. */
.fight-group-cell.is-player .fight-row-trigger {
  font-weight: 600;
}
.fight-chevron {
  flex: none;
  color: var(--ma-muted);
  transition: transform 0.15s;
}
.fight-row-trigger[aria-expanded='true'] .fight-chevron {
  transform: rotate(90deg);
  color: var(--la-color-link);
}
.fight-row-label {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 18px;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.fight-champion-icon {
  flex: none;
  width: var(--ma-champion-size-row);
  height: var(--ma-champion-size-row);
  border-radius: var(--ma-champion-portrait-radius);
  background: var(--ma-grid);
}
.fight-role-icon {
  flex: none;
  font-size: var(--ma-lane-icon-size);
}
.fight-zone-icon {
  flex: none;
  width: 18px;
  height: 18px;
  fill: currentColor;
}
.fight-zone-icon rect {
  fill: none;
  stroke: currentColor;
  stroke-opacity: 0.45;
}
.fight-zone-icon text {
  font-size: 9px;
}
.fight-sample-cell strong {
  font-weight: 600;
  white-space: nowrap;
}
.fight-metric {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 24px;
}
.fight-value {
  min-width: 36px;
  font-weight: 600;
  text-align: right;
}
/* Bars 8 high, radius 2; zero line 1px dashed (design-spec §3.4 尺寸表, §6). */
.fight-track {
  position: relative;
  flex: none;
  height: 8px;
  border-radius: 2px;
  background: var(--ma-grid);
}
.fight-track--frequency {
  width: 88px;
}
.fight-track--diff {
  width: 104px;
}
.fight-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  border-radius: 2px;
}
.fight-fill--frequency {
  left: 0;
  background: var(--ma-series-5);
}
.fight-fill.is-positive {
  left: 50%;
  border-radius: 0 2px 2px 0;
  background: var(--ma-positive);
}
.fight-fill.is-negative {
  right: 50%;
  border-radius: 2px 0 0 2px;
  background: var(--ma-negative);
}
.fight-zero {
  position: absolute;
  top: -4px;
  bottom: -4px;
  left: calc(50% - 0.5px);
  width: 0;
  border-left: 1px dashed var(--ma-muted);
}
.fight-stack-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0 8px;
  margin-bottom: 4px;
  font-size: 14px;
}
.fight-stack-label > * {
  white-space: nowrap;
}
.fight-stack-label > small {
  display: inline;
}
.fight-stack {
  display: flex;
  height: 8px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--ma-grid);
}
.fight-stack > span {
  flex: none;
  height: 100%;
}
.fight-stack > span + span {
  box-shadow: inset 1.5px 0 0 var(--la-color-bg-primary);
}
.fight-swatch--ahead,
.fight-swatch--own {
  background: var(--ma-series-1);
}
.fight-swatch--even {
  background: var(--ma-series-5);
}
.fight-swatch--behind,
.fight-swatch--enemy {
  background: var(--ma-series-4);
}
.fight-swatch--none {
  background: var(--ma-neutral);
  opacity: 0.55;
}
.fight-swatch--unknownKills,
.fight-swatch--unknownResource {
  background: repeating-linear-gradient(135deg, var(--ma-muted) 0 2px, transparent 2px 4px);
}
.fight-resource-icons {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  min-height: 18px;
  margin-top: 5px;
}
.fight-resource-icons > div {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
}
.fight-resource {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
}
.fight-resource > svg,
.fight-resource-symbol {
  width: 15px;
  height: 15px;
  color: var(--resource-color, var(--ma-muted));
}
.fight-resource-symbol {
  display: inline-grid;
  place-items: center;
  font-weight: 700;
  line-height: 1;
}
/* Per-type counts break down the 「我方／对方」 total above: a secondary line, 12/400. */
.fight-resource > b {
  font-weight: 400;
}
[data-resource='dragon'] {
  --resource-color: var(--ma-series-5);
}
[data-resource='baron'] {
  --resource-color: var(--ma-series-3);
}
[data-resource='tower'] {
  --resource-color: var(--ma-series-2);
}
[data-resource='herald'] {
  --resource-color: var(--ma-series-1);
}
[data-resource='voidGrub'] {
  --resource-color: var(--ma-series-6);
}
[data-resource='atakhan'] {
  --resource-color: var(--ma-series-4);
}
.fight-table-wrap:focus-visible,
.fight-row-trigger:focus-visible,
.fight-sort:focus-visible,
button.fight-legend-item:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.fight-table-wrap:focus-visible {
  outline-offset: -2px;
}
.fight-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .fight-chevron {
    transition: none;
  }
}
</style>
