<template>
  <section ref="panel" class="ma-panel teamfight" :aria-label="text('title')">
    <header class="teamfight-heading">
      <NTag size="small" :bordered="false">{{ text('debug') }}</NTag>
    </header>
    <p class="teamfight-note">
      {{
        text('methods', {
          version: rules.version,
          gap: rules.gapMs / 1000,
          distance: rules.distance,
          each: rules.minEachSide,
          total: rules.minTotal
        })
      }}
    </p>
    <MemberAnalysisEmpty v-if="supported === false" :text="text('unsupported')" />
    <MemberAnalysisLoading v-else-if="supported === undefined" />
    <MemberAnalysisEmpty v-else-if="!games.length" :text="text('noMatches')" />
    <template v-else>
      <div class="teamfight-batch">
        <span>{{
          text('scope', {
            first: batchStart + 1,
            last: batchStart + batch.length,
            total: games.length
          })
        }}</span>
        <NPagination
          v-if="pageCount > 1"
          v-model:page="page"
          :page-count="pageCount"
          :page-slot="3"
          :aria-label="text('matchBatches')"
        />
      </div>
      <div class="teamfight-overview">
        <span role="status" class="teamfight-sr">
          {{
            batch.length && checkedCount === batch.length
              ? text('coverage', { ready: readyCount, total: batch.length })
              : ''
          }}
        </span>
        <div class="teamfight-inline">
          <strong>{{ text('coverage', { ready: readyCount, total: batch.length }) }}</strong>
          <span class="teamfight-note"
            >{{ text('progress', { done: checkedCount, total: batch.length })
            }}<span v-if="loadingId !== null"> · {{ text('loading') }}</span></span
          >
          <NButton v-if="hasReadErrors" size="small" secondary @click="retryErrors">
            {{ text('retry') }}
          </NButton>
        </div>
        <details class="teamfight-status">
          <summary>{{ text('matchStatus') }}</summary>
          <ul class="teamfight-status-list">
            <li v-for="(match, index) in batch" :key="`${match.gameId}:${index}`">
              <span class="teamfight-match-id">#{{ match.gameId }}</span>
              {{ scanStatus(match.gameId) }}
              <span v-if="skippedFor(match.gameId)" class="teamfight-note">
                {{ text('partialMatch', { count: skippedFor(match.gameId) }) }}
              </span>
            </li>
          </ul>
        </details>
        <div class="teamfight-inline">
          <span>{{ text('accepted', { count: exchanges.total }) }}</span>
          <span>{{ text('rejected', { count: rows.length - exchanges.total }) }}</span>
          <span class="teamfight-note">{{ text('results', exchanges) }}</span>
        </div>
        <p v-if="skippedCount" class="teamfight-note">
          {{ text('partialCandidates', { count: skippedCount }) }}
        </p>
      </div>
      <div class="teamfight-batch">
        <h3>{{ text('candidateList') }}</h3>
        <NSelect
          v-model:value="filter"
          :options="filterOptions"
          :aria-label="text('filters')"
          class="teamfight-filter"
        />
      </div>

      <div class="teamfight-content">
        <div class="teamfight-list">
          <table v-if="visibleRows.length" :aria-label="text('candidateList')">
            <thead>
              <tr>
                <th scope="col">{{ text('time') }}</th>
                <th scope="col">{{ text('place') }}</th>
                <th scope="col">{{ text('exchange') }}</th>
                <th scope="col">{{ text('resource') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in visibleRows"
                :key="row.key"
                :class="{ selected: selected?.key === row.key }"
              >
                <td>
                  <NButton
                    size="small"
                    text
                    class="teamfight-select ma-text-hit"
                    :aria-pressed="selected?.key === row.key"
                    :aria-label="
                      text('openFight', {
                        match: row.match.gameId,
                        clock: clock(row.value.startMs)
                      })
                    "
                    @click="selectRow(row.key)"
                  >
                    {{ clock(row.value.startMs) }}
                  </NButton>
                  <small class="teamfight-match-id">#{{ row.match.gameId }}</small>
                </td>
                <td>
                  {{ text(zones[row.value.zone]) }}
                  <small>
                    {{
                      text('countVs', {
                        own: row.ownParticipants.length,
                        enemy: row.enemyParticipants.length
                      })
                    }}
                    · {{ text(row.value.accepted ? 'acceptedShort' : 'rejectedShort') }}
                  </small>
                </td>
                <td>
                  {{ text('trade', { lost: row.theirs, gained: row.ours }) }}
                  <small>{{ text(row.trade) }}</small>
                </td>
                <td v-if="row.value.resources.length">
                  {{ objectiveLabel(row.value.resources[0], row.ownSide) }}
                  <small v-if="row.value.resources.length > 1">
                    {{ text('moreResources', { count: row.value.resources.length - 1 }) }}
                  </small>
                </td>
                <td v-else>{{ text('notAvailable') }}</td>
              </tr>
            </tbody>
          </table>
          <MemberAnalysisLoading v-else-if="loadingId !== null" />
          <MemberAnalysisEmpty v-else :text="text('noCandidates')" />
          <NPagination
            v-if="candidatePageCount > 1"
            v-model:page="candidatePage"
            :page-count="candidatePageCount"
            :page-slot="3"
            :aria-label="text('candidatePagination')"
            class="teamfight-candidate-pagination"
          />
        </div>

        <section v-if="selected" class="teamfight-detail" :aria-label="text('evidence')">
          <header class="teamfight-batch">
            <h3 ref="detailHeading" tabindex="-1">
              {{
                text('detailHeading', {
                  start: clock(selected.value.startMs),
                  end: clock(selected.value.endMs),
                  zone: text(zones[selected.value.zone])
                })
              }}
            </h3>
            <NButton
              size="small"
              secondary
              @click="store.navigateToMatch(selected.match.gameId, 'teamfight')"
            >
              {{ text('openMatch') }}
            </NButton>
          </header>
          <div class="teamfight-inline teamfight-detail-summary">
            <NTag
              size="small"
              :bordered="false"
              :type="selected.value.accepted ? 'success' : 'warning'"
            >
              {{ text(selected.value.accepted ? 'acceptedShort' : 'rejectedShort') }}
            </NTag>
            <strong>{{
              text('tradeDetail', { lost: selected.theirs, gained: selected.ours })
            }}</strong>
            <span>{{ text(selected.trade) }}</span>
          </div>
          <ul v-if="selected.value.rejectionReasons.length" class="teamfight-reasons">
            <li v-for="reason in selected.value.rejectionReasons" :key="reason">
              {{ text(rejectionLabel(reason, selected.ownSide)) }}
            </li>
          </ul>
          <p v-if="selected.value.unattributedKills" class="teamfight-note">
            {{ text('unattributed', { count: selected.value.unattributedKills }) }}
          </p>
          <div class="teamfight-rosters">
            <p>{{ rosterLabel(selected.ownParticipants, true) }}</p>
            <p>{{ rosterLabel(selected.enemyParticipants, false) }}</p>
          </div>
          <h4>{{ text('eventCount', { count: selected.value.kills.length }) }}</h4>
          <p class="teamfight-note">{{ text('detailHelp') }}</p>
          <ol class="teamfight-events" :aria-label="text('event')">
            <li v-for="(event, index) in selected.value.kills" :key="index">
              <time>{{ clock(event.timestampMs, true) }}</time>
              <div>
                <div>
                  {{ text(sideLabel(event.team, selected.ownSide)) }} ·
                  {{
                    text('kill', {
                      killer: participantLabel(event.killerId),
                      victim: participantLabel(event.victimId)
                    })
                  }}
                </div>
                <small>
                  {{
                    event.assistIds.length
                      ? text('assists', { names: participantNames(event.assistIds) })
                      : text('noAssists')
                  }}
                </small>
                <small>
                  {{ positionLabel(event.position) }} · {{ gapLabel(event.gapMs) }} ·
                  {{ distanceLabel(event.distance) }}
                </small>
                <small v-if="index === 0 && event.gapMs !== null" class="teamfight-split">
                  {{
                    text('split', {
                      reasons: listFormat.format(splitReasons(event).map((reason) => text(reason)))
                    })
                  }}
                </small>
              </div>
            </li>
          </ol>
          <h4>{{ text('resource') }}</h4>
          <p class="teamfight-note">
            {{
              text('resourceMethods', {
                seconds: rules.resourceWindowMs / 1000,
                distance: rules.resourceDistance
              })
            }}
          </p>
          <ol
            v-if="selected.value.resources.length"
            class="teamfight-events"
            :aria-label="text('resource')"
          >
            <li v-for="(resource, index) in selected.value.resources" :key="index">
              <time>{{ clock(resource.timestampMs, true) }}</time>
              <div>
                {{ objectiveLabel(resource, selected.ownSide) }}
                <small>
                  {{ text(resourcePhase(resource.timestampMs, selected.value)) }} ·
                  {{ positionLabel(resource.position) }} · {{ distanceLabel(resource.distance) }}
                </small>
              </div>
            </li>
          </ol>
          <p v-else class="teamfight-note">{{ text('noResources') }}</p>
        </section>
        <p v-else class="teamfight-note teamfight-select-empty">{{ text('selectFight') }}</p>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { useInstance } from '@renderer-shared/shards'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import {
  TEAMFIGHT_RULES as rules,
  type TeamfightCandidate,
  type TeamfightDiagnostics,
  type TeamfightKill,
  type TeamfightResource
} from '@shared/shards/member-analysis/teamfight'
import { NButton, NPagination, NSelect, NTag } from 'naive-ui'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../components/MemberAnalysisLoading.vue'
import { computed, nextTick, onActivated, onDeactivated, ref, watch } from 'vue'

import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'

import { uiLocale } from '../ui-text'
import { useMemberAnalysisData } from '../useMemberAnalysisData'
import { teamfightText as text } from './copy'
import { useTeamfightScan } from './useTeamfightScan'

const props = defineProps<{ active: boolean }>()
const store = useMemberAnalysisStore()
const renderer = useInstance(MemberAnalysisRenderer)
const { games } = useMemberAnalysisData()
const championResources = useAkariResourceProvider().champions
const routeActive = ref(true)
const panel = ref<HTMLElement | null>(null)
const detailHeading = ref<HTMLElement | null>(null)
onActivated(() => {
  routeActive.value = true
})
onDeactivated(() => {
  routeActive.value = false
})

const supported = computed(() => store.capabilities?.methods.includes('getTeamfightDiagnostics'))
const batchSize = 10
const page = ref(1)
const pageCount = computed(() => Math.max(1, Math.ceil(games.value.length / batchSize)))
const batchStart = computed(() => (page.value - 1) * batchSize)
const batch = computed(() => games.value.slice(batchStart.value, batchStart.value + batchSize))
watch(
  games,
  () => {
    page.value = 1
  },
  { flush: 'sync' }
)

const { entries, loadingId, retryErrors } = useTeamfightScan(
  () => batch.value.map((game) => game.gameId),
  () => store.overviewGeneration,
  () => props.active && routeActive.value && supported.value === true,
  (gameId) => renderer.getTeamfightDiagnostics(gameId)
)

type Ready = Extract<TeamfightDiagnostics, { status: 'ready' }>
type UnavailableReason = Extract<TeamfightDiagnostics, { status: 'unavailable' }>['reason']
type TextKey = Parameters<typeof text>[0]
type Trade = 'ahead' | 'even' | 'behind' | 'unknownTrade'
type Row = {
  key: string
  match: MemberAnalysisGame
  value: TeamfightCandidate
  participants: Ready['participants']
  ownSide: 100 | 200
  ownParticipants: number[]
  enemyParticipants: number[]
  ours: number
  theirs: number
  trade: Trade
}
const failures: Record<UnavailableReason, TextKey> = {
  'match-unavailable': 'matchUnavailable',
  'timeline-missing': 'timelineMissing',
  'timeline-empty': 'timelineEmpty',
  'participant-map-incomplete': 'participantMapIncomplete'
}
const zones: Record<TeamfightCandidate['zone'], TextKey> = {
  'top-side': 'zoneTop',
  mid: 'zoneMid',
  'bottom-side': 'zoneBottom',
  unknown: 'zoneUnknown'
}
const resourceNames: Record<string, TextKey> = {
  DRAGON: 'dragon',
  ELDER_DRAGON: 'elder',
  BARON_NASHOR: 'baron',
  RIFTHERALD: 'herald',
  HORDE: 'grubs',
  ATAKHAN: 'atakhan',
  TOWER_BUILDING: 'tower',
  OTHER_MONSTER: 'otherResource'
}
const filters = {
  accepted: 'filterAccepted',
  rejected: 'filterRejected',
  all: 'filterAll',
  resource: 'filterResource',
  behind: 'filterBehind'
} as const
type Filter = keyof typeof filters
const filter = ref<Filter>('accepted')
const filterOptions = computed(() =>
  Object.entries(filters).map(([value, label]) => ({ value, label: text(label) }))
)

function scanStatus(gameId: number) {
  const result = entries.value.get(gameId)
  if (!result) return text(loadingId.value === gameId ? 'loading' : 'pending')
  return text(result.status === 'unavailable' ? failures[result.reason] : result.status)
}
function skippedFor(gameId: number) {
  const result = entries.value.get(gameId)
  return result?.status === 'ready' ? result.skippedKillEvents : 0
}
const readyCount = computed(
  () => batch.value.filter((game) => entries.value.get(game.gameId)?.status === 'ready').length
)
const checkedCount = computed(
  () => batch.value.filter((game) => entries.value.has(game.gameId)).length
)
const hasReadErrors = computed(() =>
  [...entries.value.values()].some((entry) => entry.status === 'error')
)
const skippedCount = computed(() =>
  batch.value.reduce((total, game) => total + skippedFor(game.gameId), 0)
)
const rows = computed<Row[]>(() =>
  batch.value.flatMap((match) => {
    const result = entries.value.get(match.gameId)
    if (result?.status !== 'ready') return []
    const blue = match.side === 'Blue'
    return [...result.candidates].reverse().map((value) => {
      const ours = blue ? value.blueKills : value.redKills
      const theirs = blue ? value.redKills : value.blueKills
      const trade = value.unattributedKills
        ? 'unknownTrade'
        : ours > theirs
          ? 'ahead'
          : ours < theirs
            ? 'behind'
            : 'even'
      return {
        key: `${match.gameId}:${value.id}`,
        match,
        value,
        participants: result.participants,
        ownSide: blue ? 100 : 200,
        ownParticipants: blue ? value.blueParticipants : value.redParticipants,
        enemyParticipants: blue ? value.redParticipants : value.blueParticipants,
        ours,
        theirs,
        trade
      }
    })
  })
)
const exchanges = computed(() =>
  rows.value.reduce(
    (summary, row) => {
      if (row.value.accepted) {
        summary[row.trade === 'unknownTrade' ? 'unknown' : row.trade]++
        summary.total++
      }
      return summary
    },
    { ahead: 0, even: 0, behind: 0, unknown: 0, total: 0 }
  )
)
const filteredRows = computed(() =>
  rows.value.filter((row) => {
    if (filter.value === 'all') return true
    if (filter.value === 'rejected') return !row.value.accepted
    if (!row.value.accepted) return false
    if (filter.value === 'resource') return row.value.resources.length > 0
    if (filter.value === 'behind') return row.trade === 'behind'
    return true
  })
)

const candidatePage = ref(1)
const candidatePageSize = 8
const candidatePageCount = computed(() =>
  Math.max(1, Math.ceil(filteredRows.value.length / candidatePageSize))
)
const visibleRows = computed(() => {
  const start = (candidatePage.value - 1) * candidatePageSize
  return filteredRows.value.slice(start, start + candidatePageSize)
})
const selection = ref<string | null>(null)
const selected = computed(
  () => visibleRows.value.find((row) => row.key === selection.value) ?? visibleRows.value[0]
)
watch(filter, () => {
  const index = filteredRows.value.findIndex((row) => row.key === selection.value)
  candidatePage.value = index < 0 ? 1 : Math.floor(index / candidatePageSize) + 1
  if (index < 0) selection.value = null
})
watch([page, () => store.overviewGeneration], () => {
  candidatePage.value = 1
  selection.value = null
})
watch(candidatePageCount, (count) => {
  candidatePage.value = Math.min(candidatePage.value, count)
})
watch(visibleRows, (available) => {
  if (selection.value !== null && !available.some((row) => row.key === selection.value))
    selection.value = null
})

const championIdByParticipant = computed(
  () => new Map(selected.value?.participants.map((person) => [person.id, person.championId]))
)
const listFormat = computed(() => new Intl.ListFormat(uiLocale(), { type: 'conjunction' }))
const numberFormat = computed(() => new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 3 }))
async function selectRow(key: string) {
  selection.value = key
  if ((panel.value?.clientWidth ?? 0) > 800) return
  await nextTick()
  detailHeading.value?.focus()
}
function clock(milliseconds: number, precise = false) {
  const seconds = Math.floor(milliseconds / 1000)
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return precise ? `${clock}.${String(milliseconds % 1000).padStart(3, '0')}` : clock
}
function participantLabel(id: number | null) {
  if (id === null) return text('unknown')
  const champion = championIdByParticipant.value.get(id)
  return !champion
    ? text('participantUnknown', { id })
    : text('participant', { id, name: championResources.name(champion) })
}
function participantNames(ids: number[]) {
  return ids.length ? listFormat.value.format(ids.map(participantLabel)) : text('notAvailable')
}
function rosterLabel(ids: number[], own: boolean) {
  return text(own ? 'participantsOwn' : 'participantsEnemy', {
    count: ids.length,
    names: participantNames(ids)
  })
}
function positionLabel(position: { x: number; y: number } | null) {
  return text('position', position ?? { x: text('notAvailable'), y: text('notAvailable') })
}
function gapLabel(value: number | null) {
  return text('gap', {
    value: value === null ? text('notAvailable') : numberFormat.value.format(value / 1000)
  })
}
function distanceLabel(value: number | null) {
  return text('distance', {
    value: value === null ? text('notAvailable') : numberFormat.value.format(value)
  })
}
function splitReasons(event: TeamfightKill): TextKey[] {
  const reasons: TextKey[] = []
  if (event.gapMs !== null && event.gapMs > rules.gapMs) reasons.push('splitGap')
  if (event.distance === null) reasons.push('splitNoPosition')
  else if (event.distance > rules.distance) reasons.push('splitDistance')
  return reasons
}
function resourcePhase(timestampMs: number, candidate: TeamfightCandidate): TextKey {
  return timestampMs < candidate.startMs
    ? 'beforeEpisode'
    : timestampMs > candidate.endMs
      ? 'afterEpisode'
      : 'duringEpisode'
}
function sideLabel(team: 100 | 200 | null, ownSide: Row['ownSide']): TextKey {
  return team === null ? 'unknown' : team === ownSide ? 'own' : 'enemy'
}
function objectiveLabel(resource: TeamfightResource, ownSide: Row['ownSide']) {
  return text('objective', {
    name: text(resourceNames[resource.type] ?? 'otherResource'),
    side: text(sideLabel(resource.team, ownSide))
  })
}
function rejectionLabel(
  reason: TeamfightCandidate['rejectionReasons'][number],
  ownSide: Row['ownSide']
): TextKey {
  switch (reason) {
    case 'too-few-blue':
      return ownSide === 100 ? 'reasonOwn' : 'reasonEnemy'
    case 'too-few-red':
      return ownSide === 200 ? 'reasonOwn' : 'reasonEnemy'
    case 'too-few-total':
      return 'reasonTotal'
    case 'position-missing':
      return 'reasonPosition'
    case 'no-attributed-kill':
      return 'reasonNoAttribution'
  }
}
</script>

