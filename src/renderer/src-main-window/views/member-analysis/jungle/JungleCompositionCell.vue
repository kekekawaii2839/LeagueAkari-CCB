<template>
  <td class="composition-cell" :style="{ '--composition-center': `${centerWidth}px` }">
    <div
      v-for="layer in view"
      :key="layer.tone"
      class="jungle-layer"
      :class="
        layer.tone === 'total' ? 'jungle-layer--total' : `jungle-layer--side is-${layer.tone}`
      "
    >
      <span class="composition-ring">
        <JungleRing
          :segments="layer.ring"
          :label="layer.label"
          :center="layer.center"
          :size="layer.tone === 'total' ? 44 : 22"
          :stroke="layer.tone === 'total' ? 7 : 4"
        />
      </span>
      <span class="composition-items" :style="{ '--composition-items': items }" aria-hidden="true">
        <span v-for="item in layer.items" :key="item.key" class="composition-item">
          <i class="composition-dot" :style="{ background: item.color }" /><span
            class="composition-value"
            ><b>{{ item.value }}</b
            ><small v-if="layer.tone === 'total' && item.detail">{{ item.detail }}</small></span
          >
        </span>
      </span>
    </div>
  </td>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { formatDecimal } from '../metric-defs'
import {
  compositionCenterWidth,
  compositionDisplay,
  compositionItemCount
} from './composition-display'
import { useJungleText } from './copy'
import JungleRing from './JungleRing.vue'
import type { JungleComposition, JungleCompositionId } from './table'
const jungleText = useJungleText()
const props = defineProps<{
  id: JungleCompositionId
  layers: { tone: 'total' | 'blue' | 'red'; composition: JungleComposition }[]
}>()
const display = computed(() => compositionDisplay[props.id])
const items = computed(() => compositionItemCount(props.id))
const centerWidth = computed(() => compositionCenterWidth(jungleText(display.value.center)))
const games = (count: number) => jungleText('count', { count })
// Ring shares are read as composition, so whole percents (as in the approved
// mockup) keep the row compact; lane rates keep one decimal per game.
const finite = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const percent = (value: number | null | undefined) =>
  finite(value) ? `${Math.round(value * 100)}%` : '—'
const perGame = (value: number | null | undefined) => formatDecimal(value, 1)

function layerView(tone: 'total' | 'blue' | 'red', composition: JungleComposition) {
  const empty = composition.center === null
  const segments = display.value.segments.map((segment, index) => {
    const data = composition.segments[index]
    const share = percent(data.share)
    const counted = data.count !== null && !empty
    return {
      key: segment.key,
      label: jungleText(segment.label),
      color: segment.color,
      share: data.share,
      value: props.id === 'lanes' ? perGame(data.amount) : share,
      // Counts accompany a share; without an eligible share there is nothing to count.
      detail:
        data.share === null ? '' : props.id === 'lanes' ? share : counted ? games(data.count!) : '',
      aria:
        counted && data.share !== null
          ? jungleText('ariaSegmentCount', {
              label: jungleText(segment.label),
              value: share,
              count: data.count
            })
          : jungleText('ariaSegment', {
              label: jungleText(segment.label),
              value:
                props.id === 'lanes'
                  ? [perGame(data.amount), ...(data.share === null ? [] : [share])].join(' · ')
                  : share
            })
    }
  })
  const center =
    composition.center === null
      ? '—'
      : props.id === 'lanes'
        ? perGame(composition.center)
        : String(composition.center)
  const centerAria =
    composition.center === null
      ? ''
      : props.id === 'lanes'
        ? jungleText('ariaCenterTotal', { value: center })
        : jungleText('ariaCenterGames', {
            center: jungleText(display.value.center),
            count: composition.center
          })
  const title =
    tone === 'total'
      ? jungleText(display.value.title)
      : jungleText('sideTitle', {
          side: jungleText(tone === 'blue' ? 'blue' : 'red'),
          title: jungleText(display.value.title)
        })
  const parts = segments.map((item) => item.aria)
  return {
    tone,
    ring: segments.map((segment) => ({ value: segment.share, color: segment.color })),
    center: tone === 'total' ? center : undefined,
    label: jungleText('ariaRing', {
      title,
      parts: [...parts, centerAria].filter(Boolean).join(jungleText('listSeparator'))
    }),
    items: segments
  }
}
const view = computed(() => props.layers.map((layer) => layerView(layer.tone, layer.composition)))
</script>
<style scoped>
.composition-cell {
  text-align: left;
}
.jungle-layer {
  display: grid;
  grid-template-columns: var(--composition-center, 44px) minmax(0, 1fr);
  column-gap: 12px;
  align-items: center;
}
.jungle-layer--total {
  min-height: var(--jungle-layer-total, 44px);
}
.jungle-layer--side {
  height: var(--jungle-layer-side, 24px);
}
.composition-ring {
  display: flex;
  align-items: center;
  justify-content: center;
}
.composition-items {
  display: grid;
  grid-template-columns: repeat(var(--composition-items), minmax(0, 1fr));
  column-gap: 8px;
}
.composition-item {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  white-space: nowrap;
}
.composition-dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.composition-value {
  display: flex;
  min-width: 0;
  flex-direction: column;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}
.composition-value b {
  font-size: 14px;
  font-weight: 600;
}
.composition-value small {
  color: var(--ma-muted);
  font-size: 12px;
}
.jungle-layer--side .composition-value b {
  font-size: 12px;
  font-weight: 400;
}
.jungle-layer--side.is-blue .composition-value b {
  color: var(--ma-blue);
}
.jungle-layer--side.is-red .composition-value b {
  color: var(--ma-red);
}
</style>
