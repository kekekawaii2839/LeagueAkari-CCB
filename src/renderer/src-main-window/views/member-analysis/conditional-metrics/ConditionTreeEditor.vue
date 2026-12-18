<template>
  <div
    ref="container"
    class="condition-tree"
    @dragstart="startDrag"
    @dragover="dragOver"
    @drop="dropNode"
    @dragend="endDrag"
  >
    <div class="ct-line">
      <span class="ct-hint" aria-live="polite">{{ dropHint }}</span>
      <NButton
        text
        type="primary"
        size="small"
        class="ct-clear"
        :disabled="!tree.children.length"
        @click="tree = { ...tree, children: [] }"
      >
        {{ uiText('conditionalTreeClear') }}
      </NButton>
    </div>
    <p v-if="!tree.children.length" class="ct-empty">
      {{ uiText('conditionalTreeEmpty') }}
    </p>
    <ConditionTreeGroup root :group="tree" :editor="editor" />
    <div
      :class="['ct-line', 'ct-actions', { 'ct-drop-end': drop?.id === tree.id }]"
      :data-ct-foot="tree.id"
    >
      <NButton size="small" @click="editor.append(tree.id, newRow())">
        {{ uiText('conditionalAdd') }}
      </NButton>
      <NButton size="small" @click="editor.append(tree.id, newRow({ negate: true }))">
        {{ uiText('conditionalAddNot') }}
      </NButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { NButton } from 'naive-ui'
import { computed, nextTick, ref } from 'vue'

import { uiText } from '../ui-text'
import ConditionTreeGroup from './ConditionTreeGroup.vue'
import {
  type DropZone,
  type NodeAction,
  type TreeEditor,
  type TreeGroup,
  branchNode,
  canMove,
  dissolveGroup,
  duplicateNode,
  findNode,
  groupWithPrevious,
  inspectTree,
  moveNode,
  moveOut,
  newRow,
  otherLogic,
  removeNode,
  shiftNode,
  updateNode
} from './condition-tree'
import type { Metric } from './domain'
import { joinWord } from './presentation'

const tree = defineModel<TreeGroup>({ required: true })
const props = defineProps<{
  target: Metric
  games: MemberAnalysisGame[]
  members: string[]
  championsFor: (member: string | null) => string[]
}>()

const inspection = computed(() => inspectTree(tree.value, props.target, props.games))
const memberGames = computed(() => {
  const counts = new Map<string, number>()
  for (const game of props.games)
    for (const member of new Set(game.players.map((row) => row.player)))
      counts.set(member, (counts.get(member) ?? 0) + 1)
  return counts
})
const opening = ref<string | null>(null)
const dragging = ref<string | null>(null)
const drop = ref<{ id: string; zone: DropZone } | null>(null)

const container = ref<HTMLElement | null>(null)
/** Moved nodes are re-created in their new place; keep keyboard focus on their handle. */
async function refocus(id: string) {
  await nextTick()
  // Ids are generated UUIDs, safe inside the attribute selector.
  container.value?.querySelectorAll<HTMLElement>(`[data-ct-drag="${id}"]`)[0]?.focus()
}
function act(id: string, action: NodeAction) {
  const root = tree.value
  const found = findNode(root, id)
  if (!found) return
  if (action === 'exclude')
    tree.value = updateNode(root, id, (node) => ({ ...node, negate: !node.negate }))
  else if (action === 'remove') tree.value = removeNode(root, id)
  else if (action === 'duplicate') tree.value = duplicateNode(root, id)
  else if (action === 'dissolve') tree.value = dissolveGroup(root, id)
  else if (action === 'branch') {
    const next = branchNode(root, id)
    opening.value = next.copy
    tree.value = next.root
  } else {
    tree.value =
      action === 'up' || action === 'down'
        ? shiftNode(root, id, action === 'up' ? -1 : 1)
        : action === 'pair'
          ? groupWithPrevious(root, id)
          : moveOut(root, id)
    refocus(id)
  }
}

