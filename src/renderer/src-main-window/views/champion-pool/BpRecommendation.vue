<template>
  <main class="bp-page">
    <header ref="headerRoot" class="bp-header border-b border-black/10 dark:border-white/10">
      <div class="bp-heading">
        <div class="bp-title text-black/80 dark:text-white/80">
          <NIcon class="bp-title-icon" :component="ViewModuleRound" aria-hidden="true" />
          <h1>{{ t('championPool.title') }}</h1>
        </div>
        <NButton
          v-if="canSimulate"
          size="small"
          :secondary="!!simulation"
          :quaternary="!simulation"
          :disabled="!simulation && (savingPool || loadingPool)"
          :aria-label="text(simulation ? 'simulation.activeEdit' : 'simulation.enter')"
          aria-haspopup="dialog"
          :aria-expanded="simulationEditorOpen"
          @click="openSimulationEditor"
        >
          {{ text(simulation ? 'simulation.active' : 'simulation.enter') }}
        </NButton>
      </div>
      <div v-if="draft.assignment" class="inline-field">
        <span>{{ t('championPool.role') }}</span>
        <strong class="role-name"
          ><PositionIcon
            :position="draftRolePosition(draft.assignment)"
            class="role-icon"
            aria-hidden="true"
          /><span>{{ roleLabel(draft.assignment) }}</span></strong
        >
        <span class="auto-source">{{ text('automatic') }}</span>
      </div>
      <div v-else class="inline-field">
        <label for="bp-own-role">{{ t('championPool.role') }}</label>
        <NSelect
          v-model:value="selectedManualRole"
          class="bp-role-select"
          :input-props="{ id: 'bp-own-role', 'aria-label': t('championPool.role') }"
          :theme-overrides="selectTheme"
          :options="roleOptions"
          :render-label="renderRoleLabel"
          :placeholder="text('chooseRole')"
          size="small"
          clearable
        />
      </div>
      <!-- Page-wide settings: they drive every card on the page, so they sit in the header row.
           When the row has no room they fold like 组排分析's header: chips for what changed, and
           「筛选」 opening the controls in a panel under the header. -->
      <div
        ref="settingsRoot"
        class="bp-settings"
        :class="{ 'bp-settings--folded': settingsFolded }"
        @keydown.esc.capture="noteOpenMenu"
        @keydown.esc="onSettingsEscape"
      >
        <div v-if="settingsFolded" ref="settingsSummary" class="folded-summary">
          <span class="folded-chips">
            <span v-for="chip in settingChips" :key="chip.key" class="folded-chip">
              <button
                type="button"
                class="folded-chip__label"
                :aria-expanded="settingsOpen"
                aria-controls="bp-settings-controls"
                @click="openSettings(chip.key)"
              >
                {{ chip.label }}
              </button>
              <button
                v-if="chip.clear"
                type="button"
                class="folded-chip__remove"
                :aria-label="t('championPool.bp.chipRemove', { label: chip.label })"
                @click="chip.clear"
              >
                <NIcon :size="14" aria-hidden="true"><Dismiss16Regular /></NIcon>
              </button>
            </span>
          </span>
          <NButton
            ref="settingsButton"
            size="small"
            secondary
            :aria-expanded="settingsOpen"
            aria-controls="bp-settings-controls"
            @click="settingsOpen ? closeSettings() : openSettings()"
            >{{ text('settingsFold') }}</NButton
          >
        </div>
        <div
          id="bp-settings-controls"
          ref="settingsControls"
          v-show="!settingsFolded || settingsOpen"
          class="bp-settings-controls"
          :class="{ 'bp-settings-controls--panel': settingsFolded }"
          :role="settingsFolded ? 'group' : undefined"
          :aria-label="settingsFolded ? text('settingsFold') : undefined"
        >
          <div v-if="patchOptions.length" class="inline-field" data-setting="patch">
            <label for="bp-opgg-patch">{{ text('patch') }}</label>
            <NSelect
              v-model:value="selectedPatch"
              v-model:show="patchMenuOpen"
              class="bp-patch-select"
              :size="settingSize"
              :input-props="{ id: 'bp-opgg-patch', 'aria-label': text('patch') }"
              :theme-overrides="selectTheme"
              :options="patchOptions"
              :consistent-menu-width="false"
            />
          </div>
          <div class="inline-field" data-setting="history">
            <label for="bp-history-window">{{ text('historyRange') }}</label>
            <NSelect
              v-model:value="historyWindow"
              v-model:show="historyMenuOpen"
              class="bp-history-select"
              :size="settingSize"
              :input-props="{ id: 'bp-history-window', 'aria-label': text('historyRange') }"
              :theme-overrides="selectTheme"
              :options="historyOptions"
              :consistent-menu-width="false"
            />
          </div>
          <div class="inline-field" data-setting="duration">
            <span id="bp-duration-label">{{ text('duration.toggle') }}</span>
            <NSwitch
              v-model:value="showDuration"
              size="small"
              aria-labelledby="bp-duration-label"
            />
          </div>
        </div>
      </div>
      <p class="bp-source" :title="text('dataSource')">{{ text('dataSource') }}</p>
    </header>
    <div class="bp-body">
      <!-- Outside champ select the two draft rows would only hold placeholders. -->
      <section v-if="showDraftRows" class="bp-section" aria-labelledby="bp-enemies-title">
        <div class="section-heading">
          <div class="section-title">
            <h2 id="bp-enemies-title">{{ text('enemies') }}</h2>
            <p v-if="!simulation && keptDraft" class="section-note">{{ text('keptDraft') }}</p>
          </div>
        </div>
        <div class="bp-grid bp-enemy-grid" :class="{ dragging: dragged !== null }">
          <div
            v-for="slot in enemyLanes"
            :key="slot.lane"
            class="enemy-lane"
            :class="{ 'drop-target': dropTarget === slot.lane }"
            @dragover.prevent="onDragOver(slot.lane, $event)"
            @dragleave="dropTarget === slot.lane && (dropTarget = null)"
            @drop.prevent="dropOn(slot.lane)"
          >
            <span class="lane-label role-name"
              ><PositionIcon
                :position="draftRolePosition(slot.lane)"
                class="role-icon"
                aria-hidden="true"
              /><span>{{
                slot.lane === role
                  ? t('championPool.bp.mySlot', { role: roleLabel(slot.lane) })
                  : roleLabel(slot.lane)
              }}</span></span
            >
            <!-- The whole card drags; the grip shows that it can, and moves it by keyboard. -->
            <div
              v-if="slot.championId"
              class="enemy-card enemy-draggable"
              :class="{ tentative: !slot.confirmed, lifted: dragged === slot.championId }"
              draggable="true"
              @dragstart="onDragStart(slot.championId, $event)"
              @dragend="onDragEnd"
            >
              <button
                type="button"
                class="enemy-grip"
                :data-enemy-grip="slot.championId"
                :aria-label="t('championPool.bp.moveLane', { name: championName(slot.championId) })"
                aria-describedby="bp-enemy-move-keys"
                @keydown="moveEnemyByKey(slot, $event)"
              >
                <NIcon :component="DragHandleIcon" :size="16" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="enemy-pick"
                :aria-pressed="picked === slot.championId"
                :aria-label="enemyLabel(slot)"
                @click="pickOrPlace(slot)"
              >
                <ChampionIcon
                  :champion-id="slot.championId"
                  class="enemy-icon"
                  aria-hidden="true"
                />
                <span class="enemy-text">
                  <strong class="ma-group-title">{{ championName(slot.championId) }}</strong>
                  <small>{{ text(slot.confirmed ? 'laneConfirmed' : 'laneTentative') }}</small>
                </span>
              </button>
            </div>
            <button
              v-else-if="picked !== null"
              type="button"
              class="enemy-card empty-enemy"
              :aria-label="t('championPool.bp.moveHere', { role: roleLabel(slot.lane) })"
              @click="placePicked(slot.lane)"
            >
              <span class="enemy-icon placeholder" aria-hidden="true">+</span>
              <small>{{ t('championPool.bp.moveHere', { role: roleLabel(slot.lane) }) }}</small>
            </button>
            <div v-else class="enemy-card empty-enemy">
              <span class="enemy-icon placeholder" aria-hidden="true">—</span>
              <small>{{ text('unrevealed') }}</small>
            </div>
          </div>
        </div>
        <!-- The one keyboard instruction for the whole row, read by screen readers only. -->
        <span id="bp-enemy-move-keys" class="sr-only">{{ text('moveLaneKeys') }}</span>
        <p class="sr-only" aria-live="polite">{{ laneAnnouncement }}</p>
      </section>

      <NModal
        v-model:show="simulationEditorOpen"
        preset="card"
        :title="text('simulation.edit')"
        :aria-label="text('simulation.edit')"
        :style="{ width: 'min(520px, calc(100vw - 32px))' }"
      >
        <DraftSimulationEditor
          v-if="simulation"
          v-model="simulation"
          :champion-options="simulationOptions"
          @load-sample="loadSimulationExample"
          @reset="replaceSimulation(emptyDraftSimulation(simulation?.role))"
          @exit="exitSimulation"
        />
      </NModal>

      <section class="bp-section" aria-labelledby="bp-pool-title">
        <div class="section-heading">
          <div class="section-title">
            <!-- While OP.GG numbers or match history load, one spinner beside the title; the
                 card cells stay blank. Placed out of flow so the heading never moves. -->
            <span class="pool-title-row">
              <h2 id="bp-pool-title">{{ text('myPool') }}</h2>
              <MemberAnalysisLoading v-if="statsLoading" class="stats-loading" />
            </span>
            <!-- Always present (empty without an opponent) so a new matchup is announced. -->
            <p class="section-note" aria-live="polite">{{ matchupStatus }}</p>
          </div>
          <NButton
            v-if="!simulation"
            ref="editButton"
            size="small"
            :disabled="editing || !role || loadingPool || storageError || savingPool"
            @click="startEditing"
          >
            {{ t('championPool.edit') }}
          </NButton>
        </div>
        <!-- One notice for every read failure on this page, naming what failed (design-spec §5). -->
        <MemberAnalysisAlert
          v-if="readFailure"
          class="pool-notice"
          :title="readFailure"
          :retry-label="text('retryStats')"
          :retry-loading="loadingPool"
          :on-retry="canRetryReads ? retryReads : undefined"
        />
        <div v-if="!simulation && editing && role" class="pool-editor">
          <div class="pool-editor-row">
            <ChampionSelect
              v-model:value="pendingPool"
              class="pool-editor-select"
              :input-props="{ 'aria-label': t('championPool.edit') }"
              :options="championOptions"
              :placeholder="t('championPool.selectChampions')"
              :disabled="savingPool"
              multiple
            />
            <NButton type="primary" :loading="savingPool" @click="savePool">{{
              text('save')
            }}</NButton>
            <NButton :disabled="savingPool" @click="cancelEditing">{{ text('cancel') }}</NButton>
          </div>
          <!-- Same confirmation as the 组排分析 settings: nothing is thrown away unasked. -->
          <NAlert
            v-if="confirmDiscard"
            type="warning"
            class="pool-discard"
            :show-icon="false"
            :theme-overrides="{ padding: '8px 12px' }"
          >
            <div class="pool-discard__row">
              <span>{{ text('discard') }}</span>
              <span class="pool-discard__actions">
                <NButton ref="discardButton" size="small" @click="finishEditing">{{
                  text('discardConfirm')
                }}</NButton>
                <NButton size="small" @click="confirmDiscard = false">{{
                  text('keepEditing')
                }}</NButton>
              </span>
            </div>
          </NAlert>
          <MemberAnalysisAlert
            v-if="saveError"
            :title="text('poolSaveFailed')"
            :retry-label="text('retryStats')"
            :retry-loading="savingPool"
            @retry="savePool"
          />
        </div>
        <MemberAnalysisLoading v-if="loadingPool" :page="!showDraftRows" />
        <MemberAnalysisEmpty v-else-if="!role && !storageError" :text="text('chooseRoleHint')" />
        <MemberAnalysisEmpty
          v-else-if="role && !pool.length && !storageError && !editing"
          :text="t('championPool.bp.emptyPool', { role: roleLabel(role) })"
          :action="simulation ? undefined : t('championPool.edit')"
          @action="startEditing"
        />
        <div v-if="poolRows.length" class="bp-grid bp-pool-grid">
          <DraftChampionCard
            v-for="item in poolRows"
            :key="item.championId"
            :name="championName(item.championId)"
            :status="candidateStatus(item.championId)"
            :unavailable="unavailable(item.championId)"
            :history="historyCell(selfPuuid, item.role, item.championId)"
            v-bind="cardMetrics(item)"
            :tags="tags(item.championId)"
          />
        </div>
      </section>

      <section v-if="showDraftRows" class="bp-section" aria-labelledby="bp-allies-title">
        <div class="section-heading">
          <div class="section-title">
            <h2 id="bp-allies-title">{{ text('allies') }}</h2>
          </div>
        </div>
        <div class="bp-grid bp-ally-grid">
          <DraftChampionCard
            v-for="slot in allySlots"
            :key="slot.key"
            :champion-id="slot.championId"
            :name="slot.championId ? championName(slot.championId) : undefined"
            :slot-label="allyLabel(slot.role, slot.self, slot.player)"
            :slot-role="slot.role"
            :history="allyHistory(slot)"
            v-bind="slot.metric ? cardMetrics(slot.metric) : {}"
            :tags="slot.championId ? tags(slot.championId) : []"
          />
        </div>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useInstance } from '@renderer-shared/shards'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { ChampionPoolRenderer } from '@main-window/shards/champion-pool'
