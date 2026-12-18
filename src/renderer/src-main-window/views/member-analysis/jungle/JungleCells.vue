<template>
  <template v-for="cell in cells" :key="cell.column.key">
    <td v-if="cell.column.kind === 'winRate'" class="win-rate-cell">
      <div
        v-for="layer in layers"
        :key="layer.tone"
        class="rate-layer"
        :class="layerClass(layer.tone)"
      >
        <!-- A side without games shows only its missing value, without an empty interval label. -->
        <WinRateInterval
          v-if="layer.row?.games"
          class="rate-axis"
          :wins="layer.row.wins"
          :games="layer.row.games"
          :low="layer.row.games < jungleLowSample"
        />
        <span v-else class="rate-axis" aria-hidden="true" />
        <span v-if="layer.tone === 'total'" class="rate-numbers">
          <strong :class="winRateClass(layer.row?.winRate)">{{
            formatMetric(layer.row?.winRate, 'pct')
          }}</strong>
          <small>{{
            uiText('analysisDisplayWinsLosses', {
              wins: layer.row?.wins ?? 0,
              losses: (layer.row?.games ?? 0) - (layer.row?.wins ?? 0)
            })
          }}</small>
        </span>
        <b v-else class="rate-numbers" :class="sideClass(layer.tone)">{{
          sideValue(layer.tone, formatMetric(layer.row?.winRate, 'pct'))
        }}</b>
      </div>
    </td>
    <JungleCompositionCell
      v-else-if="cell.column.kind === 'composition'"
      :id="cell.column.key"
      :layers="cell.compositions"
    />
    <td v-else class="metric-cell">
      <div
        v-for="layer in layers"
        :key="layer.tone"
        class="metric-layer"
        :class="layerClass(layer.tone)"
      >
        <span v-if="layer.tone === 'total'" class="metric-total"
          ><strong :class="toneClass(cell.column.key, layer.row)">{{
            formatJungleMetric(cell.column.key, layer.row?.[cell.column.key])
          }}</strong></span
        >
        <b v-else :class="sideClass(layer.tone)">{{
          sideValue(layer.tone, formatJungleMetric(cell.column.key, layer.row?.[cell.column.key]))
        }}</b>
      </div>
    </td>
  </template>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { JungleAggregate } from '../analytics'
import { formatMetric } from '../metric-defs'
import { uiText } from '../ui-text'
import { finiteOrNull, winRateClass } from '../visualization'
import WinRateInterval from '../WinRateInterval.vue'
import type { JungleEvidence, JungleGroup } from './analysis'
import JungleCompositionCell from './JungleCompositionCell.vue'
import {
  formatJungleMetric,
  isSignedJungleMetric,
  jungleColumns,
  jungleComposition,
  jungleLowSample
} from './table'
type Tone = 'total' | 'blue' | 'red'
const props = defineProps<{
  group: JungleGroup
  /** The member total first, then optional blue/red layers in the same row. */
  layers: { tone: Tone; row?: JungleAggregate; evidence: JungleEvidence }[]
}>()
const cells = computed(() =>
  jungleColumns[props.group].map((column) => ({
    column,
    compositions:
      column.kind === 'composition'
        ? props.layers.map((layer) => ({
            tone: layer.tone,
            composition: jungleComposition(column.key, layer.row, layer.evidence)
          }))
        : []
  }))
)
const layerClass = (tone: Tone) =>
  tone === 'total' ? 'jungle-layer--total' : `jungle-layer--side is-${tone}`
const sideClass = (tone: Tone) => (tone === 'blue' ? 'ma-blue' : 'ma-red')
const sideValue = (tone: Tone, value: string) =>
  uiText('analysisDisplaySideValue', {
    side: uiText(tone === 'blue' ? 'roleTableSideBlue' : 'roleTableSideRed'),
    value
  })
function toneClass(key: string, row?: JungleAggregate) {
  const value = finiteOrNull(row?.[key])
  if (!isSignedJungleMetric(key) || value === null || value === 0) return ''
  return value > 0 ? 'ma-positive' : 'ma-negative'
}
</script>
<style scoped>
.win-rate-cell,
.metric-cell {
  font-variant-numeric: tabular-nums;
}
.metric-layer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  white-space: nowrap;
}
.metric-total {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
}
.metric-layer strong {
  flex: none;
  font-size: 14px;
  font-weight: 600;
}
.metric-layer b,
.rate-layer b {
  font-size: 12px;
  font-weight: 400;
}
.jungle-layer--total {
  min-height: var(--jungle-layer-total, 44px);
}
.jungle-layer--side {
  height: var(--jungle-layer-side, 24px);
}
.rate-layer {
  display: flex;
  align-items: center;
  gap: 16px;
  white-space: nowrap;
}
.rate-axis {
  min-width: 0;
  flex: 1 1 0;
}
.rate-layer :deep(.no-rate) {
  font-size: 12px;
  line-height: 14px;
}
.rate-numbers {
  flex: 0 0 84px;
  text-align: right;
  line-height: 1.3;
}
.rate-numbers strong {
  font-size: 14px;
  font-weight: 600;
}
.rate-numbers small {
  display: block;
  color: var(--ma-muted);
  font-size: 12px;
}
</style>