const editor = computed<TreeEditor>(() => ({
  target: props.target,
  members: props.members,
  memberGames: memberGames.value,
  championsFor: props.championsFor,
  status: inspection.value.status,
  clauses: inspection.value.clauses,
  update: (id, update) => (tree.value = updateNode(tree.value, id, update)),
  append: (groupId, child) => {
    if (child.kind === 'row') opening.value = child.id
    tree.value =
      groupId === tree.value.id
        ? { ...tree.value, children: [...tree.value.children, child] }
        : updateNode(tree.value, groupId, (node) =>
            node.kind === 'group' ? { ...node, children: [...node.children, child] } : node
          )
  },
  toggleLogic: (groupId) => {
    const flip = (group: TreeGroup) => ({ ...group, logic: otherLogic(group.logic) })
    tree.value =
      groupId === tree.value.id
        ? flip(tree.value)
        : updateNode(tree.value, groupId, (node) => (node.kind === 'group' ? flip(node) : node))
  },
  act,
  place: (id) => {
    const found = findNode(tree.value, id)
    return (
      found && {
        parent: found.parent.id,
        logic: found.parent.logic,
        index: found.index,
        count: found.parent.children.length,
        nested: found.parent.id !== tree.value.id
      }
    )
  },
  opening: opening.value,
  opened: (id) => {
    if (opening.value === id) opening.value = null
  },
  dragging: dragging.value,
  drop: drop.value
}))

// Dragging: the handles start it; rows, group heads and group feet are the places to drop.
const dragType = 'application/x-akari-condition'
function startDrag(event: DragEvent) {
  const handle = (event.target as Element | null)?.closest?.<HTMLElement>('[data-ct-drag]')
  const id = handle?.dataset.ctDrag
  if (!handle || !id || !event.dataTransfer) return
  dragging.value = id
  event.dataTransfer.effectAllowed = 'move'
  // Only an opaque node id goes on the drag data, never a member name.
  event.dataTransfer.setData(dragType, id)
  const node = handle.closest<HTMLElement>('.ct-node')
  if (node) {
    const bounds = node.getBoundingClientRect()
    event.dataTransfer.setDragImage(node, event.clientX - bounds.left, event.clientY - bounds.top)
  }
}
function dropAt(event: DragEvent): { id: string; zone: DropZone } {
  const target = event.target instanceof Element ? event.target : null
  const foot = target?.closest<HTMLElement>('[data-ct-foot]')
  if (foot?.dataset.ctFoot) return { id: foot.dataset.ctFoot, zone: 'end' }
  const head = target?.closest<HTMLElement>('[data-ct-head]')
  if (head?.dataset.ctHead) {
    const { top, height } = head.getBoundingClientRect()
    return { id: head.dataset.ctHead, zone: event.clientY < top + height / 2 ? 'before' : 'start' }
  }
  const row = target?.closest<HTMLElement>('[data-ct-row]')
  if (row?.dataset.ctRow) {
    const { top, height } = row.getBoundingClientRect()
    const y = (event.clientY - top) / height
    return { id: row.dataset.ctRow, zone: y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'combine' }
  }
  return { id: tree.value.id, zone: 'end' }
}
function dragOver(event: DragEvent) {
  const id = dragging.value
  if (!id) return
  const next = dropAt(event)
  if (!canMove(tree.value, id, next.id, next.zone)) {
    drop.value = null
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  if (drop.value?.id !== next.id || drop.value.zone !== next.zone) drop.value = next
}
function dropNode(event: DragEvent) {
  const id = dragging.value
  const at = drop.value
  if (!id || !at || event.dataTransfer?.getData(dragType) !== id) return endDrag()
  event.preventDefault()
  tree.value = moveNode(tree.value, id, at.id, at.zone)
  endDrag()
}
function endDrag() {
  dragging.value = null
  drop.value = null
}
const dropHint = computed(() => {
  const at = drop.value
  if (!at) return ''
  if (at.zone === 'combine') {
    const logic = findNode(tree.value, at.id)?.parent.logic ?? 'and'
    return uiText('conditionalTreeDropCombine', { logic: joinWord(otherLogic(logic)) })
  }
  return uiText(
    at.zone === 'before'
      ? 'conditionalTreeDropBefore'
      : at.zone === 'after'
        ? 'conditionalTreeDropAfter'
        : 'conditionalTreeDropInto'
  )
})
</script>

<style>
/* Shared by the recursive rows and groups below this editor. */
.condition-tree {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2px;
  border-radius: 8px;
}
.condition-tree .ct-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  min-height: 36px;
  padding-block: 2px;
}
/* Text buttons still need a 24px tap target (design-spec §3.4). */
.condition-tree .ct-clear {
  min-height: 24px;
  padding-inline: 4px;
}
.condition-tree .ct-hint {
  flex: 1 1 0;
  color: var(--ma-muted);
  font-size: 12px;
}
/* Words around controls inside one translated sentence. */
.condition-tree .ct-phrase {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}
.condition-tree .ct-word,
.condition-tree .ct-phrase {
  color: var(--ma-muted);
  font-size: 14px;
}
/*
 * The handle and the and/or word sit in their own columns outside the wrapping flow, so a
 * wrapped line continues after them and the word never ends up alone on a line.
 */
