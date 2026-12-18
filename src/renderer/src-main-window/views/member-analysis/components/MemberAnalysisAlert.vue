<template>
  <NAlert
    class="ma-state-alert"
    :class="{ 'ma-state-alert--neutral': type === 'neutral' }"
    :type="type === 'neutral' ? 'default' : type"
    :show-icon="false"
    :theme-overrides="{ padding: '8px 12px' }"
    :role="type === 'neutral' ? 'status' : 'alert'"
  >
    <div class="ma-state-alert__row">
      <span class="ma-state-alert__summary">{{ title }}</span>
      <NButton
        v-if="detail"
        text
        class="ma-state-alert__toggle ma-text-hit"
        :aria-expanded="open"
        :aria-controls="detailId"
        @click="open = !open"
        >{{ uiText('stateDetails') }}</NButton
      >
      <span v-if="onRetry || $slots.action" class="ma-state-alert__actions">
        <slot name="action" />
        <NButton
          v-if="onRetry"
          size="small"
          secondary
          :loading="retryLoading"
          :disabled="retryDisabled"
          @click="onRetry()"
          >{{ retryLabel ?? uiText('retry') }}</NButton
        >
      </span>
    </div>
    <p v-if="detail && open" :id="detailId" class="ma-state-alert__detail">{{ detail }}</p>
  </NAlert>
</template>

<script setup lang="ts">
// The one notice bar (design-spec §5 提示条): a one-line summary, 「详情」 when there is more,
// and the recovery action. Failures (read or refresh) use the error colour; reminders such as
// 「数据需要刷新」 use the neutral tone. `onRetry` drives the one action button; reminders relabel it.
import { NAlert, NButton } from 'naive-ui'
import { ref, useId } from 'vue'

import { uiText } from '../ui-text'

withDefaults(
  defineProps<{
    title: string
    detail?: string
    type?: 'error' | 'neutral'
    retryLabel?: string
    retryLoading?: boolean
    retryDisabled?: boolean
    // A declared listener prop: the retry button shows only when the page can retry.
    onRetry?: () => void
  }>(),
  { type: 'error' }
)
const open = ref(false)
const detailId = useId()
</script>

<style scoped>
.ma-state-alert {
  min-width: 0;
}
/* Neutral reminder: the theme's grid tint and normal text colour, no stripe (all 8 themes). */
.ma-state-alert--neutral {
  --n-color: var(--ma-grid, rgb(var(--la-card-border-rgb) / 0.14)) !important;
  --n-border: 1px solid var(--ma-grid-strong, rgb(var(--la-card-border-rgb) / 0.24)) !important;
  --n-content-text-color: var(--la-color-text-primary) !important;
}
.ma-state-alert__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-height: 28px;
}
.ma-state-alert__summary {
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.ma-state-alert__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.ma-state-alert__detail {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
</style>
