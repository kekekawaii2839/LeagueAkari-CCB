<template>
  <div class="ma-page-wide teamfight-page">
    <TeamfightOverview
      ref="overview"
      :filters="filters"
      :model="model"
      :member-options="memberOptions"
      :supported="supported"
      :scan-paused="debugOpen"
      :debug-open="debugOpen"
      :diagnostics-supported="diagnosticsSupported"
      :read-diagnostics="readDiagnostics"
      @update:filters="filters = $event"
      @retry="retryErrors"
      @clear-filters="store.resetFilters()"
      @resume="closeDebug"
      @toggle-debug="debugOpen ? closeDebug() : openDebug()"
      @open-match="store.navigateToMatch($event, overviewText('title'))"
    />
    <section
      v-if="debugMounted"
      v-show="debugOpen"
      class="teamfight-debug"
      :aria-label="overviewText('methodDebug')"
    >
      <header class="teamfight-debug-head">
        <span>{{ overviewText('methodDebugText') }}</span>
        <NButton size="small" secondary @click="closeDebug">
          {{ overviewText('closeDebug') }}
        </NButton>
      </header>
      <TeamfightView :active="active && routeActive && debugOpen" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { useInstance } from '@renderer-shared/shards'
import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type { TeamfightDiagnostics } from '@shared/shards/member-analysis/teamfight'
import { NButton } from 'naive-ui'
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'

import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'

import { useMemberAnalysisData } from '../useMemberAnalysisData'
import { memberOrder } from '../visualization'
import TeamfightOverview from './TeamfightOverview.vue'
import TeamfightView from './TeamfightView.vue'
import { overviewText } from './overview-copy'
import {
  TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS,
  type TeamfightOverviewFilters,
  buildTeamfightOverview,
  defaultTeamfightGroup,
  teamfightOverviewMatchIds
} from './overview-domain'
import { useTeamfightOverviewScan } from './useTeamfightOverviewScan'

const props = defineProps<{ active: boolean }>()
const store = useMemberAnalysisStore()
const renderer = useInstance(MemberAnalysisRenderer)
const { games } = useMemberAnalysisData()
const filters = ref<TeamfightOverviewFilters>({ ...TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS })
const overview = ref<InstanceType<typeof TeamfightOverview> | null>(null)
const debugOpen = ref(false)
const debugMounted = ref(false)
const routeActive = ref(true)
onActivated(() => (routeActive.value = true))
onDeactivated(() => (routeActive.value = false))

// Diagnostics keep their match-batch state once opened; timeline reads here pause meanwhile.
function openDebug() {
  debugOpen.value = true
  debugMounted.value = true
}
function closeDebug() {
  debugOpen.value = false
  void overview.value?.focusDebugToggle()
}

const supported = computed(() => store.capabilities?.methods.includes('getTeamfightOverviewMatch'))
const diagnosticsSupported = computed(
  () => store.capabilities?.methods.includes('getTeamfightDiagnostics') === true
)
// One publication's diagnostics are immutable; failed reads are dropped so they can be retried.
let diagnostics = new Map<number, Promise<MemberAnalysisResult<TeamfightDiagnostics>>>()
watch(
  () => store.overviewGeneration,
  () => {
    diagnostics = new Map()
  }
)
function readDiagnostics(gameId: number) {
  let read = diagnostics.get(gameId)
  if (!read) {
    const cache = diagnostics
    read = renderer.getTeamfightDiagnostics(gameId).then(
      (result) => {
        if (!result.ok) cache.delete(gameId)
        return result
      },
      (error: unknown) => {
        cache.delete(gameId)
        throw error
      }
    )
    cache.set(gameId, read)
  }
  return read
}

const members = computed(() =>
  memberOrder(
    [
      ...new Set(
        store.overview?.games.flatMap((game) => game.players.map((player) => player.player))
      )
    ],
    store.settings?.members ?? []
  )
)
const memberOptions = computed(() => members.value.map((value) => ({ value, label: value })))
watch(members, (names) => {
  if (filters.value.member !== 'all' && !names.includes(filters.value.member)) {
    filters.value = {
      ...filters.value,
      member: 'all',
      scope: 'all',
      group: defaultTeamfightGroup('all', filters.value.role)
    }
  }
})

const uniqueIds = computed(() => new Set(teamfightOverviewMatchIds(games.value)))
const ids = computed(() => {
  const { member, role } = filters.value
  return games.value
    .filter(
      (game) =>
        uniqueIds.value.has(game.gameId) &&
        ((member === 'all' && role === 'all') ||
          game.players.some(
            (player) =>
              (member === 'all' || player.player === member) &&
              (role === 'all' || player.role === role)
          ))
    )
    .map((game) => game.gameId)
})
const { entries, retryErrors } = useTeamfightOverviewScan(
  () => ids.value,
  () => store.overviewGeneration,
  () => props.active && routeActive.value && supported.value === true && !debugOpen.value,
  (id) => renderer.getTeamfightOverviewMatch(id)
)
const model = computed(() =>
  buildTeamfightOverview(games.value, entries.value, filters.value, members.value)
)
</script>

<style scoped>
.teamfight-page {
  display: grid;
  gap: 24px;
  min-width: 0;
}
.teamfight-debug {
  display: grid;
  gap: 8px;
  min-width: 0;
  padding-top: 12px;
  border-top: 1px solid var(--ma-grid-strong);
}
.teamfight-debug-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  color: var(--ma-muted);
  font-size: 12px;
}
</style>
