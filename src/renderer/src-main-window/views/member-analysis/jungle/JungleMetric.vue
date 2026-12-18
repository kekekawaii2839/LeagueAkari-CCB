<template>
  <div class="metric">
    <div class="metric-line">
      <span>{{ jungleMetricName(metric) }}</span
      ><b>{{ formatJungleMetric(metric, row?.[metric]) }}</b>
    </div>
  </div>
</template>
<script setup lang="ts">
import type { JungleAggregate } from '../analytics'
import type { JungleEvidence } from './analysis'
import { formatJungleMetric, jungleMetricName } from './table'
defineProps<{
  row?: JungleAggregate
  evidence: JungleEvidence
  metric: string
}>()
</script>
<style scoped>
.metric {
  min-width: 0;
  margin-bottom: 10px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.metric:last-child {
  margin-bottom: 0;
}
.metric-line {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}
.metric-line span {
  overflow-wrap: anywhere;
}
.metric-line b {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
}
</style>
