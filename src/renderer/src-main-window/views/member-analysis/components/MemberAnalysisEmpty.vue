<template>
  <div class="ma-state-empty" role="status">
    <p class="ma-state-empty__text">{{ text }}</p>
    <NButton v-if="action" secondary :disabled="actionDisabled" @click="emit('action')">{{
      action
    }}</NButton>
  </div>
</template>

<script setup lang="ts">
// The one empty state (design-spec §5 空状态): one sentence and at most one button, in place
// of the table or chart, with the same 14px text and padding on every page.
import { NButton } from 'naive-ui'

defineProps<{ text: string; action?: string; actionDisabled?: boolean }>()
const emit = defineEmits<{ action: [] }>()
</script>

<style scoped>
.ma-state-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  box-sizing: border-box;
  /* No outer padding or margin: block spacing comes from the parent's gap (design-spec §3.4). */
  padding: 0;
  text-align: center;
}
.ma-state-empty__text {
  margin: 0;
  color: var(--ma-muted);
  font-size: 14px;
  font-weight: 400;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
</style>