import { useChampionPoolStore } from '@main-window/shards/champion-pool/store'
import type { PoolPreferences } from '@shared/shards/champion-pool/preferences'
import { DRAFT_ROLES, type DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { ReOrderDotsVertical20Regular as DragHandleIcon, Dismiss16Regular } from '@vicons/fluent'
import { ViewModuleRound } from '@vicons/material'
import { onClickOutside, useResizeObserver } from '@vueuse/core'
import { useTranslation } from 'i18next-vue'
import { NAlert, NButton, NIcon, NModal, NSelect, NSwitch } from 'naive-ui'
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'

import ChampionSelect from '../member-analysis/components/ChampionSelect.vue'
import MemberAnalysisAlert from '../member-analysis/components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from '../member-analysis/components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../member-analysis/components/MemberAnalysisLoading.vue'
import '../member-analysis/member-analysis-visuals.css'
import DraftChampionCard from './DraftChampionCard.vue'
import DraftSimulationEditor from './DraftSimulationEditor.vue'
import {
  HISTORY_WINDOWS,
  type HistoryWindow,
  useDraftHistory,
  usePlayerAccounts
} from './draft-history'
import {
  LANE_KILL_EVEN_BAND,
  WIN_RATE_EVEN_BAND,
  rateTone,
  useDraftMetrics,
  type DraftMetricTarget
} from './draft-metrics'
import {
  type EnemyLane,
  type EnemyMarks,
  enemyLaneForKey,
  laneKillOpponent,
  moveEnemy,
  placeEnemies,
  readDraft
} from './draft-session'
import {
  SIMULATION_SAMPLE_NAMES,
  canSimulateDraft,
  emptyDraftSimulation,
  readSimulatedDraft,
  sampleDraftSimulation,
  simulatedPlayer,
  type DraftSimulation
} from './draft-simulation'
import { draftTraits } from './draft-traits'
import { officialPatch } from './patch-label'
import { draftRolePosition, renderRoleLabel } from './select-renderers'

const props = defineProps<{ shown: boolean }>()
const { t, i18next } = useTranslation()
const text = (key: string) => t('championPool.bp.' + key)
const roleLabel = (role: DraftRole) => t('championPool.roles.' + role)
const league = useLeagueClientStore()
const extra = useExtraAssetsStore()
const api = useInstance(ChampionPoolRenderer)
const active = ref(true)
const liveDuration = ref(false)
const simulatedDuration = ref(false)
onActivated(() => {
  active.value = true
})
onDeactivated(() => {
  active.value = false
})

const championPool = useChampionPoolStore()
// Kept after champ select ends, so the recommendation stays readable in game.
const session = computed(() => championPool.draftSession)
const keptDraft = computed(
  () => session.value !== null && session.value !== league.champSelect.session
)
const simulation = ref<DraftSimulation | null>(null)
const simulating = computed(() => simulation.value !== null)
// Teammates a sample names by Riot ID are read as those real players.
const playerAccounts = usePlayerAccounts(
  () =>
    simulation.value
      ? DRAFT_ROLES.flatMap((lane) => simulatedPlayer(simulation.value!, lane) ?? [])
      : [],
  () => props.shown && active.value
)
const simulationEditorOpen = ref(false)
const showDuration = computed({
  get: () => (simulating.value ? simulatedDuration.value : liveDuration.value),
  set: (value: boolean) => {
    if (simulating.value) simulatedDuration.value = value
    else liveDuration.value = value
  }
})
const canSimulate = computed(() =>
  canSimulateDraft(league.champSelect.session !== null, league.gameflow.phase)
)
watch(
  [canSimulate, () => active.value && props.shown],
  ([canUse, visible]) => {
    if (!canUse || !visible) exitSimulation()
  },
  { flush: 'sync' }
)
const draft = computed(() =>
  simulation.value
    ? readSimulatedDraft(simulation.value, playerAccounts.puuid)
    : readDraft(session.value)
)
// Enemy and ally rows exist during champ select and for the draft kept after it.
const showDraftRows = computed(() => simulating.value || session.value !== null)
const sessionKey = computed(() =>
  session.value ? `${session.value.id}:${session.value.gameId}` : null
)
const manualRole = ref<DraftRole | null>(null)
const selectedManualRole = computed({
  get: () => (simulation.value ? simulation.value.role : manualRole.value),
  set: (role: DraftRole | null) => {
    if (simulation.value) simulation.value = { ...simulation.value, role }
    else manualRole.value = role
  }
})
const role = computed(() => draft.value.assignment ?? selectedManualRole.value)
// Lanes the user confirmed for enemy champions; the rest are placeholders in pick order.
// A simulation has its own, so leaving it restores the kept draft's lanes.
const draftMarks = ref<EnemyMarks>({})
const simulationMarks = ref<EnemyMarks>({})
const marks = computed({
  get: () => (simulating.value ? simulationMarks.value : draftMarks.value),
  set: (value: EnemyMarks) => {
    if (simulating.value) simulationMarks.value = value
    else draftMarks.value = value
  }
})
const editing = ref(false)
const confirmDiscard = ref(false)
watch(
  [sessionKey, simulating],
  ([key], [previousKey]) => {
    if (key !== previousKey) {
      manualRole.value = null
      draftMarks.value = {}
    }
    simulationMarks.value = {}
    picked.value = null
    editing.value = false
    confirmDiscard.value = false
  },
  { flush: 'sync' }
)
watch(
  () => draft.value.enemies,
  (visible) => {
    if (picked.value !== null && !visible.includes(picked.value)) picked.value = null
    for (const id of Object.keys(marks.value)) {
      if (!visible.includes(Number(id))) delete marks.value[Number(id)]
    }
  },
  { flush: 'sync' }
)
const roleOptions = computed(() => DRAFT_ROLES.map((value) => ({ value, label: roleLabel(value) })))
// Chosen values read as body text; the placeholder keeps Naive's muted colour, so 「未选择」 never
// looks like a chosen lane.
const selectTheme = {
  peers: {
    InternalSelection: {
      textColor: 'var(--la-color-text-primary)',
      arrowColor: 'var(--la-color-text-primary)'
    }
  }
}
const enemyLanes = computed(() => placeEnemies(draft.value.enemies, marks.value))
// The matchup is the enemy the user confirmed in their own lane, never a pick-order placeholder.
const opponentId = computed(
  () =>
    enemyLanes.value.find((slot) => slot.lane === role.value && slot.confirmed)?.championId ?? null
)
// Keyboard and click path for the same move as drag and drop: pick an enemy, then a lane.
const picked = ref<number | null>(null)
const dragged = ref<number | null>(null)
const dropTarget = ref<DraftRole | null>(null)
// Read out by screen readers after every move (drag, click or keyboard); never shown.
const laneAnnouncement = ref('')
function placeEnemy(id: number, lane: DraftRole) {
  marks.value = moveEnemy(draft.value.enemies, marks.value, id, lane)
  picked.value = null
  laneAnnouncement.value = t('championPool.bp.movedLane', {
    name: championName(id),
    role: roleLabel(lane)
  })
}
// Grip keys move the card like a drop would; focus follows the card to its new lane.
async function moveEnemyByKey(slot: EnemyLane, event: KeyboardEvent) {
  const target = enemyLaneForKey(slot.lane, event.key)
  if (target === undefined || slot.championId === null) return
  event.preventDefault()
  if (target === null) return
  const grid = (event.currentTarget as HTMLElement).closest('.bp-grid')
  const id = slot.championId
  placeEnemy(id, target)
  await nextTick()
  grid?.querySelector<HTMLButtonElement>(`[data-enemy-grip="${id}"]`)?.focus()
}
function pickOrPlace(slot: EnemyLane) {
  if (picked.value === null) picked.value = slot.championId
  // Clicking the picked enemy again confirms it where it stands.
  else placeEnemy(picked.value, slot.lane)
}
function placePicked(lane: DraftRole) {
  if (picked.value !== null) placeEnemy(picked.value, lane)
}
function onDragStart(id: number, event: DragEvent) {
  dragged.value = id
  picked.value = null
  event.dataTransfer?.setData('text/plain', String(id))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
function onDragOver(lane: DraftRole, event: DragEvent) {
  if (dragged.value === null) return
  dropTarget.value = lane
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}
function onDragEnd() {
  dragged.value = null
  dropTarget.value = null
}
function dropOn(lane: DraftRole) {
  if (dragged.value !== null) placeEnemy(dragged.value, lane)
  onDragEnd()
}
// Name, lane and state only: how to move a card is said once for the row (bp-enemy-move-keys).
function enemyLabel(slot: EnemyLane) {
  return t('championPool.bp.enemyLaneLabel', {
    name: championName(slot.championId!),
    role: roleLabel(slot.lane),
    status: text(slot.confirmed ? 'laneConfirmed' : 'laneTentative')
  })
}
const samples: Partial<Record<number, readonly [string, string]>> = SIMULATION_SAMPLE_NAMES
const useChineseNames = computed(() => i18next.language.startsWith('zh'))
function simulationChampionName(id: number) {
  const publicHero = extra.heroListMap[id]
  const fallback = samples[id]
  return (
    league.gameData.champions[id]?.name ||
    (useChineseNames.value
      ? publicHero?.name || fallback?.[0]
      : fallback?.[1] || publicHero?.alias) ||
    t('championPool.bp.unknownChampion')
  )
}
const championName = (id: number) =>
  simulating.value
    ? simulationChampionName(id)
    : (league.gameData.champions[id]?.name ?? t('championPool.bp.unknownChampion'))
const simulationOptions = computed(() =>
  [
    ...new Set(
      [
        ...Object.keys(samples),
        ...Object.keys(extra.heroListMap),
        ...Object.keys(league.gameData.champions)
      ].map(Number)
    )
  ]
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    // The sample names also find a champion when the client is not connected.
    .map((value) => ({
      value,
      label: simulationChampionName(value),
      championId: value,
      keywords: samples[value] ?? []
    }))
)
function replaceSimulation(next: DraftSimulation) {
  if (!simulation.value || !canSimulate.value) return
  marks.value = {}
  picked.value = null
  simulation.value = next
}
function loadSimulationExample(number: 1 | 2) {
  if (!simulation.value || !canSimulate.value) return
  const example = sampleDraftSimulation(number)
  replaceSimulation(example.draft)
  marks.value = example.enemyRoles
  simulatedDuration.value = example.showDuration
  simulationEditorOpen.value = false
}
function openSimulationEditor() {
  if (!canSimulate.value || savingPool.value || loadingPool.value) return
  if (!simulation.value) {
    simulation.value = emptyDraftSimulation(manualRole.value ?? savedRole.value)
    simulatedDuration.value = liveDuration.value
  }
  simulationEditorOpen.value = true
}
function exitSimulation() {
  simulationEditorOpen.value = false
  simulation.value = null
}
// Shown only when there is an opponent: it names whom the lane kill rate is against.
const matchupStatus = computed(() => {
  if (opponentId.value)
    return t('championPool.bp.matchup', { name: championName(opponentId.value) })
  const slot = enemyLanes.value.find((item) => item.lane === role.value)
  return slot?.championId
    ? t('championPool.bp.tentativeMatchup', { name: championName(slot.championId) })
    : null
})

const pools = ref<PoolPreferences['pools']>({ TOP: [], JUNGLE: [], MID: [], ADC: [], SUP: [] })
const pool = computed(() => (role.value ? pools.value[role.value] : []))
// The stored lane only seeds a new simulation; the page itself starts with no lane chosen.
const savedRole = ref<DraftRole | null>(null)
const loadingPool = ref(true)
const storageError = ref(false)
let loadGeneration = 0
async function loadPreferences() {
  const token = ++loadGeneration
  loadingPool.value = true
  storageError.value = false
  try {
    const result = await api.getPreferences()
    if (token !== loadGeneration) return
    if (result.status === 'ready') {
      pools.value = result.data.pools
      savedRole.value = result.data.lastRole
    } else storageError.value = true
  } catch {
    if (token === loadGeneration) storageError.value = true
  } finally {
    if (token === loadGeneration) loadingPool.value = false
  }
}
watch(
  () => active.value && props.shown,
  (shown) => {
    if (shown) void loadPreferences()
  },
  { immediate: true }
)
const pendingPool = ref<number[]>([])
const savingPool = ref(false)
const saveError = ref(false)
const championOptions = computed(() =>
  [
    ...new Set([...Object.values(league.gameData.champions).map((c) => c.id), ...pendingPool.value])
  ].map((value) => ({ value, label: championName(value), championId: value }))
)
const editButton = ref<InstanceType<typeof NButton> | null>(null)
const discardButton = ref<InstanceType<typeof NButton> | null>(null)
const poolChanged = computed(
  () =>
    pendingPool.value.length !== pool.value.length ||
    pendingPool.value.some((id, index) => id !== pool.value[index])
)
function startEditing() {
  if (!role.value || editing.value) return
  pendingPool.value = [...pool.value]
  saveError.value = false
  confirmDiscard.value = false
  editing.value = true
}
// 取消 with changes asks first; without changes it simply closes.
async function cancelEditing() {
  if (!poolChanged.value) return finishEditing()
  confirmDiscard.value = true
  await nextTick()
  ;(discardButton.value?.$el as HTMLElement | undefined)?.focus()
}
// Closing the editor hands focus back to 「编辑英雄池」 instead of dropping it on the page.
async function finishEditing() {
  editing.value = false
  confirmDiscard.value = false
  saveError.value = false
  await nextTick()
  ;(editButton.value?.$el as HTMLElement | undefined)?.focus()
}
watch(role, () => {
  editing.value = false
  confirmDiscard.value = false
  saveError.value = false
})
async function savePool() {
  const lane = role.value
  if (!lane || !editing.value || savingPool.value || simulation.value) return
  savingPool.value = true
  saveError.value = false
  confirmDiscard.value = false
  try {
    const result = await api.savePool(lane, pendingPool.value)
    if (result.status === 'ready') {
      pools.value = result.data.pools
      savedRole.value = result.data.lastRole
      void finishEditing()
    } else saveError.value = true
  } catch {
    saveError.value = true
  } finally {
    savingPool.value = false
  }
}

// In simulation the pool still belongs to the signed-in player, so their history applies.
const selfPuuid = computed(
  () =>
    (!simulation.value && draft.value.allies.find((a) => a.self)?.puuid) ||
    league.summoner.me?.puuid ||
    ''
)
const poolRows = computed<DraftMetricTarget[]>(() => {
  const lane = role.value
  if (!lane) return []
  const target = laneKillOpponent(lane, opponentId.value, lane)
  // Banned or picked champions move after the playable ones; the sort keeps pool order within each.
  return pool.value
    .map((championId) => ({
      championId,
      role: lane,
      opponent: unavailable(championId) ? null : target
    }))
    .sort((a, b) => Number(unavailable(a.championId)) - Number(unavailable(b.championId)))
})
const allySlots = computed(() => {
  const rows = draft.value.allies.map((member) => {
    const lane = member.role ?? (member.self ? role.value : null)
    const taggedEnemy = draft.value.enemies.find((id) => lane && marks.value[id] === lane) ?? null
    const target =
      lane && taggedEnemy ? laneKillOpponent(lane, taggedEnemy, marks.value[taggedEnemy]) : null
    return {
      key: 'ally-' + member.cellId,
      championId: member.championId,
      puuid: member.puuid,
      player: simulation.value ? simulatedPlayer(simulation.value, lane) : null,
      role: lane,
      self: member.self,
      metric:
        member.championId && lane
          ? { championId: member.championId, role: lane, opponent: target }
          : null
    }
  })
  const order = (lane: DraftRole | null) => (lane ? DRAFT_ROLES.indexOf(lane) : DRAFT_ROLES.length)
  if (rows.length && rows.some((row) => !row.role))
    return rows.sort((a, b) => order(a.role) - order(b.role))
  for (const lane of DRAFT_ROLES) {
    if (!rows.some((r) => r.role === lane))
      rows.push({
        key: 'slot-' + lane,
        role: lane,
        self: false,
        championId: null,
        puuid: '',
        player: null,
        metric: null
      })
  }
  return rows.sort((a, b) => order(a.role) - order(b.role))
})
const allyLabel = (lane: DraftRole | null, self: boolean, player: string | null) => {
  const label = lane ? roleLabel(lane) : text('unknownRole')
  if (self) return t('championPool.bp.mySlot', { role: label })
  return player ? t('championPool.bp.playerSlot', { role: label, player }) : label
}
// Ally cards only count while their row is on screen.
const metricTargets = () => [
  ...poolRows.value,
  ...(showDraftRows.value ? allySlots.value.flatMap((a) => (a.metric ? [a.metric] : [])) : [])
]
// null follows OP.GG's newest patch, so a new patch is picked up without a stale pin.
const patchChoice = ref<string | null>(null)
const metrics = useDraftMetrics(
  metricTargets,
  () => props.shown && active.value,
  () => showDuration.value,
  () => patchChoice.value
)
// OP.GG names a patch by the client's number; the page shows the official one (design-spec §4.7).
const patchOptions = computed(() =>
  (metrics.patches() ?? []).map((patch) => ({ value: patch, label: officialPatch(patch) }))
)
const selectedPatch = computed({
  get: () => patchChoice.value ?? metrics.patches()?.[0] ?? null,
  set: (value: string | null) => {
    patchChoice.value = !value || value === metrics.patches()?.[0] ? null : value
  }
})
watch(
  () => metrics.patches(),
  (list) => {
    // OP.GG rotates old patches out; fall back to the newest instead of requesting a gone one.
    if (list && patchChoice.value && !list.includes(patchChoice.value)) patchChoice.value = null
  }
)
const historyWindow = ref<HistoryWindow>(100)
const historyOptions = computed(() =>
  HISTORY_WINDOWS.map((value) => ({
    value,
    label: t('championPool.bp.historyWindow', { count: value })
  }))
)
const historyData = useDraftHistory(
  () => [selfPuuid.value, ...(showDraftRows.value ? allySlots.value.map((a) => a.puuid) : [])],
  () => props.shown && active.value,
  () => historyWindow.value,
  () => sessionKey.value
)
const historyCell = (puuid: string, lane: DraftRole | null, id: number | null) =>
  historyData.cell(puuid, lane, id)
// A named teammate's history waits for their account instead of reading as missing.
const allyHistory = (slot: (typeof allySlots.value)[number]) =>
  slot.player && !slot.puuid && slot.role && slot.championId
    ? playerAccounts.cell(slot.player)
    : historyCell(slot.puuid, slot.role, slot.championId)
// Every history cell on screen, pool and allies alike.
const historyCells = computed(() => [
  ...poolRows.value.map((row) => historyCell(selfPuuid.value, row.role, row.championId)),
  ...(showDraftRows.value ? allySlots.value.map(allyHistory) : [])
])
const statsLoading = computed(
  () =>
    !loadingPool.value &&
    (metricTargets().some(
      (row) =>
        metrics.loading(row.role) ||
        metrics.laneKill(row) === 'loading' ||
        (showDuration.value && metrics.duration(row).state === 'loading')
    ) ||
      historyCells.value.some((cell) => cell.state === 'loading'))
)
function retryStats() {
  metrics.retry()
  historyData.retry()
  playerAccounts.retry()
}
const statsRetryable = () =>
  metrics.hasFailed() || historyData.hasFailed() || playerAccounts.hasFailed()
const canRetryReads = computed(() => storageError.value || statsRetryable())
// One line naming every part that could not be read. History that cannot be read at all (no
// signed-in client) is named too, but only a failed read offers 重试.
const readFailure = computed(() => {
  const parts: string[] = []
  if (storageError.value) parts.push(text('readPart.pool'))
  if (metrics.hasFailed()) parts.push(text('readPart.opgg'))
  if (
    historyData.hasFailed() ||
    playerAccounts.hasFailed() ||
    historyCells.value.some((cell) => cell.state === 'unavailable')
  )
    parts.push(text('readPart.history'))
  if (!parts.length) return null
  const list = new Intl.ListFormat(i18next.language, { type: 'conjunction' }).format(parts)
  // Chinese text keeps a space before Latin words (「无法读取 OP.GG 数据」), as elsewhere on the page.
  return t('championPool.bp.readFailed', { parts: list }).replace(
    /([\u3400-\u9fff])(?=[A-Za-z0-9])/g,
    '$1 '
  )
})
function retryReads() {
  if (storageError.value) void loadPreferences()
  if (statsRetryable()) retryStats()
}
function percent(value: number) {
  return new Intl.NumberFormat(i18next.language, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  }).format(value)
}
// Cell notes: blank while loading (the spinner sits by the pool title), 「—」 when there is no
// value, whether it failed (the notice above says so) or does not exist (design-spec §4.6).
// The blank is a no-break space so the row keeps its height.
const LOADING_NOTE = '\u00a0'
const NO_VALUE = '—'
function cardMetrics(row: DraftMetricTarget) {
  const win = metrics.win(row.role, row.championId)
  const laneKill = metrics.laneKill(row)
  const hasLaneKill = row.opponent !== null && row.opponent !== row.championId
  return {
    championId: row.championId,
    duration: showDuration.value ? metrics.duration(row) : undefined,
    // A rate goes in *Text; loading and no-value states go in *Note, set in plain weight.
    winText: win?.winRate != null ? percent(win.winRate) : undefined,
    winNote: win?.winRate != null ? undefined : metrics.loading(row.role) ? LOADING_NOTE : NO_VALUE,
    winGames: win?.games,
    winTone: rateTone(win?.winRate, WIN_RATE_EVEN_BAND),
    laneKillTone:
      hasLaneKill && typeof laneKill === 'number' ? rateTone(laneKill, LANE_KILL_EVEN_BAND) : null,
    laneKillText: hasLaneKill && typeof laneKill === 'number' ? percent(laneKill) : undefined,
    laneKillNote:
      hasLaneKill && typeof laneKill !== 'number'
        ? laneKill === 'loading' || metrics.loading(row.role)
          ? LOADING_NOTE
          : NO_VALUE
        : undefined
  }
}
const unavailable = (id: number) =>
  draft.value.banned.has(id) ||
  draft.value.enemies.includes(id) ||
  draft.value.allies.some((member) => !member.self && member.championId === id)
function candidateStatus(id: number) {
  if (draft.value.banned.has(id)) return text('banned')
  if (unavailable(id)) return text('occupied')
  return undefined
}
function tags(id: number) {
  const entry = draftTraits(id)
  if (!entry) return []
  const tags: string[] = []
  if (entry.carry) tags.push(text('carry'))
  if (entry.frontline && entry.frontline !== 'none') tags.push(text('frontline.' + entry.frontline))
  if (entry.damage) tags.push(text('damage.' + entry.damage))
  if (entry.control)
    tags.push(text(entry.control === 'none' ? 'noControl' : 'control.' + entry.control))
  return tags
}

// ---- Header settings: one row, folded into chips + 「筛选」 when it would not fit ----
const headerRoot = ref<HTMLElement | null>(null)
const settingsRoot = ref<HTMLElement | null>(null)
const settingsSummary = ref<HTMLElement | null>(null)
const settingsControls = ref<HTMLElement | null>(null)
const settingsButton = ref<InstanceType<typeof NButton> | null>(null)
const settingsFolded = ref(false)
const settingsOpen = ref(false)
const patchMenuOpen = ref(false)
const historyMenuOpen = ref(false)
// The header row uses the small 28 controls; the panel under the header the regular 34 ones.
const settingSize = computed(() => (settingsFolded.value ? 'medium' : 'small'))
type SettingChip = { key: string; label: string; clear?: () => void }
// What the folded row shows: the history range always, the rest only when changed.
const settingChips = computed<SettingChip[]>(() => {
  const chips: SettingChip[] = []
  if (patchChoice.value)
    chips.push({
      key: 'patch',
      label: officialPatch(patchChoice.value),
      clear: () => {
        patchChoice.value = null
      }
    })
  chips.push({
    key: 'history',
    label: t('championPool.bp.historyWindow', { count: historyWindow.value })
  })
  if (showDuration.value)
    chips.push({
      key: 'duration',
      label: text('duration.toggle'),
      clear: () => {
        showDuration.value = false
      }
    })
  return chips
})
// Width the unfolded settings need, measured whenever they are shown in the row.
let settingsWidth = 0
let headerFrame = 0
function measureHeader() {
  headerFrame = 0
  const root = headerRoot.value
  const controls = settingsControls.value
  if (!root || !controls || !root.isConnected) return
  const style = getComputedStyle(root)
  const available =
    root.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  if (available <= 0) return
  if (!settingsFolded.value) settingsWidth = controls.getBoundingClientRect().width
  if (!settingsWidth) return
  const gap = parseFloat(style.columnGap) || 0
  let needed = settingsWidth
  for (const item of Array.from(root.children) as HTMLElement[]) {
    if (item === settingsRoot.value || !item.offsetWidth) continue
    // Full width even when the source line is currently shortened.
    needed += Math.max(item.getBoundingClientRect().width, item.scrollWidth) + gap
  }
  // Folded, the row unfolds only with 16px to spare, so it does not flip at the boundary.
  settingsFolded.value = settingsFolded.value ? available < needed + 16 : available < needed - 0.5
}
function scheduleHeaderMeasure() {
  if (typeof requestAnimationFrame === 'undefined' || headerFrame) return
  headerFrame = requestAnimationFrame(measureHeader)
}
useResizeObserver(headerRoot, scheduleHeaderMeasure)
useResizeObserver(settingsControls, scheduleHeaderMeasure)
watch(
  [
    () => draft.value.assignment,
    canSimulate,
    simulating,
    () => patchOptions.value.length,
    () => i18next.language,
    settingsFolded
  ],
  () => nextTick(scheduleHeaderMeasure)
)
onBeforeUnmount(() => {
  if (headerFrame) cancelAnimationFrame(headerFrame)
})
async function openSettings(key?: string) {
  settingsOpen.value = true
  await nextTick()
  const panel = settingsControls.value
  const anchor = settingsRoot.value
  if (panel && anchor) {
    // The panel starts at the settings' left edge and shifts left to keep the 24 right margin.
    panel.style.left = '0px'
    const room = window.innerWidth - 24 - anchor.getBoundingClientRect().left
    panel.style.left = `${Math.min(0, room - panel.getBoundingClientRect().width)}px`
  }
  const target = key ? panel?.querySelector<HTMLElement>(`[data-setting="${key}"]`) : panel
  target
    ?.querySelector<HTMLElement>('input, button, [tabindex]:not([tabindex="-1"])')
    ?.focus({ preventScroll: true })
}
function closeSettings() {
  if (!settingsOpen.value) return
  if (settingsControls.value?.contains(document.activeElement))
    (settingsButton.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })
  settingsOpen.value = false
}
// The dropdown closes itself before Esc bubbles up here, so whether one was open is noted on the
// way down.
let menuOpenOnEscape = false
function noteOpenMenu() {
  menuOpenOnEscape = patchMenuOpen.value || historyMenuOpen.value
}
function onSettingsEscape(event: KeyboardEvent) {
  // An open dropdown closes first.
  if (!settingsFolded.value || !settingsOpen.value || menuOpenOnEscape) return
  event.stopPropagation()
  closeSettings()
}
onClickOutside(
  settingsControls,
  () => {
    if (settingsFolded.value && settingsOpen.value) closeSettings()
  },
  { ignore: [settingsSummary, '.v-binder-follower-container', '.n-popover'] }
)
watch(settingsFolded, () => {
  settingsOpen.value = false
})
</script>

