<template>
  <section class="fight-details" tabindex="-1" :aria-labelledby="headingId">
    <header class="fight-details-head">
      <h3 :id="headingId">
        <span>{{ label }}</span>
        <small>{{
          t('detailMeta', { games: integer(row.readyGames), waves: integer(row.waves) })
        }}</small>
      </h3>
      <MemberAnalysisDetailClose @click="emit('close')" />
    </header>
    <div class="fight-details-body">
      <section class="fight-details-side" :aria-label="t('resourceDetails')">
        <h4>{{ t('resourceDetails') }}</h4>
        <table class="fight-mini" data-pinned-header>
          <thead>
            <tr>
              <th scope="col">{{ t('resourceType') }}</th>
              <th scope="col" class="is-number">{{ t('legendOwn') }}</th>
              <th scope="col" class="is-number">{{ t('legendEnemy') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="kind in detailKinds" :key="kind">
              <th scope="row">
                <span class="fight-resource" :data-resource="kind">
                  <component
                    :is="resourceIcons[kind]"
                    v-if="resourceIcons[kind]"
                    aria-hidden="true"
                  />
                  <span v-else class="fight-resource-symbol" aria-hidden="true">{{
                    resourceSymbol(kind)
                  }}</span>
                  {{ t(resourceCopy[kind]) }}
                </span>
              </th>
              <td
                v-for="side in ['ownResources', 'enemyResources'] as const"
                :key="side"
                class="is-number"
                :class="{ 'is-zero': !row[side][kind] }"
              >
                {{ integer(row[side][kind] ?? 0) }}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{{ t('legendNone') }}</th>
              <td colspan="2" class="is-number">
                {{ t('wavesCount', { count: integer(row.noResource) }) }}
              </td>
            </tr>
            <tr>
              <th scope="row">{{ t('legendUnknownOwner') }}</th>
              <td colspan="2" class="is-number">
                {{ t('wavesCount', { count: integer(row.unknownResource) }) }}
              </td>
            </tr>
            <tr>
              <th scope="row">{{ t('resourceTotal') }}</th>
              <td colspan="2" class="is-number">
                {{ t('wavesCount', { count: integer(row.waves) }) }}
              </td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section class="fight-details-main" :aria-label="t('fightList')">
        <header class="fight-list-head">
          <h4>
            {{ t('fightList') }}
            <small>{{ t('fightListMeta', { count: integer(row.waves) }) }}</small>
          </h4>
          <NSelect
            v-if="row.fights.length"
            class="fight-list-filter"
            :value="filter"
            :options="filterOptions"
            :aria-label="t('fightFilter')"
            @update:value="setFilter"
          />
        </header>
        <div
          v-if="visibleFights.length"
          class="fight-list-wrap"
          role="region"
          tabindex="0"
          :aria-label="t('fightList')"
        >
          <table class="fight-list" data-pinned-header>
            <thead>
              <tr>
                <th scope="col">{{ t('fightStart') }}</th>
                <th scope="col">{{ t('fightMatch') }}</th>
                <th scope="col">{{ t('fightZone') }}</th>
                <th scope="col" class="is-number">{{ t('fightParticipants') }}</th>
                <th scope="col" class="is-number">{{ t('fightKills') }}</th>
                <th scope="col">{{ t('fightResource') }}</th>
                <th scope="col">
                  <span class="fight-sr">{{ t('fightActions') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <template v-for="fight in visibleFights" :key="fight.key">
                <tr :class="{ 'is-open': openFight === fight.key }">
                  <td class="ma-row-name">
                    <strong>{{ clock(fight.startMs) }}</strong>
                  </td>
                  <td>
                    {{ shortDate(fight.date) }} ·
                    <span
                      :class="fight.win === null ? undefined : fight.win ? 'ma-blue' : 'ma-red'"
                      >{{ fight.win === null ? t('missing') : t(fight.win ? 'win' : 'loss') }}</span
                    >
                    ·
                    <span :class="fight.side === 'Blue' ? 'ma-blue' : 'ma-red'">{{
                      t(fight.side === 'Blue' ? 'blue' : 'red')
                    }}</span>
                  </td>
                  <td>{{ t(zoneCopy[fight.zone] ?? 'unknownZone') }}</td>
                  <td class="is-number">
                    {{
                      t('versus', {
                        own: integer(fight.ownParticipants),
                        enemy: integer(fight.enemyParticipants)
                      })
                    }}
                  </td>
                  <td class="is-number">
                    {{
                      t('versus', {
                        own: integer(fight.ownKills),
                        enemy: integer(fight.enemyKills)
                      })
                    }}
                    <span class="fight-tag" :class="`is-${fight.trade}`">{{
                      t(tradeCopy[fight.trade])
                    }}</span>
                  </td>
                  <td>
                    <span v-if="fight.resource.owner === 'none'" class="fight-muted">{{
                      t('legendNone')
                    }}</span>
                    <template v-else>
                      <span v-if="fight.resource.owner === 'unknown'" class="fight-muted">{{
                        t('legendUnknownOwner')
                      }}</span>
                      <span v-else class="fight-resource" :data-resource="fight.resource.kind">
                        <component
                          :is="resourceIcons[fight.resource.kind]"
                          v-if="resourceIcons[fight.resource.kind]"
                          aria-hidden="true"
                        />
                        <span v-else class="fight-resource-symbol" aria-hidden="true">{{
                          resourceSymbol(fight.resource.kind)
                        }}</span>
                        {{ t(fight.resource.owner === 'own' ? 'legendOwn' : 'legendEnemy') }} ·
                        {{ t(resourceCopy[fight.resource.kind]) }}
                      </span>
                      <small>{{
                        t('afterStart', {
                          seconds: integer(
                            Math.max(
                              0,
                              Math.round((fight.resource.timestampMs - fight.startMs) / 1000)
                            )
                          )
                        })
                      }}</small>
                    </template>
                  </td>
                  <td>
                    <div class="fight-actions">
                      <NButton
                        v-if="diagnosticsSupported"
                        text
                        type="primary"
                        class="ma-text-hit"
                        :aria-expanded="openFight === fight.key"
                        :aria-controls="`${headingId}-kills-${fight.key}`"
                        @click="toggleKills(fight)"
                      >
                        {{ t('killSequence') }}
                      </NButton>
                      <NButton
                        text
                        type="primary"
                        class="ma-text-hit"
                        @click="emit('open-match', fight.gameId)"
                      >
                        {{ t('openMatch') }}
                      </NButton>
                    </div>
                  </td>
                </tr>
                <tr v-if="openFight === fight.key" class="fight-kills-row">
                  <td colspan="7">
                    <div
                      :id="`${headingId}-kills-${fight.key}`"
                      class="fight-kills"
                      role="region"
                      :aria-label="t('killSequenceLabel', { clock: clock(fight.startMs) })"
                    >
                      <MemberAnalysisLoading v-if="killState(fight).status === 'loading'" />
                      <MemberAnalysisAlert
                        v-else-if="killState(fight).status === 'error'"
                        :title="t('killsError')"
                        :retry-label="t('killsRetry')"
                        @retry="loadKills(fight)"
                      />
                      <MemberAnalysisEmpty
                        v-else-if="killState(fight).status === 'unavailable'"
                        :text="t('killsUnavailable')"
                      />
                      <MemberAnalysisEmpty
                        v-else-if="killState(fight).status === 'missing'"
                        :text="t('killsMissing')"
                      />
                      <template v-else>
                        <ol>
                          <li v-for="(kill, index) in readyKills(fight)" :key="index">
                            <time>{{ clock(kill.timestampMs, true) }}</time>
                            <span :class="sideClass(kill.team)">{{
                              t(sideCopy(kill.team, fight))
                            }}</span>
                            <span>
                              {{
                                t('killLine', {
                                  killer: participantName(fight, kill.killerId),
                                  victim: participantName(fight, kill.victimId)
                                })
                              }}
                              <small>
                                ·
                                {{
                                  kill.assistIds.length
                                    ? t('assists', {
                                        names: participantNames(fight, kill.assistIds)
                                      })
                                    : t('noAssists')
                                }}
                              </small>
                            </span>
                          </li>
                        </ol>
                      </template>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
        <p v-else class="fight-muted">{{ t('noFights') }}</p>
        <div v-if="filteredFights.length" class="fight-pager">
          <span>{{
            t('fightPage', {
              first: integer(pageStart + 1),
              last: integer(pageStart + visibleFights.length),
              total: integer(filteredFights.length)
            })
          }}</span>
          <NPagination
            v-if="pageCount > 1"
            v-model:page="page"
            :page-count="pageCount"
            :page-slot="5"
            :aria-label="t('fightPagination')"
          />
        </div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type { TeamfightDiagnostics, TeamfightKill } from '@shared/shards/member-analysis/teamfight'
import { NButton, NPagination, NSelect } from 'naive-ui'
import { computed, ref, shallowReactive, useId, watch } from 'vue'

import { uiLocale } from '../ui-text'
import MemberAnalysisAlert from '../components/MemberAnalysisAlert.vue'
import MemberAnalysisDetailClose from '../components/MemberAnalysisDetailClose.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../components/MemberAnalysisLoading.vue'
import { overviewText as t } from './overview-copy'
import {
  clock,
  integer,
  resourceCopy,
  resourceIcons,
  resourceKinds,
  resourceSymbol,
  shortDate,
  zoneCopy
} from './overview-display'
import type {
  TeamfightOverviewFight,
  TeamfightOverviewFilters,
  TeamfightOverviewRow,
  TeamfightOverviewTrade
} from './overview-domain'

type Fight = TeamfightOverviewFight
type TextKey = Parameters<typeof t>[0]
type KillState =
  | { status: 'loading' | 'error' | 'unavailable' | 'missing' }
  | { status: 'ready'; kills: TeamfightKill[]; champions: ReadonlyMap<number, number> }

const props = defineProps<{
  row: TeamfightOverviewRow
  label: string
  resource: TeamfightOverviewFilters['resource']
  diagnosticsSupported: boolean
  readDiagnostics?: (gameId: number) => Promise<MemberAnalysisResult<TeamfightDiagnostics>>
}>()
const emit = defineEmits<{ close: []; 'open-match': [gameId: number] }>()
const headingId = `teamfight-details-${useId()}`
const champions = useAkariResourceProvider().champions

const tradeCopy = {
  ahead: 'legendAhead',
  even: 'legendEven',
  behind: 'legendBehind',
  unknown: 'legendUnknown'
} as const satisfies Record<TeamfightOverviewTrade, TextKey>
const coreKinds = new Set(['dragon', 'baron', 'tower', 'herald', 'voidGrub', 'atakhan'])
// All core types stay visible with zero counts; rare buckets only when they occur.
const detailKinds = computed(() =>
  props.resource !== 'any'
    ? [props.resource]
    : resourceKinds.filter(
        (kind) =>
          coreKinds.has(kind) || props.row.ownResources[kind] || props.row.enemyResources[kind]
      )
)

const filters = {
  all: 'fightFilterAll',
  ahead: 'fightFilterAhead',
  behind: 'fightFilterBehind',
  own: 'fightFilterOwnResource',
  enemy: 'fightFilterEnemyResource'
} as const satisfies Record<string, TextKey>
type Filter = keyof typeof filters
const filter = ref<Filter>('all')
const filterOptions = computed(() =>
  (Object.keys(filters) as Filter[]).map((value) => ({ value, label: t(filters[value]) }))
)
function setFilter(value: string) {
  if (Object.hasOwn(filters, value)) {
    filter.value = value as Filter
    page.value = 1
  }
}
const filteredFights = computed(() =>
  props.row.fights.filter((fight) => {
    switch (filter.value) {
      case 'all':
        return true
      case 'ahead':
      case 'behind':
        return fight.trade === filter.value
      case 'own':
      case 'enemy':
        return fight.resource.owner === filter.value
    }
  })
)
const pageSize = 8
const page = ref(1)
const pageCount = computed(() => Math.max(1, Math.ceil(filteredFights.value.length / pageSize)))
const pageStart = computed(() => (page.value - 1) * pageSize)
const visibleFights = computed(() =>
  filteredFights.value.slice(pageStart.value, pageStart.value + pageSize)
)
watch(pageCount, (count) => {
  page.value = Math.min(page.value, count)
})

// Kill order is read on demand, one match at a time, and only for the open fight.
const openFight = ref<string | null>(null)
const killStates = shallowReactive(new Map<string, KillState>())
const killState = (fight: Fight) => killStates.get(fight.key) ?? { status: 'loading' as const }
const readyKills = (fight: Fight) => {
  const state = killStates.get(fight.key)
  return state?.status === 'ready' ? state.kills : []
}
function toggleKills(fight: Fight) {
  if (openFight.value === fight.key) {
    openFight.value = null
    return
  }
  openFight.value = fight.key
  const state = killStates.get(fight.key)
  if (!state || state.status === 'error') void loadKills(fight)
}
async function loadKills(fight: Fight) {
  if (!props.readDiagnostics || killStates.get(fight.key)?.status === 'loading') return
  killStates.set(fight.key, { status: 'loading' })
  let result: MemberAnalysisResult<TeamfightDiagnostics> | null
  try {
    result = await props.readDiagnostics(fight.gameId)
  } catch {
    result = null
  }
  if (!result?.ok) {
    killStates.set(fight.key, { status: 'error' })
    return
  }
  if (result.value.status !== 'ready') {
    killStates.set(fight.key, { status: 'unavailable' })
    return
  }
  const candidate = result.value.candidates.find(
    (item) => item.accepted && item.startMs === fight.startMs
  )
  killStates.set(
    fight.key,
    candidate
      ? {
          status: 'ready',
          kills: candidate.kills,
          champions: new Map(result.value.participants.map((item) => [item.id, item.championId]))
        }
      : { status: 'missing' }
  )
}
const ownTeam = (fight: Fight) => (fight.side === 'Blue' ? 100 : 200)
function sideCopy(team: 100 | 200 | null, fight: Fight): TextKey {
  return team === null ? 'sideUnknown' : team === ownTeam(fight) ? 'sideOwn' : 'sideEnemy'
}
// Kill order mixes side and relation: colour by side only; 我方／对方 stays in text (design-spec §3.2).
function sideClass(team: 100 | 200 | null) {
  return team === null ? 'fight-muted' : team === 100 ? 'ma-blue' : 'ma-red'
}
function participantName(fight: Fight, id: number | null) {
  if (id === null) return t('unknownPerson')
  const state = killStates.get(fight.key)
  const champion = state?.status === 'ready' ? state.champions.get(id) : undefined
  return champion ? champions.name(champion) : t('unknownChampion')
}
const listFormat = computed(() => new Intl.ListFormat(uiLocale(), { type: 'conjunction' }))
const participantNames = (fight: Fight, ids: number[]) =>
  listFormat.value.format(ids.map((id) => participantName(fight, id)))
</script>

<style scoped>
/* The detail area sits 24 below the table (design-spec §3.4). */
.fight-details {
  margin-top: 24px;
  border-top: 1px solid var(--ma-grid-strong);
  scroll-margin-top: 12px;
  container-type: inline-size;
}
.fight-details:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
}
.fight-details-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  /* 28 title row 12 below the divider: the centred title sits 16 below it (design-spec §5 详情区). */
  padding: 12px 0;
  border-bottom: 1px solid var(--ma-grid);
}
.fight-details-head h3 {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
}
.fight-details-head small,
.fight-list-head small {
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
/* The fight list takes its content width; a wider detail leaves the rest empty on its right
   (design-spec §5 数据表). */
.fight-details-body {
  display: grid;
  grid-template-columns: minmax(280px, 330px) minmax(0, max-content);
}
.fight-details-body > section {
  min-width: 0;
  padding: 12px 16px 16px;
}
/* No surrounding frame: the outer edges follow the page line (design decision 2026-12-17). */
.fight-details-body > .fight-details-side {
  padding-left: 0;
}
.fight-details-body > .fight-details-main {
  padding-right: 0;
}
.fight-details-main {
  border-left: 1px solid var(--ma-grid);
}
.fight-details h4 {
  margin: 0 0 8px;
}
.fight-details-side h4 + .fight-mini {
  margin-bottom: 18px;
}
.fight-mini {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
/* Both detail tables keep their header below the sticky tabs until they end (the overview's
   useStickyTableHeader). The moving cells own their borders and fill. */
:is(.fight-mini, .fight-list) thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background: var(--la-color-bg-primary);
}
.fight-mini th,
.fight-mini td {
  padding: 5px 6px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: left;
}
.fight-mini .is-number {
  width: 64px;
  text-align: right;
}
.fight-mini td.is-number {
  font-weight: 600;
}
.fight-mini td.is-zero {
  color: var(--ma-muted);
}
.fight-mini tfoot th,
.fight-mini tfoot td {
  border-bottom: 0;
  color: var(--ma-muted);
  font-weight: 400;
}
.fight-list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  margin-bottom: 8px;
}
.fight-list-head h4 {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
}
/* Same width as the debug view's fight filter; fits "Their first objective". */
.fight-list-filter {
  width: 168px;
  max-width: 100%;
}
.fight-list-wrap {
  max-width: 100%;
  overflow-x: auto;
}
.fight-list-wrap:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
}
.fight-list {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.fight-list th,
.fight-list td {
  padding: 7px 8px;
  border-bottom: 1px solid var(--ma-grid);
  text-align: left;
  vertical-align: top;
  white-space: nowrap;
}
.fight-list .is-number {
  text-align: right;
}
.fight-list small {
  display: block;
  color: var(--ma-muted);
  font-size: 12px;
}
/* The fight with its kill sequence open reads as one selected block. */
.fight-list tr.is-open > td {
  border-bottom-color: transparent;
  background: var(--ma-selected);
}
.fight-actions {
  display: flex;
  gap: 12px;
  white-space: nowrap;
}
/* Info-only tag (design-spec §3.4): 20 high, 12 type, light fill, no border. */
.fight-tag {
  display: inline-block;
  box-sizing: border-box;
  height: var(--ma-tag-height);
  margin-left: 4px;
  padding: 0 6px;
  border-radius: var(--ma-radius-tag);
  background: var(--la-card-muted-surface);
  font-size: 12px;
  font-weight: 400;
  line-height: var(--ma-tag-height);
  vertical-align: middle;
}
.fight-tag.is-ahead {
  color: var(--ma-positive);
}
.fight-tag.is-behind {
  color: var(--ma-negative);
}
.fight-tag.is-unknown,
.fight-tag.is-even {
  color: var(--ma-muted);
}
.fight-muted {
  color: var(--ma-muted);
}
.fight-kills-row > td {
  padding: 0 8px 10px 24px;
  background: var(--ma-selected);
  white-space: normal;
}
/* The shared states carry no outer spacing; give them the kill list's own spacing. */
.fight-kills > :is(.ma-state-loading, .ma-state-empty, .ma-state-alert) {
  margin: 8px 0 4px;
}
.fight-kills ol {
  display: grid;
  gap: 3px;
  margin: 0;
  padding: 8px 0 4px;
  list-style: none;
}
.fight-kills li {
  display: grid;
  grid-template-columns: 64px 44px minmax(0, 1fr);
  gap: 8px;
}
.fight-kills li small {
  display: inline;
}
.fight-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
  color: var(--ma-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.fight-resource {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.fight-resource > svg,
.fight-resource-symbol {
  flex: none;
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
.fight-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@container (max-width: 860px) {
  .fight-details-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .fight-details-body > .fight-details-main {
    padding-left: 0;
  }
  .fight-details-main {
    border-top: 1px solid var(--ma-grid);
    border-left: 0;
  }
}
</style>
