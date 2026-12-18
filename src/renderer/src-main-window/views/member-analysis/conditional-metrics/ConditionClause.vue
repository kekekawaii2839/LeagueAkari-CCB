<template>
  <NSelect
    ref="fieldSelect"
    class="ct-field"
    size="small"
    filterable
    :aria-label="uiText('conditionalFilterMetric')"
    :placeholder="uiText('conditionalTreeField')"
    :value="fieldValue"
    :options="fieldOptions"
    :filter="fieldFilter"
    :menu-props="metricMenuProps"
    :virtual-scroll="false"
    :consistent-menu-width="false"
    :show="open === fieldKey"
    @update:show="toggle(fieldKey, $event)"
    @update:value="setField"
  />
  <template v-if="clause.field === 'metric' && clause.metric === 'winRate'">
    <NRadioGroup
      size="small"
      :aria-label="uiText('conditionalOutcome')"
      :value="clause.low"
      @update:value="patch({ low: $event })"
    >
      <NRadioButton :value="1">{{ uiText('versionTrendWin') }}</NRadioButton>
      <NRadioButton :value="0">{{ uiText('versionTrendLoss') }}</NRadioButton>
    </NRadioGroup>
  </template>
  <template v-else-if="clause.field === 'metric' && clause.metric">
    <NSelect
      class="ct-operator"
      size="small"
      :style="{ width: operatorWidth }"
      :aria-label="uiText('conditionalOperator')"
      :value="clause.operator"
      :options="operatorOptions"
      :consistent-menu-width="false"
      @update:value="patch({ operator: $event })"
    />
    <!-- Values and their unit wrap as one piece. -->
    <span class="ct-value">
      <NInputNumber
        ref="lowInput"
        class="ct-number"
        size="small"
        :show-button="false"
        :placeholder="uiText(range ? 'conditionalLow' : 'conditionalValue')"
        :input-props="{ 'aria-label': uiText(range ? 'conditionalLow' : 'conditionalValue') }"
        :value="toInput(clause.low)"
        @update:value="patch({ low: fromInput($event) })"
      />
      <template v-if="range">
        <span class="ct-word" aria-hidden="true">–</span>
        <NInputNumber
          class="ct-number"
          size="small"
          :show-button="false"
          :placeholder="uiText('conditionalHigh')"
          :input-props="{ 'aria-label': uiText('conditionalHigh') }"
          :value="toInput(clause.high)"
          @update:value="patch({ high: fromInput($event) })"
        />
      </template>
      <span v-if="unit" class="ct-word">{{ unit }}</span>
    </span>
  </template>
  <template v-else-if="clause.field === 'champion' || clause.field === 'position'">
    <NRadioGroup
      size="small"
      :aria-label="uiText('conditionalTreeMatchLabel')"
      :value="clause.negate"
      @update:value="patch({ negate: $event })"
    >
      <NRadioButton :value="false">{{ uiText('conditionalTreeIs') }}</NRadioButton>
      <NRadioButton :value="true">{{ uiText('conditionalTreeIsNot') }}</NRadioButton>
    </NRadioGroup>
    <ChampionSelect
      v-if="clause.field === 'champion'"
      ref="valueSelect"
      class="ct-champions"
      size="small"
      multiple
      max-tag-count="responsive"
      :aria-label="uiText('conditionalChampionSelect')"
      :placeholder="uiText('conditionalChampionSelect')"
      :value="clause.champions"
      :options="championOptions"
      :show="open === valueKey"
      @update:show="toggle(valueKey, $event)"
      @update:value="patch({ champions: [...($event ?? [])] })"
    />
    <NSelect
      v-else
      ref="valueSelect"
      class="ct-role"
      size="small"
      :aria-label="uiText('conditionalTreeRole')"
      :placeholder="uiText('conditionalTreeRole')"
      :value="clause.role"
      :options="roleOptions"
      :render-label="renderRoleSelectLabel"
      :show="open === valueKey"
      @update:show="toggle(valueKey, $event)"
      @update:value="setRole"
    />
  </template>
</template>

<script setup lang="ts">
import { MemberAnalysisRoleSchema } from '@shared/shards/member-analysis'
import { NInputNumber, NRadioButton, NRadioGroup, NSelect, type SelectOption } from 'naive-ui'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import ChampionSelect from '../components/ChampionSelect.vue'
import { metricMatches, metricSelectGroups } from '../metrics'
import { analysisRoleName } from '../role-metric-copy'
import { renderRoleSelectLabel } from '../role-select-label'
import { uiText } from '../ui-text'
import { useMemberAnalysisChampionMatch } from '../useMemberAnalysisChampionMatch'
import {
  type Clause,
  type ClauseField,
  type PositionClause,
  type RowSubject,
  type TreeEditor,
  changeClauseField,
  clauseField
} from './condition-tree'
import { type Operator, rangeOperator } from './domain'
import { conditionalMetricId, conditionalMetricIds, conditionalMetricKey } from './metric-ids'
import { fitSelectWidth, metricCopy, operatorLabels } from './presentation'

// The row's field menu: the member choices, then the metrics in the one catalog order.
const metricMenuProps = { class: 'ma-conditional-metric-menu ma-select-menu ma-metric-select-menu' }