<style scoped>
.bp-page {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
/* Original Akari TabbedPage header, always 34 (design-spec §3.4): 24px icon, 16/700 title, 24px
   sides, bottom border; the 28px controls sit 3px from the top and 2px above the border, and a
   row without controls keeps the same height. */
.bp-header {
  position: relative;
  z-index: 2;
  flex: none;
  box-sizing: border-box;
  min-height: 34px;
  padding: 3px 24px 2px;
  display: flex;
  align-items: center;
  gap: 8px 24px;
  flex-wrap: nowrap;
  line-height: 1.5;
}
.bp-header > * {
  flex: none;
  min-height: 28px;
}
h1,
h2,
p {
  margin: 0;
}
h1 {
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
}
.bp-heading,
.bp-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bp-title-icon {
  font-size: 24px;
}
p,
small {
  font-size: 12px;
}
/* Control labels are body text (design-spec §3.3): 14, left of their control. */
.inline-field {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px 8px;
  font-size: 14px;
  white-space: nowrap;
}
/* Naive's select fills its line by default, which would push it below its label. */
.inline-field :deep(.n-select) {
  flex: none;
  width: 128px;
}
/* Lane and patch pickers share their width with 组排分析 (member-analysis-visuals.css). */
.inline-field :deep(.bp-role-select) {
  width: var(--ma-select-role);
}
.inline-field :deep(.bp-patch-select) {
  width: var(--ma-select-patch);
}
/* Info-only tag (design-spec §3.4): 20 high, 12 type, light fill, no border. */
.auto-source {
  box-sizing: border-box;
  height: var(--ma-tag-height);
  padding: 0 6px;
  border-radius: var(--ma-radius-tag);
  background: var(--la-card-muted-surface);
  font-size: 12px;
  line-height: var(--ma-tag-height);
}
/* The one third-party source line the header keeps (design-spec §4.2), as secondary text. The
   header never wraps: when even the folded settings leave too little room (the narrowest window
   with 「模拟 BP」 and the lane picker), this line is shortened with 「…」, full text on hover. */
.bp-header > .bp-source {
  flex: 0 1 auto;
}
.bp-source {
  min-width: 0;
  margin-inline-start: auto;
  overflow: hidden;
  color: var(--ma-muted);
  line-height: 28px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bp-settings {
  position: relative;
  display: flex;
  align-items: center;
}
.bp-settings-controls {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px 16px;
}
/* Folded: the summary takes the row's spare room; chips scroll sideways inside it and hide when
   there is no room for one, while 「筛选」 stays in view. */
.bp-header > .bp-settings--folded {
  flex: 1 1 0;
}
.folded-summary {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.folded-summary > :deep(.n-button) {
  flex: none;
}
.folded-chips {
  container-type: inline-size;
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
}
.folded-chips::-webkit-scrollbar {
  display: none;
}
@container (max-width: 72px) {
  .folded-chip {
    visibility: hidden;
  }
}
.folded-chip {
  display: inline-flex;
  flex: none;
  height: 28px;
  box-sizing: border-box;
  align-items: center;
  border: 1px solid var(--ma-grid-strong);
  border-radius: 6px;
  font-size: 14px;
  white-space: nowrap;
}
.folded-chip button {
  display: inline-flex;
  height: 100%;
  align-items: center;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.folded-chip button:hover {
  background: var(--ma-hover);
}
.folded-chip button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
}
.folded-chip__remove {
  margin-left: -4px;
  padding: 0 6px !important;
  color: var(--ma-muted) !important;
}
/* The panel under the header: every setting at once, changes apply immediately. Labels in one
   column, controls aligned in the next. */
.bp-settings-controls--panel {
  position: absolute;
  z-index: 20;
  top: calc(100% + 8px);
  left: 0;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: max-content max-content;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 48px);
  padding: 12px;
  border: 1px solid var(--ma-grid-strong);
  border-radius: var(--ma-radius-control);
  background: var(--la-color-bg-primary);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.28);
}
.bp-settings-controls--panel > .inline-field {
  display: contents;
}
.bp-settings-controls--panel :deep(.n-switch) {
  justify-self: start;
}
.role-name {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.lane-label.role-name {
  display: flex;
}
.role-icon {
  font-size: 16px;
  flex: none;
}
.bp-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px 24px;
}
/* Design-spec §3.4: 16 from the header line to the first section; sections sit 24 apart, each
   rule 16 above its title. */
.bp-section {
  border-top: 1px solid var(--ma-grid);
  margin-top: 24px;
  padding-top: 16px;
}
/* A wide page (design-spec §7): the sections fill the width up to --ma-page-wide and sit in the
   middle beyond it; the header stays full width. */
.bp-body > * {
  max-width: var(--ma-page-wide);
  margin-inline: auto;
}
.bp-body > .bp-section:first-child {
  border-top: 0;
  margin-top: 0;
  padding-top: 0;
}
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-bottom: 12px;
}
/* Title and its note read as one unit; an empty note takes no room. */
.section-title {
  display: grid;
  line-height: 1.5;
}
.section-note {
  color: var(--ma-muted);
}
.section-note:not(:empty) {
  margin-top: 4px;
}
.pool-title-row {
  position: relative;
  display: inline-flex;
  align-items: center;
}
/* Beside the title, out of flow, so showing it never moves the heading. */
.stats-loading {
  position: absolute;
  top: 50%;
  left: calc(100% + 8px);
  transform: translateY(-50%);
}
.pool-notice {
  margin-bottom: 12px;
}
.bp-grid {
  display: grid;
  gap: 8px;
}
/* The five enemy lanes stay one row at every width; the cards stack avatar over name instead. */
.bp-enemy-grid {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
/* Recommendation and ally cards: five per row in the default window, at most five, and in narrow
   windows two or three, so each card keeps one line per metric (design-spec §8). Ally cards are as
   tall as their content, top-aligned. */
.bp-pool-grid,
.bp-ally-grid {
  grid-template-columns: repeat(
    auto-fill,
    minmax(min(100%, max(232px, calc((100% - 32px) / 5))), 1fr)
  );
}
.bp-ally-grid {
  align-items: start;
}
.enemy-lane {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  border-radius: 8px;
}
/* While a card is dragged, every lane that accepts it is outlined; the one under the pointer is solid. */
.bp-grid.dragging .enemy-lane {
  outline: 1px dashed var(--la-color-link);
  outline-offset: 3px;
}
.bp-grid.dragging .enemy-lane.drop-target {
  outline: 2px solid var(--la-color-link);
}
.lane-label {
  font-size: 12px;
}
.enemy-card {
  position: relative;
  flex: 1;
  box-sizing: border-box;
  color: inherit;
  background: var(--la-card-surface-90);
  border: 1px solid var(--ma-grid-strong);
  border-radius: 8px;
  font: inherit;
  text-align: start;
  padding: 8px;
  min-height: 54px;
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-wrap: anywhere;
}
.enemy-text {
  display: grid;
  min-width: 0;
  line-height: 1.4;
}
.enemy-card small {
  color: var(--ma-muted);
  font-size: 12px;
  white-space: nowrap;
}
button.enemy-card {
  cursor: pointer;
}
/* A draggable card: a grip at the leading edge plus the pick button filling the rest. */
.enemy-draggable {
  padding-inline-start: 4px;
  gap: 4px;
  cursor: grab;
}
.enemy-draggable:active {
  cursor: grabbing;
}
/* The card being dragged stays in place, faded and outlined; no shadow. */
.enemy-draggable.lifted {
  opacity: 0.5;
  outline: 1px solid var(--la-color-link);
  outline-offset: -1px;
}
.enemy-grip {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 24px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: var(--ma-muted);
  font: inherit;
  cursor: grab;
}
.enemy-grip:hover {
  color: var(--la-color-text-primary);
}
.enemy-grip:active {
  cursor: grabbing;
}
.enemy-grip:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 0;
  color: var(--la-color-text-primary);
}
.enemy-pick {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  align-self: stretch;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  overflow-wrap: anywhere;
  cursor: inherit;
}
/* A placeholder from pick order, not a confirmed lane. */
.enemy-card.tentative {
  border-style: dashed;
  background: transparent;
}
/* The card keeps its own surface and takes the hover layer on top. */
button.enemy-card:hover,
.enemy-draggable:hover {
  background-image: linear-gradient(var(--ma-hover), var(--ma-hover));
}
.enemy-draggable:has(.enemy-pick[aria-pressed='true']) {
  background: var(--ma-selected);
}
button.enemy-card:focus-visible,
.enemy-draggable:has(.enemy-pick:focus-visible) {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.enemy-pick:focus-visible {
  outline: none;
}
.enemy-icon {
  width: var(--ma-champion-size-tile);
  height: var(--ma-champion-size-tile);
  flex: none;
  border-radius: var(--ma-champion-portrait-radius);
}
.enemy-icon.placeholder {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  border: 1px dashed currentColor;
}
.empty-enemy {
  border-style: dashed;
  background: transparent;
}
/* Narrow lanes (a small window): the avatar above the name, so five lanes keep one row and a
   name breaks between words, not after every character. The grip stays at the leading edge. */
@container (max-width: 179.98px) {
  .enemy-card {
    align-items: flex-start;
  }
  .enemy-pick,
  .empty-enemy {
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
  }
}
.pool-editor {
  display: grid;
  gap: 8px;
  margin-bottom: 12px;
}
.pool-editor-row {
  display: flex;
  flex-wrap: wrap;
  align-items: start;
  gap: 8px;
}
.pool-editor-row > .pool-editor-select {
  flex: 1 1 240px;
  min-width: 0;
}
.pool-discard__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-height: 28px;
  font-size: 14px;
}
.pool-discard__actions {
  display: inline-flex;
  gap: 8px;
}
</style>
