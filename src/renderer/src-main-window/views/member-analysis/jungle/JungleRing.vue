<template>
  <svg
    class="jungle-ring"
    :width="size"
    :height="size"
    :viewBox="`0 0 ${size} ${size}`"
    role="img"
    :aria-label="label"
  >
    <title>{{ label }}</title>
    <circle
      class="jungle-ring__track"
      :cx="middle"
      :cy="middle"
      :r="radius"
      :stroke-width="stroke"
    />
    <circle
      v-for="arc in arcs"
      :key="arc.index"
      :cx="middle"
      :cy="middle"
      :r="radius"
      fill="none"
      :stroke="arc.color"
      :stroke-width="stroke"
      :stroke-dasharray="`${arc.length} ${circumference - arc.length}`"
      :stroke-dashoffset="-arc.offset"
      :transform="`rotate(-90 ${middle} ${middle})`"
    />
    <text
      v-if="center"
      class="jungle-ring__center"
      :x="middle"
      :y="middle"
      dy="0.35em"
      text-anchor="middle"
      aria-hidden="true"
    >
      {{ center }}
    </text>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue'
const props = withDefaults(
  defineProps<{
    /** Shares of one whole; missing shares are simply not drawn. */
    segments: { value: number | null; color: string }[]
    label: string
    center?: string
    size?: number
    stroke?: number
  }>(),
  { size: 44, stroke: 7, center: undefined }
)
const middle = computed(() => props.size / 2)
const radius = computed(() => (props.size - props.stroke) / 2)
const circumference = computed(() => 2 * Math.PI * radius.value)
const arcs = computed(() => {
  const drawn = props.segments
    .map((segment, index) => ({ ...segment, index }))
    .filter((segment) => typeof segment.value === 'number' && segment.value > 0)
  const total = drawn.reduce((sum, segment) => sum + segment.value!, 0)
  if (!total) return []
  // A thin gap separates adjacent arcs without changing their proportions.
  const gap = drawn.length > 1 ? Math.min(1.5, circumference.value * 0.012) : 0
  let offset = 0
  return drawn.map((segment) => {
    const full = (segment.value! / total) * circumference.value
    const arc = {
      index: segment.index,
      color: segment.color,
      length: Math.max(full - gap, 0.75),
      offset
    }
    offset += full
    return arc
  })
})
</script>
<style scoped>
.jungle-ring {
  display: block;
  flex: none;
  overflow: visible;
}
.jungle-ring__track {
  fill: none;
  stroke: var(--ma-grid);
}
.jungle-ring__center {
  fill: var(--la-color-text-primary);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
