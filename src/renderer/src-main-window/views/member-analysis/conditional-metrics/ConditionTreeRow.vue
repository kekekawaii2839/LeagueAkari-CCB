<template>
  <div
    :class="['ct-node', dropClass, { 'ct-dragging': editor.dragging === row.id }]"
    :data-ct-row="row.id"
  >
    <div class="ct-line ct-lead">
      <button
        type="button"
        class="ct-handle"
        draggable="true"
        :data-ct-drag="row.id"
        :aria-label="uiText('conditionalTreeDragHandle')"
        :title="uiText('conditionalTreeDragHandle')"
        aria-keyshortcuts="ArrowUp ArrowDown"
        @keydown="shiftByKey"
      >
        <NIcon :size="16"><DragHandleIcon /></NIcon>
      </button>
      <span class="ct-join">
        <NButton
          v-if="place && place.index > 0"
          class="ct-pill"
          size="small"
          round
          :aria-label="joinToggleLabel(place.logic)"
          :title="joinToggleLabel(place.logic)"
          @click="editor.toggleLogic(place.parent)"
        >
          {{ joinWord(place.logic) }}
        </NButton>
      </span>
      <NButton
        v-if="row.negate"
        size="small"
        secondary
        type="warning"
        :aria-label="uiText('conditionalTreeInclude')"
        :title="uiText('conditionalTreeInclude')"
        @click="editor.act(row.id, 'exclude')"
      >
        {{ uiText('conditionalTreeExcluded') }}
      </NButton>
      <NSelect
        v-if="!row.subject"
        ref="subjectSelect"
        v-bind="subjectProps"
        @update:show="toggle('subject', $event)"
        @update:value="setSubject"
      />
      <span v-else class="ct-phrase">
        <CopySentence
          :text="uiText(bare ? 'conditionalTreeRowLeadBare' : 'conditionalTreeRowLead')"
        >
          <template #subject>
            <NSelect
              ref="subjectSelect"
              v-bind="subjectProps"
              @update:show="toggle('subject', $event)"
              @update:value="setSubject"
            />
          </template>
          <template #field>
            <ConditionClause
              :clause="row.clauses[0]"
              :subject="row.subject"
              :member="row.member"
              :row-id="row.id"
              :editor="editor"
              :open="open"
              @update:open="open = $event"
            />
          </template>
        </CopySentence>
      </span>
      <!-- Kept together and right-aligned, also when the line wraps. -->
      <span class="ct-tail">
        <span :class="status?.state === 'active' ? 'ct-status' : 'ct-status ct-pending'">
          {{ statusText }}
        </span>
        <NButton
          v-if="row.subject && place"
          size="small"
          round
          dashed
          type="primary"
          :title="uiText('conditionalTreeBranchHint', { logic: joinWord(otherLogic(place.logic)) })"
          @click="editor.act(row.id, 'branch')"
        >
          {{ uiText('conditionalTreeBranch', { logic: joinWord(otherLogic(place.logic)) }) }}
        </NButton>
        <NDropdown trigger="click" :options="moreOptions" @select="more">
          <NButton quaternary circle size="small" :aria-label="uiText('conditionalTreeMore')">
            <template #icon>
              <NIcon><MoreHorizontal20Regular /></NIcon>
            </template>
          </NButton>
        </NDropdown>
        <NButton
          quaternary
          circle
          size="small"
          :aria-label="uiText('conditionalRemove')"
          @click="editor.act(row.id, 'remove')"
        >
          <template #icon>
            <NIcon><Delete20Regular /></NIcon>
          </template>
        </NButton>
      </span>
    </div>
    <template v-if="row.subject">
      <div v-for="clause in row.clauses.slice(1)" :key="clause.id" class="ct-line ct-sub">
        <NButton
          class="ct-pill"
          size="small"
          round
          :aria-label="joinToggleLabel(row.join)"
          :title="joinToggleLabel(row.join)"
          @click="patch({ join: otherLogic(row.join) })"
        >
          {{ joinWord(row.join) }}
        </NButton>
        <ConditionClause
          :clause="clause"
          :subject="row.subject"
          :member="row.member"
          :row-id="row.id"
          :editor="editor"
          :open="open"
          @update:open="open = $event"
        />
        <span class="ct-tail">
          <span v-if="editor.clauses.get(clause.id) !== 'live'" class="ct-status ct-pending">
            {{
              uiText(
                editor.clauses.get(clause.id) === 'target'
                  ? 'conditionalTreeTargetConflict'
                  : 'conditionalTreeIncomplete'
              )
            }}
          </span>
          <NButton
            quaternary
            circle
            size="small"
            :aria-label="uiText('conditionalRemove')"
            @click="removeClause(clause.id)"
          >
            <template #icon>
              <NIcon><Delete20Regular /></NIcon>
            </template>
          </NButton>
        </span>
      </div>
      <div
        v-if="(row.subject === 'any' || row.subject === 'all') && clauseField(row.clauses[0])"
        class="ct-line ct-sub"
      >
        <NButton text type="primary" size="small" @click="addClause">
          {{
            uiText(
              row.subject === 'any' ? 'conditionalTreeAddClauseAny' : 'conditionalTreeAddClauseAll'
            )
          }}
        </NButton>
      </div>
    </template>
    <p v-if="anyNot" class="ct-note ct-pending">
      {{ uiText('conditionalTreeAnyNotHint') }}
      <NButton text type="primary" size="small" @click="noMember">
        {{ uiText('conditionalTreeAnyNotFix') }}
      </NButton>
    </p>
  </div>