<style scoped>
.teamfight {
  gap: 12px;
  container-type: inline-size;
}
.teamfight h3,
.teamfight h4,
.teamfight p {
  margin: 0;
}
.teamfight-heading,
.teamfight-batch,
.teamfight-inline {
  display: flex;
  align-items: center;
  gap: 6px 12px;
  flex-wrap: wrap;
}
.teamfight-batch {
  justify-content: space-between;
}
.teamfight-note,
.teamfight-status,
.teamfight small {
  color: var(--ma-muted);
  font-size: 12px;
}
.teamfight-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.teamfight-overview {
  display: grid;
  gap: 7px;
  padding-block: 9px;
  border-block: 1px solid var(--ma-grid);
}
.teamfight-status > summary {
  min-height: 24px;
  width: fit-content;
  cursor: pointer;
}
.teamfight-status-list,
.teamfight-reasons {
  margin: 3px 0 0;
  padding-inline-start: 20px;
}
.teamfight-filter {
  width: min(100%, 168px);
}
.teamfight-content {
  display: grid;
  align-items: start;
  gap: 14px;
}
@container (width > 800px) {
  .teamfight-content {
    grid-template-columns: minmax(0, 1.13fr) minmax(0, 1fr);
  }
}
/* No frame or fill around the list and its detail (design decision 2026-12-17). */
.teamfight-list,
.teamfight-detail {
  box-sizing: border-box;
  min-width: 0;
}
.teamfight-list > :deep(.n-empty) {
  padding: 18px 8px;
}
.teamfight-list table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  text-align: start;
  font-size: 14px;
}
.teamfight-list td,
.teamfight-list th {
  border-bottom: 1px solid var(--ma-grid);
  padding: 6px 9px;
  text-align: start;
  overflow-wrap: anywhere;
}
.teamfight-list th {
  font-weight: 500;
}
.teamfight-list tbody tr:last-child td {
  border-bottom: 0;
}
.teamfight-list .selected {
  background: var(--ma-selected);
}
.teamfight-match-id,
.teamfight-select,
.teamfight-events time {
  font-variant-numeric: tabular-nums;
}
.teamfight-select {
  min-height: 24px;
  max-width: 100%;
  color: var(--la-color-link);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.teamfight-select:focus-visible,
.teamfight-status summary:focus-visible,
.teamfight-detail h3:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.teamfight-list small,
.teamfight-events small {
  display: block;
}
.teamfight-candidate-pagination {
  justify-content: flex-end;
  border-top: 1px solid var(--ma-grid);
  padding: 6px;
}
.teamfight-detail {
  display: grid;
  gap: 8px;
  padding: 12px;
  overflow-wrap: anywhere;
}
.teamfight-detail-summary {
  border-bottom: 1px solid var(--ma-grid);
  padding-bottom: 7px;
}
.teamfight-rosters {
  font-size: 14px;
}
.teamfight-events {
  list-style: none;
  margin: 0;
  padding: 0;
}
.teamfight-events li {
  display: grid;
  grid-template-columns: 8ch minmax(0, 1fr);
  gap: 7px;
  padding: 5px 0;
  border-bottom: 1px solid var(--ma-grid);
  font-size: 14px;
}
.teamfight-events time {
  white-space: nowrap;
}
.teamfight-events .teamfight-split {
  color: var(--la-color-text-primary);
}
.teamfight-events li:last-child {
  border-bottom: 0;
}
.teamfight-select-empty {
  padding: 12px;
}
</style>