.condition-tree .ct-lead {
  position: relative;
  padding-left: 68px;
}
.condition-tree .ct-handle {
  position: absolute;
  top: 6px;
  left: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: var(--ma-muted);
  cursor: grab;
}
.condition-tree .ct-handle:hover {
  color: var(--la-color-text-primary);
}
.condition-tree .ct-handle:active {
  cursor: grabbing;
}
.condition-tree .ct-handle:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 1px;
}
.condition-tree .ct-join {
  position: absolute;
  top: 6px;
  left: 28px;
  display: flex;
  justify-content: center;
  width: 36px;
}
.condition-tree .ct-pill {
  min-width: 36px;
}
/* The 且／或 connector is a capsule (design-spec §3.4, §8). Naive's `round` keeps no class of its
   own, so this outranks the page-wide control radius on purpose. */
.member-analysis-page .condition-tree .n-button.n-button.ct-pill {
  --n-border-radius: 999px !important;
  border-radius: 999px;
}
.condition-tree .ct-sub {
  padding-left: 68px;
}
.condition-tree .ct-value {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.condition-tree .ct-tail {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
.condition-tree .ct-status {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.condition-tree .ct-status,
.condition-tree .ct-note,
.condition-tree .ct-empty {
  color: var(--ma-muted);
}
/* Conditions that take no part yet read in the primary text color, not as an alarm. */
.condition-tree .ct-pending {
  color: var(--la-color-text-primary);
  font-weight: 500;
}
.condition-tree .ct-note,
.condition-tree .ct-empty {
  margin: 0 0 4px;
  font-size: 12px;
}
.condition-tree .ct-note {
  padding-left: 68px;
}
.condition-tree .ct-rail {
  margin-left: 39px;
  padding-left: 8px;
  border-left: 2px solid var(--ma-grid-strong);
}
.condition-tree .ct-foot {
  min-height: 32px;
  padding-left: 68px;
}
.condition-tree .ct-actions {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--ma-grid);
}
/* Same widths as the metric and lane pickers on every other page. */
.condition-tree .ct-field {
  width: var(--ma-select-metric);
}
.condition-tree .ct-number {
  width: 96px;
}
.condition-tree .ct-champions {
  width: 280px;
}
.condition-tree .ct-role {
  width: var(--ma-select-role);
}
.condition-tree .ct-subject {
  min-width: 120px;
}
.condition-tree .ct-subject,
.condition-tree .ct-field,
.condition-tree .ct-champions {
  max-width: 100%;
}
/* Dragging: the moving item stays readable; where it lands is marked with the link colour. */
.condition-tree .ct-node {
  position: relative;
  border-radius: 8px;
}
.condition-tree .ct-dragging {
  opacity: 0.55;
}
.condition-tree .ct-drop-before::before,
.condition-tree .ct-drop-after::after,
.condition-tree .ct-drop-start::after,
.condition-tree .ct-drop-end::before {
  position: absolute;
  right: 0;
  left: 0;
  height: 2px;
  background: var(--la-color-link);
  content: '';
  pointer-events: none;
}
.condition-tree .ct-drop-before::before,
.condition-tree .ct-drop-end::before {
  top: -1px;
}
.condition-tree .ct-drop-after::after,
.condition-tree .ct-drop-start::after {
  bottom: -1px;
}
.condition-tree .ct-line {
  position: relative;
}
.condition-tree .ct-drop-combine {
  outline: 1px dashed var(--la-color-link);
  outline-offset: 1px;
  background: color-mix(in srgb, var(--la-color-link) 10%, transparent);
}
/* The subject menu is teleported outside the page, so it names its own colours. */
.ma-condition-subject-menu .ct-option {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
}
.ma-condition-subject-menu .ct-option-hint {
  color: color-mix(in srgb, var(--la-color-text-primary) 72%, transparent);
  font-size: 12px;
}
</style>