const props = defineProps<{
  clause: Clause
  /** The row's subject decides which fields fit; it is chosen before any clause. */
  subject: RowSubject
  member: string | null
  rowId: string
  editor: TreeEditor
  /** Which menu of the row is open: `field:<id>` or `value:<id>` concern this clause. */
  open: string | null
}>()
const emit = defineEmits<{ 'update:open': [key: string | null] }>()

type Focusable = { focus?: () => void } | null
const fieldSelect = ref<Focusable>(null)
const valueSelect = ref<Focusable>(null)
const lowInput = ref<Focusable>(null)
const fieldKey = computed(() => `field:${props.clause.id}`)
const valueKey = computed(() => `value:${props.clause.id}`)
const { championOption } = useMemberAnalysisChampionMatch()
// Keep a chosen champion selectable after the sample narrows, so the draft stays visible.
const championOptions = computed(() =>
  props.clause.field === 'champion'
    ? [
        ...new Set([
          ...props.editor.championsFor(props.subject === 'member' ? props.member : null),
          ...props.clause.champions
        ])
      ].map((name) => championOption(name))
    : []
)
function toggle(key: string, show: boolean) {
  if (show) emit('update:open', key)
  else if (props.open === key) emit('update:open', null)
}
// A menu opened for this clause also takes keyboard focus.
function focusOpen() {
  if (props.open === fieldKey.value) fieldSelect.value?.focus?.()
  else if (props.open === valueKey.value) valueSelect.value?.focus?.()
}
watch(() => props.open, focusOpen, { flush: 'post' })
onMounted(focusOpen)

const present = '@present'
const champion = '@champion'
const position = '@position'
const fieldValue = computed(() => {
  const field = clauseField(props.clause)
  return field === 'present'
    ? present
    : field === 'champion'
      ? champion
      : field === 'position'
        ? position
        : field && conditionalMetricId(field)
})
const fieldOptions = computed(() => {
  const current = clauseField(props.clause)
  const picks =
    props.subject === 'game'
      ? []
      : [
          {
            type: 'group' as const,
            key: 'member-choice',
            label: uiText('conditionalTreeMemberChoice'),
            children: [
              ...(props.subject === 'member'
                ? [{ value: present, label: uiText('conditionalTreePresent') }]
                : []),
              { value: champion, label: uiText('conditionalTreeChampion') },
              { value: position, label: uiText('conditionalTreePosition') }
            ]
          }
        ]
  // A 「本局」 row offers the whole-team metrics, a member row the member's own (design-spec §5).
  const scope = props.subject === 'game' ? 'team' : 'memberRow'
  const ids = conditionalMetricIds(scope).filter((id) => {
    const key = conditionalMetricKey(id, scope)!
    // Keep the clause's own metric listed even when it became the observed one.
    return key !== props.editor.target || key === current
  })
  return [...picks, ...metricSelectGroups(ids)]
})
// Metric options carry catalog ids; the clause keeps the computation's key.
const fieldScope = computed(() => (props.subject === 'game' ? 'team' : 'memberRow'))
const fieldFilter = (pattern: string, option: SelectOption) =>
  typeof option.value === 'string' && option.value.startsWith('@')
    ? String(option.label ?? '').includes(pattern)
    : metricMatches(pattern, String(option.value))
async function setField(value: string) {
  const field = (
    value === present
      ? 'present'
      : value === champion
        ? 'champion'
        : value === position
          ? 'position'
          : conditionalMetricKey(value, fieldScope.value)
  ) as ClauseField
  patchClause((clause) => changeClauseField(clause, field))
  emit('update:open', null)
  await nextTick()
  // Continue where the next choice is: the value list, or the number to type.
  if (field === 'champion' || field === 'position') emit('update:open', valueKey.value)
  else if (field !== 'present' && field !== 'winRate') lowInput.value?.focus?.()
}
function setRole(role: PositionClause['role']) {
  patch({ role })
  emit('update:open', null)
}

const operatorOptions = computed(() =>
  (Object.keys(operatorLabels) as Operator[]).map((value) => ({
    value,
    label: uiText(operatorLabels[value])
  }))
)
const operatorWidth = computed(() =>
  props.clause.field === 'metric'
    ? fitSelectWidth(operatorOptions.value, props.clause.operator, 80, 160)
    : undefined
)
const range = computed(
  () => props.clause.field === 'metric' && rangeOperator(props.clause.operator)
)
const unit = computed(() =>
  props.clause.field === 'metric' && props.clause.metric ? metricCopy(props.clause.metric).unit : ''
)
const toInput = (value: number | null) =>
  value !== null && unit.value === '%' ? Number((value * 100).toPrecision(14)) : value
const fromInput = (value: number | null) =>
  value !== null && unit.value === '%' ? value / 100 : value

const roleOptions = computed(() =>
  MemberAnalysisRoleSchema.options.map((role) => ({
    value: role,
    role,
    label: analysisRoleName(role)
  }))
)

function patchClause(update: (clause: Clause) => Clause) {
  props.editor.update(props.rowId, (node) =>
    node.kind === 'row'
      ? {
          ...node,
          clauses: node.clauses.map((clause) =>
            clause.id === props.clause.id ? update(clause) : clause
          )
        }
      : node
  )
}
function patch(values: Record<string, unknown>) {
  patchClause((clause) => ({ ...clause, ...values }) as Clause)
}
</script>
