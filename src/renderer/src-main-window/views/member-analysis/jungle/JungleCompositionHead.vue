<template>
  <th
    scope="col"
    class="composition-head"
    :aria-sort="ariaSort"
    :style="{ '--composition-center': `${centerWidth}px` }"
  >
    <div class="composition-title">
      <span class="composition-title__name">{{ title }}</span>
      <span class="composition-title__direction" aria-hidden="true">{{ direction }}</span>
      <MetricHelp :label="title" :definition="jungleText(display.help)" icon-only />
    </div>
    <div class="composition-legend" role="group" :aria-label="title">
      <span class="composition-legend__center">
        <button
          v-if="display.centerSortable"
          type="button"
          class="composition-legend__button"
          :aria-pressed="sort?.key === laneTotalSortKey"
          :aria-label="actionLabel(laneTotalSortKey, jungleText(display.center))"
          @click="emit('sort', laneTotalSortKey)"
        >
          {{ jungleText(display.center) }}
        </button>
        <span v-else class="composition-legend__caption">{{ jungleText(display.center) }}</span>
      </span>
      <span class="composition-legend__items" :style="{ '--composition-items': items }">
        <button
          v-for="segment in display.segments"
          :key="segment.key"
          type="button"
          class="composition-legend__button"
          :aria-pressed="sort?.key === compositionSortKey(id, segment.key)"
          :aria-label="actionLabel(compositionSortKey(id, segment.key), jungleText(segment.label))"
          @click="emit('sort', compositionSortKey(id, segment.key))"
        >
          <i class="composition-legend__dot" :style="{ background: segment.color }" />{{
            jungleText(segment.label)
          }}
        </button>
      </span>
    </div>
  </th>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import MetricHelp from '../MetricHelp.vue'
import { nextRoleTableSort, type RoleTableSort } from '../role-table-sort'
import { uiText } from '../ui-text'
import {
  compositionCenterWidth,
  compositionDisplay,
  compositionItemCount
} from './composition-display'
import { useJungleText } from './copy'
import { compositionSortKey, laneTotalSortKey, type JungleCompositionId } from './table'
const jungleText = useJungleText()
const props = defineProps<{ id: JungleCompositionId; sort: RoleTableSort }>()
const emit = defineEmits<{ sort: [key: string] }>()
const display = computed(() => compositionDisplay[props.id])
const items = computed(() => compositionItemCount(props.id))
const centerWidth = computed(() => compositionCenterWidth(jungleText(display.value.center)))
const title = computed(() => jungleText(display.value.title))
const ownsSort = computed(() => props.sort?.key.startsWith(`${props.id}:`) ?? false)
const ariaSort = computed(() => (ownsSort.value ? props.sort!.direction : 'none'))
const direction = computed(() =>
  ownsSort.value ? (props.sort!.direction === 'descending' ? '↓' : '↑') : ''
)
function actionLabel(key: string, segment: string) {
  const next = nextRoleTableSort(props.sort, key)
  return uiText(
    next
      ? next.direction === 'descending'
        ? 'roleTableSortDescending'
        : 'roleTableSortAscending'
      : 'roleTableSortClear',
    { label: jungleText('segmentTitle', { title: title.value, segment }) }
  )
}
</script>
<style scoped>
.composition-head {
  text-align: left;
}
.composition-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
}
.composition-title__direction {
  min-width: 12px;
  color: var(--la-color-link);
  font-weight: 600;
}
.composition-title :deep(.metric-help) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  min-width: 24px;
}
.composition-legend {
  display: grid;
  grid-template-columns: var(--composition-center, 44px) minmax(0, 1fr);
  column-gap: 12px;
  align-items: center;
  padding-bottom: 4px;
}
.composition-legend__center {
  display: flex;
  justify-content: center;
}
.composition-legend__items {
  display: grid;
  grid-template-columns: repeat(var(--composition-items), minmax(0, 1fr));
  column-gap: 8px;
}
.composition-legend__button,
.composition-legend__caption {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 5px;
  min-width: 0;
  min-height: 24px;
  margin: 0 0 0 -4px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--ma-radius-control);
  background: transparent;
  color: var(--ma-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 400;
  white-space: nowrap;
}
.composition-legend__center > * {
  margin: 0;
}
.composition-legend__button {
  cursor: pointer;
}
/* Hover and pressed differ (design-spec §5): hover is the gray layer, pressed the selected fill.
   Text turns the normal text colour: the link colour stays under 4.5:1 on these fills in light. */
.composition-legend__button:hover {
  background: var(--ma-hover);
  color: var(--la-color-text-primary);
}
.composition-legend__button[aria-pressed='true'] {
  background: var(--ma-selected);
  color: var(--la-color-text-primary);
  font-weight: 600;
}
.composition-legend__button:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
}
.composition-legend__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
</style>
