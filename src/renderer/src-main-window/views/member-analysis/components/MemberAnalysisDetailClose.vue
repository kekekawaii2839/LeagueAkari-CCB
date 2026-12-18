<template>
  <NButton
    class="ma-detail-close"
    size="small"
    tertiary
    circle
    :aria-label="label ?? uiText('detailCollapse')"
  >
    <template #icon>
      <Dismiss20Regular class="ma-detail-close__icon" aria-hidden="true" />
    </template>
  </NButton>
</template>

<script setup lang="ts">
// The one way to close a detail area (design-spec §3.4 尺寸表, §4.5): a 28px round ✕ icon button
// at the area's top right; 「收起」 is its accessible name only. Clicks fall through to NButton.
import Dismiss20Regular from '@vicons/fluent/es/Dismiss20Regular'
import { NButton } from 'naive-ui'

import { uiText } from '../ui-text'

defineProps<{ label?: string }>()
</script>

<style scoped>
.ma-detail-close {
  flex: none;
  /* Naive UI marks `circle` only through its CSS variables, so the page-wide control radius
     would square this button; icon buttons stay round (design-spec §3.4 圆角). */
  border-radius: 50% !important;
}
.ma-detail-close :deep(.n-button__icon) {
  width: 16px;
  height: 16px;
  font-size: 16px;
}
.ma-detail-close__icon {
  width: 16px;
  height: 16px;
}
</style>