</template>

<script setup lang="ts">
import {
  Delete20Regular,
  ReOrderDotsVertical20Regular as DragHandleIcon,
  MoreHorizontal20Regular
} from '@vicons/fluent'
import { NButton, NDropdown, NIcon, NSelect, type SelectOption } from 'naive-ui'
import { computed, h, nextTick, onMounted, ref } from 'vue'

import { uiText } from '../ui-text'
import ConditionClause from './ConditionClause.vue'
import CopySentence from './CopySentence'
import {
  type NodeAction,
  type RowSubject,
  type TreeEditor,
  type TreeLogic,
  type TreeRow,
  changeSubject,
  clauseField,
  newClause,
  otherLogic
} from './condition-tree'
import { fitSelectWidth, joinWord, nodeMenuOptions, subjectLabel } from './presentation'

const props = defineProps<{ row: TreeRow; editor: TreeEditor }>()
/** The row's open menu: its subject, or a clause's `field:<id>` / `value:<id>`. */
const open = ref<string | null>(null)
const subjectSelect = ref<{ focus?: () => void } | null>(null)
function toggle(key: string, show: boolean) {
  if (show) open.value = key
  else if (open.value === key) open.value = null
}

const place = computed(() => props.editor.place(props.row.id))
const status = computed(() => props.editor.status.get(props.row.id))
const statusText = computed(() =>
  status.value?.state === 'active'
    ? uiText(props.row.negate ? 'conditionalTreeKept' : 'conditionalTreeHits', {
        count: status.value.hits
      })
    : status.value?.state === 'target'
      ? uiText('conditionalTreeTargetConflict')
      : uiText('conditionalTreeIncomplete')
)
const dropClass = computed(() =>
  props.editor.drop?.id === props.row.id ? `ct-drop-${props.editor.drop.zone}` : null
)
const joinToggleLabel = (logic: TreeLogic) =>
  uiText('conditionalTreeJoinToggle', { logic: joinWord(logic), next: joinWord(otherLogic(logic)) })
/** “Member A is present” reads without the possessive. */
const bare = computed(() => props.row.clauses[0]?.field === 'present')

