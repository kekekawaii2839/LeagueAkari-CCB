<template>
  <div class="simulation-editor">
    <div class="simulation-actions">
      <!-- Sample drafts are development fixtures, not a player feature. -->
      <template v-if="isDev">
        <NButton size="small" @click="$emit('load-sample', 1)">{{ text('sample1') }}</NButton>
        <NButton size="small" @click="$emit('load-sample', 2)">{{ text('sample2') }}</NButton>
      </template>
      <NButton size="small" @click="$emit('reset')">{{ text('reset') }}</NButton>
      <NButton size="small" class="exit-button" @click="$emit('exit')">{{ text('exit') }}</NButton>
    </div>
    <div class="simulation-fields">
      <div v-for="field in fields" :key="field" class="field">
        <label :for="'bp-sim-' + field">{{ text('field.' + field) }}</label>
        <ChampionSelect
          :input-props="{ id: 'bp-sim-' + field, 'aria-label': text('field.' + field) }"
          :theme-overrides="selectionTheme"
          :value="simulation[field]"
          :options="optionsFor(field)"
          :placeholder="text('chooseChampion')"
          size="small"
          clearable
          multiple
          @update:value="
            (ids: number[]) => (simulation = updateSimulationList(simulation, field, ids))
          "
        />
      </div>
    </div>
    <h3 class="ma-group-title">{{ text('allies') }}</h3>
    <div class="simulation-allies">
      <div v-for="lane in DRAFT_ROLES" :key="lane" class="field">
        <label :for="'bp-sim-ally-' + lane" class="role-name"
          ><PositionIcon
            :position="draftRolePosition(lane)"
            class="role-icon"
            aria-hidden="true"
          /><span>{{ roleLabel(lane) }}</span></label
        >
        <ChampionSelect
          :input-props="{
            id: 'bp-sim-ally-' + lane,
            'aria-label': t('championPool.bp.simulation.allyRole', { role: roleLabel(lane) })
          }"
          :theme-overrides="selectionTheme"
          :value="simulation.allies[lane] ?? null"
          :options="optionsFor(lane)"
          :placeholder="text('chooseChampion')"
          size="small"
          clearable
          @update:value="
            (id: number | null) => (simulation = updateSimulationPick(simulation, lane, id))
          "
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { DRAFT_ROLES, type DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { useTranslation } from 'i18next-vue'
import { NButton } from 'naive-ui'

import ChampionSelect, {
  type ChampionSelectOption
} from '../member-analysis/components/ChampionSelect.vue'
import {
  SIMULATION_LIMITS,
  simulationBlocked,
  updateSimulationList,
  updateSimulationPick,
  type DraftSimulation
} from './draft-simulation'
import { draftRolePosition } from './select-renderers'

const props = defineProps<{
  championOptions: (ChampionSelectOption & { value: number })[]
}>()
const isDev = import.meta.env.DEV
defineEmits<{ 'load-sample': [number: 1 | 2]; reset: []; exit: [] }>()
const simulation = defineModel<DraftSimulation>({ required: true })
const { t } = useTranslation()
const selectionTheme = {
  peers: {
    InternalSelection: {
      textColor: 'var(--la-color-text-primary)',
      placeholderColor: 'var(--la-color-text-primary)',
      arrowColor: 'var(--la-color-text-primary)'
    }
  }
}
const text = (key: string) => t('championPool.bp.simulation.' + key)
const fields = ['enemies', 'bans'] as const
const roleLabel = (role: DraftRole) => t('championPool.roles.' + role)
function optionsFor(field: DraftRole | (typeof fields)[number]) {
  const blocked = simulationBlocked(simulation.value, field)
  const list = field === 'enemies' || field === 'bans' ? field : null
  const selected = list ? simulation.value[list] : []
  const atLimit = list && selected.length >= SIMULATION_LIMITS[list]
  return props.championOptions.map((option) => ({
    ...option,
    disabled: blocked.has(option.value) || (!!atLimit && !selected.includes(option.value))
  }))
}
</script>

<style scoped>
.simulation-editor {
  color: var(--la-color-text-primary);
}
.simulation-editor :deep(.n-button__content),
.simulation-editor :deep(.n-tag__content) {
  color: var(--la-color-text-primary);
}
h3 {
  margin: 0;
}
.simulation-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}
.exit-button {
  margin-inline-start: auto;
}
.simulation-fields,
.simulation-allies {
  display: grid;
  gap: 8px;
}
.simulation-fields {
  grid-template-columns: minmax(0, 1fr);
}
.simulation-allies {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 144px), 1fr));
}
.field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;
  min-width: 0;
}
.field :deep(.n-select) {
  width: 100%;
  min-width: 0;
}
.role-name {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}
.role-icon {
  font-size: 16px;
  flex: none;
}
h3 {
  margin-top: 12px;
  margin-bottom: 6px;
}
</style>
