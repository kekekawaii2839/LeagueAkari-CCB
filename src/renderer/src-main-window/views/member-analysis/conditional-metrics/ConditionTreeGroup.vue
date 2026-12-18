<template>
  <div
    :class="['ct-node', { 'ct-dragging': !root && editor.dragging === group.id }]"
    role="group"
    :aria-label="root ? undefined : uiText('conditionalTreeGroup')"
  >
    <div v-if="!root" :class="['ct-line', 'ct-lead', headDrop]" :data-ct-head="group.id">
      <button
        type="button"
        class="ct-handle"
        draggable="true"
        :data-ct-drag="group.id"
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
        v-if="group.negate"
        size="small"
        secondary
        type="warning"
        :aria-label="uiText('conditionalTreeInclude')"
        :title="uiText('conditionalTreeInclude')"
        @click="editor.act(group.id, 'exclude')"
      >
        {{ uiText('conditionalTreeExcluded') }}
      </NButton>
      <span class="ct-phrase">
        <CopySentence :text="uiText('conditionalTreeGroupMatch')">
          <template #logic>
            <NButton
              class="ct-pill"
              size="small"
              round
              secondary
              type="primary"
              :aria-label="
                uiText('conditionalTreeJoinToggle', {
                  logic: logicWord(group.logic),
                  next: logicWord(otherLogic(group.logic))
                })
              "
              @click="editor.toggleLogic(group.id)"
            >
              {{ logicWord(group.logic) }}
            </NButton>
          </template>
        </CopySentence>
      </span>
      <!-- Kept together and right-aligned, also when the line wraps. -->
      <span class="ct-tail">
        <span :class="status?.state === 'active' ? 'ct-status' : 'ct-status ct-pending'">
          {{ statusText }}
        </span>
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
          :aria-label="uiText('conditionalRemoveGroup')"
          @click="editor.act(group.id, 'remove')"
        >
          <template #icon>
            <NIcon><Delete20Regular /></NIcon>
          </template>
        </NButton>
      </span>
    </div>
    <div :class="root ? 'ct-children' : 'ct-children ct-rail'">
      <template v-for="child in group.children" :key="child.id">
        <ConditionTreeGroup v-if="child.kind === 'group'" :group="child" :editor="editor" />
        <ConditionTreeRow v-else :row="child" :editor="editor" />
      </template>
      <div v-if="!root" :class="['ct-line', 'ct-foot', footDrop]" :data-ct-foot="group.id">
        <NButton text type="primary" size="small" @click="editor.append(group.id, newRow())">
          {{ uiText(group.logic === 'or' ? 'conditionalTreeAddOr' : 'conditionalTreeAddAnd') }}
        </NButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  Delete20Regular,
  ReOrderDotsVertical20Regular as DragHandleIcon,
  MoreHorizontal20Regular
} from '@vicons/fluent'
import { NButton, NDropdown, NIcon } from 'naive-ui'
import { computed } from 'vue'

import { uiText } from '../ui-text'
import ConditionTreeRow from './ConditionTreeRow.vue'
import CopySentence from './CopySentence'
import {
  type NodeAction,
  type TreeEditor,
  type TreeGroup,
  type TreeLogic,
  newRow,
  otherLogic
} from './condition-tree'
import { joinWord, nodeMenuOptions } from './presentation'

const props = defineProps<{
  group: TreeGroup
  editor: TreeEditor
  /** The root shows only its children; the editor owns its controls. */
  root?: boolean
}>()

const place = computed(() => (props.root ? null : props.editor.place(props.group.id)))
const status = computed(() => props.editor.status.get(props.group.id))
const statusText = computed(() =>
  status.value?.state === 'active'
    ? uiText(props.group.negate ? 'conditionalTreeGroupKept' : 'conditionalTreeGroupHits', {
        count: status.value.hits
      })
    : uiText('conditionalTreeGroupIncomplete')
)
const drop = (zones: string[]) =>
  props.editor.drop?.id === props.group.id && zones.includes(props.editor.drop.zone)
    ? `ct-drop-${props.editor.drop.zone}`
    : null
const headDrop = computed(() => drop(['before', 'start']))
const footDrop = computed(() => drop(['end']))
const logicWord = (logic: TreeLogic) =>
  uiText(logic === 'and' ? 'conditionalTreeLogicAll' : 'conditionalTreeLogicAny')
const joinToggleLabel = (logic: TreeLogic) =>
  uiText('conditionalTreeJoinToggle', { logic: joinWord(logic), next: joinWord(otherLogic(logic)) })

const moreOptions = computed(() => nodeMenuOptions(props.group, place.value))
const more = (key: string) => props.editor.act(props.group.id, key as NodeAction)
function shiftByKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  event.preventDefault()
  props.editor.act(props.group.id, event.key === 'ArrowUp' ? 'up' : 'down')
}
</script>