type SubjectOption = SelectOption & { hint?: string }
const subjectValue = computed(() =>
  props.row.subject === 'member'
    ? `member:${props.row.member}`
    : props.row.subject
      ? `@${props.row.subject}`
      : null
)
const subjectOptions = computed((): SubjectOption[] => [
  ...(['game', 'any', 'all'] as const).map((subject) => ({
    value: `@${subject}`,
    label: subjectLabel(subject, null),
    hint: uiText(
      subject === 'game'
        ? 'conditionalTreeThisGameHint'
        : subject === 'any'
          ? 'conditionalTreeAnyMemberHint'
          : 'conditionalTreeEveryMemberHint'
    )
  })),
  {
    type: 'group',
    key: 'members',
    label: uiText('conditionalTreeNamedMember'),
    // Keep a chosen member selectable after the sample narrows, so the condition stays visible.
    children: [...new Set([...props.editor.members, props.row.member ?? ''])]
      .filter(Boolean)
      .map((member) => ({
        value: `member:${member}`,
        label: member,
        hint: uiText('conditionalTreeMemberGames', {
          count: props.editor.memberGames.get(member) ?? 0
        })
      }))
  }
])
const subjectProps = computed(() => ({
  class: 'ct-subject',
  size: 'small' as const,
  style: {
    width: subjectValue.value
      ? fitSelectWidth(subjectOptions.value, subjectValue.value, 96)
      : undefined
  },
  'aria-label': uiText('conditionalTreeRowSubject'),
  placeholder: uiText('conditionalTreeSubject'),
  value: subjectValue.value,
  options: subjectOptions.value,
  consistentMenuWidth: false,
  menuProps: { class: 'ma-condition-subject-menu ma-select-menu' },
  renderLabel: (option: SubjectOption) =>
    h('span', { class: 'ct-option' }, [
      h('span', String(option.label ?? '')),
      option.hint ? h('span', { class: 'ct-option-hint' }, option.hint) : null
    ]),
  renderTag: ({ option }: { option: SelectOption }) => String(option.label ?? ''),
  show: open.value === 'subject'
}))
async function setSubject(value: string) {
  const [subject, member] = value.startsWith('member:')
    ? (['member', value.slice('member:'.length)] as const)
    : ([value.slice(1) as RowSubject, null] as const)
  props.editor.update(props.row.id, (node) =>
    node.kind === 'row' ? changeSubject(node, subject, member) : node
  )
  open.value = null
  await nextTick()
  // Choosing whom a new row is about leads straight to what it says about them.
  const first = props.row.clauses[0]
  if (first && !clauseField(first)) open.value = `field:${first.id}`
}

function patch(values: Partial<TreeRow>) {
  props.editor.update(props.row.id, (node) => ({ ...node, ...values }) as TreeRow)
}
async function addClause() {
  const clause = newClause()
  patch({ clauses: [...props.row.clauses, clause] })
  await nextTick()
  open.value = `field:${clause.id}`
}
function removeClause(id: string) {
  const clauses = props.row.clauses.filter((clause) => clause.id !== id)
  patch({ clauses: clauses.length ? clauses : [newClause()] })
}

/** “Any member is not X” holds when one member is not X; it rarely means “no member is X”. */
const anyNot = computed(() => {
  const [clause, ...rest] = props.row.clauses
  return (
    props.row.subject === 'any' &&
    !rest.length &&
    (clause?.field === 'champion' || clause?.field === 'position') &&
    clause.negate
  )
})
function noMember() {
  patch({
    negate: !props.row.negate,
    clauses: props.row.clauses.map((clause) =>
      clause.field === 'champion' || clause.field === 'position'
        ? { ...clause, negate: false }
        : clause
    )
  })
}

const moreOptions = computed(() => nodeMenuOptions(props.row, place.value))
function more(key: string) {
  if (key === 'clause') addClause()
  else props.editor.act(props.row.id, key as NodeAction)
}
function shiftByKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  props.editor.act(props.row.id, event.key === 'ArrowUp' ? 'up' : 'down')
}

onMounted(async () => {
  if (props.editor.opening !== props.row.id) return
  props.editor.opened(props.row.id)
  open.value = 'subject'
  await nextTick()
  subjectSelect.value?.focus?.()
})
</script>
