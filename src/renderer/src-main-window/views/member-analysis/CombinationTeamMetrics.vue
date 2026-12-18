<template>
  <section class="combination-team-metrics">
    <h4>{{ uiText('combinationTeamMetrics') }}</h4>
    <dl>
      <template v-for="key in combinationNativeMetricKeys" :key="key">
        <dt>
          <MetricHelp :label="metricName(key)" :definition="metricHelp(key)" />
        </dt>
        <dd>
          <span :class="valueTone(key)">{{ formatMetricValue(key, metrics.values[key]) }}</span>
        </dd>
      </template>
    </dl>
  </section>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import {
  aggregateCombinationNativeMetrics,
  combinationNativeMetricKeys
} from './combination-native-metrics'
import MetricHelp from './MetricHelp.vue'
import { formatMetricValue, metricHelp, metricName, metricSigned } from './metrics'
import { uiText } from './ui-text'
const props = defineProps<{ games: MemberAnalysisGame[] }>()
const metrics = computed(() => aggregateCombinationNativeMetrics(props.games))

// The keys are catalog ids: one name, i and format, as in 团队指标.
type Key = (typeof combinationNativeMetricKeys)[number]
function valueTone(key: Key) {
  const value = metrics.value.values[key]
  if (!metricSigned(key) || value === null || value === 0) return undefined
  return value > 0 ? 'ma-positive' : 'ma-negative'
}
</script>
<style scoped>
.combination-team-metrics {
  min-width: 0;
}
h4 {
  margin: 16px 0 8px;
}
dl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px 12px;
  margin: 0;
}
dt {
  color: var(--ma-muted);
}
dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
