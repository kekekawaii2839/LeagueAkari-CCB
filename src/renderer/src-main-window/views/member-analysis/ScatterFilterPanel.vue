<template>
  <div class="scatter-filter-panel">
    <div v-if="expanded" :id="fieldsId" class="scatter-filter-fields">
      <label class="member-field"
        >{{ text('member')
        }}<NSelect
          :value="modelValue.memberId"
          :options="[{ label: uiText('scatterAllMembers'), value: 'all' }, ...members]"
          @update:value="update({ memberId: $event })"
      /></label>
      <label class="champion-field"
        >{{ text('champion')
        }}<ChampionSelect
          :value="modelValue.champion"
          :options="championOptions"
          clearable
          @update:value="update({ champion: $event })"
      /></label>
      <label class="side-field"
        >{{ text('side')
        }}<NSelect
          :value="modelValue.side"
          :options="[
            { label: text('all'), value: 'all' },
            { label: text('blue'), value: 'Blue' },
            { label: text('red'), value: 'Red' }
          ]"
          @update:value="update({ side: $event })"
      /></label>
      <label class="outcome-field"
        >{{ text('outcome')
        }}<NSelect
          :value="modelValue.outcome"
          :options="[
            { label: text('all'), value: 'all' },
            { label: text('win'), value: 'win' },
            { label: text('loss'), value: 'loss' }
          ]"
          @update:value="update({ outcome: $event })"
      /></label>
      <label
        >{{ text('patchFrom')
        }}<NInput :value="modelValue.patchFrom" @update:value="update({ patchFrom: $event })"
      /></label>
      <label
        >{{ text('patchTo')
        }}<NInput :value="modelValue.patchTo" @update:value="update({ patchTo: $event })"
      /></label>
      <label
        >{{ text('dateFrom')
        }}<NInput
          :value="modelValue.dateFrom"
          placeholder="YYYY-MM-DD"
          @update:value="update({ dateFrom: $event })"
      /></label>
      <label
        >{{ text('dateTo')
        }}<NInput
          :value="modelValue.dateTo"
          placeholder="YYYY-MM-DD"
          @update:value="update({ dateTo: $event })"
      /></label>
      <label
        >{{ text('durationMin')
        }}<NInputNumber
          :value="modelValue.durationMin"
          :min="0"
          :max="180"
          @update:value="update({ durationMin: $event })"
      /></label>
      <label
        >{{ text('durationMax')
        }}<NInputNumber
          :value="modelValue.durationMax"
          :min="0"
          :max="180"
          @update:value="update({ durationMax: $event })"
      /></label>
      <label
        >{{ text('includeMembers')
        }}<NSelect
          :value="modelValue.includeMemberIds"
          :options="
            members.filter(
              (m) =>
                m.value !== modelValue.memberId && !modelValue.excludeMemberIds.includes(m.value)
            )
          "
          multiple
          @update:value="update({ includeMemberIds: $event })"
      /></label>
      <label
        >{{ text('excludeMembers')
        }}<NSelect
          :value="modelValue.excludeMemberIds"
          :options="
            members.filter(
              (m) =>
                m.value !== modelValue.memberId && !modelValue.includeMemberIds.includes(m.value)
            )
          "
          multiple
          @update:value="update({ excludeMemberIds: $event })"
      /></label>
      <label class="completeness-field"
        >{{ text('completeness')
        }}<NSelect
          :value="modelValue.completeness"
          :options="[
            { label: uiText('scatterAllObservations'), value: 'all' },
            { label: uiText('scatterCompletePairs'), value: 'metric-known' }
          ]"
          @update:value="update({ completeness: $event })"
      /></label>
    </div>
    <p v-if="active" class="scatter-filter-summary" role="status">{{ summary }}</p>
  </div>
</template>
<script setup lang="ts">
import { useMemberAnalysisChampionMatch } from './useMemberAnalysisChampionMatch'

import { computed } from 'vue'
import { NInput, NInputNumber, NSelect } from 'naive-ui'
import ChampionSelect from './components/ChampionSelect.vue'
import { hasScatterFilters, type ScatterFilters } from './scatter-filters'
import { uiText } from './ui-text'
const { championName, championOption } = useMemberAnalysisChampionMatch()
const championOptions = computed(() => props.champions.map(({ value }) => championOption(value)))
const props = defineProps<{
  modelValue: ScatterFilters
  expanded: boolean
  fieldsId: string
  members: { label: string; value: string }[]
  champions: { label: string; value: string }[]
}>()
const emit = defineEmits<{ 'update:modelValue': [value: ScatterFilters] }>()
const active = computed(() => hasScatterFilters(props.modelValue))
const text = (key: string) =>
  uiText(`versionTrend${key[0].toUpperCase()}${key.slice(1)}` as Parameters<typeof uiText>[0])
const update = (patch: Partial<ScatterFilters>) =>
  emit('update:modelValue', { ...props.modelValue, ...patch })
const summary = computed(() => {
  const f = props.modelValue
  const labels = props.members.filter((m) =>
    [f.memberId, ...f.includeMemberIds, ...f.excludeMemberIds].includes(m.value)
  )
  return [
    f.memberId === 'all' ? '' : labels.find((m) => m.value === f.memberId)?.label,
    f.champion && championName(f.champion),
    f.side === 'all' ? '' : text(f.side === 'Blue' ? 'blue' : 'red'),
    f.outcome === 'all' ? '' : text(f.outcome === 'win' ? 'win' : 'loss'),
    f.patchFrom || f.patchTo
      ? `${text('patchFrom')} ${f.patchFrom || '—'} → ${f.patchTo || '—'}`
      : '',
    f.dateFrom || f.dateTo ? `${f.dateFrom || '—'} → ${f.dateTo || '—'}` : '',
    f.durationMin !== null || f.durationMax !== null
      ? `${f.durationMin ?? '—'}–${f.durationMax ?? '—'} ${uiText('scatterMinutes')}`
      : '',
    f.includeMemberIds.length
      ? `${text('includeMembers')}：${labels
          .filter((m) => f.includeMemberIds.includes(m.value))
          .map((m) => m.label)
          .join('、')}`
      : '',
    f.excludeMemberIds.length
      ? `${text('excludeMembers')}：${labels
          .filter((m) => f.excludeMemberIds.includes(m.value))
          .map((m) => m.label)
          .join('、')}`
      : '',
    f.completeness === 'metric-known' ? uiText('scatterCompletePairs') : ''
  ]
    .filter(Boolean)
    .join(' · ')
})
</script>
<style scoped>
.scatter-filter-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--ma-muted);
  font-size: 12px;
}
/* Laid out like the trend page's filters: dropdowns take their kind's shared width
   (member-analysis-visuals.css); text and number fields keep 148. */
.scatter-filter-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 8px 12px;
}
.scatter-filter-fields label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 148px;
  max-width: 100%;
  font-size: 14px;
}
.scatter-filter-fields .member-field {
  width: var(--ma-select-member);
}
.scatter-filter-fields .champion-field {
  width: var(--ma-select-champion);
}
.scatter-filter-fields .side-field {
  width: var(--ma-select-side);
}
.scatter-filter-fields .outcome-field {
  width: var(--ma-select-outcome);
}
.scatter-filter-fields .completeness-field {
  width: var(--ma-select-completeness);
}
.scatter-filter-summary {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
