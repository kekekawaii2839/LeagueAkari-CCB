<template>
  <header class="member-analysis-header border-b border-black/10 dark:border-white/10">
    <div class="member-analysis-heading text-black/80 dark:text-white/80">
      <NIcon class="member-analysis-heading__icon" :component="GroupsRound" aria-hidden="true" />
      <div id="member-analysis-title" class="member-analysis-heading__title">
        {{ uiText('shellTitle') }}
      </div>
    </div>

    <div v-if="$slots.filters" class="member-analysis-header__filters"><slot name="filters" /></div>

    <div class="member-analysis-header__actions">
      <!-- One entry for data information: update time, sample composition and, when refresh is
           unavailable, the reason with its settings action. -->
      <NPopover
        v-if="infoVisible"
        v-model:show="infoOpen"
        trigger="click"
        placement="bottom-end"
        :style="{ maxWidth: '320px' }"
      >
        <template #trigger
          ><NButton
            ref="infoTrigger"
            size="small"
            quaternary
            :aria-label="uiText('shellDataInfo')"
            :aria-expanded="infoOpen"
            @keydown.esc.prevent="closeInfo"
            ><template #icon><NIcon :component="ScheduleRound" /></template></NButton
        ></template>
        <div ref="infoContent" class="data-info-content" @keydown.esc.prevent.stop="closeInfo">
          <p v-if="timestampVisible">
            <time :datetime="generatedAt ?? undefined">{{
              uiText('shellUpdated', { time: formattedGeneratedAt })
            }}</time>
          </p>
          <p v-if="sampleComposition">{{ sampleComposition }}</p>
          <template v-if="reasonVisible">
            <p>{{ refreshReason?.text }}</p>
            <NButton v-if="reasonHasAction" size="small" @click="openReasonSettings">{{
              uiText(refreshReason?.kind === 'members' ? 'configureMembers' : 'openSettings')
            }}</NButton>
          </template>
        </div>
      </NPopover>
      <NButton
        v-if="showRefresh"
        :aria-label="uiText('shellRefresh')"
        size="small"
        secondary
        :disabled="refreshDisabled"
        :loading="loading"
        @click="$emit('refresh')"
      >
        <template #icon><NIcon :component="RefreshRound" /></template>
        {{ uiText('shellRefresh') }}
      </NButton>
    </div>
  </header>
</template>

<script setup lang="ts">
import { GroupsRound, RefreshRound, ScheduleRound } from '@vicons/material'
import { NButton, NIcon, NPopover } from 'naive-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { uiLocale, uiText } from './ui-text'

const props = withDefaults(
  defineProps<{
    generatedAt: string | null
    loading: boolean
    refreshDisabled: boolean
    showRefresh?: boolean
    showDataTimestamp?: boolean
    refreshReason?: { kind: 'closed' | 'members' | 'service'; text: string } | null
    /** Same-team sample composition; only when the scope admits 3- or 4-member games. */
    sampleComposition?: string | null
  }>(),
  { showRefresh: true, showDataTimestamp: true, sampleComposition: null }
)
const timestampVisible = computed(() => props.showDataTimestamp && Boolean(props.generatedAt))
// Every refresh-unavailable reason lives in the popover; only fixable ones get a settings action.
const reasonVisible = computed(() => props.showRefresh && Boolean(props.refreshReason))
const reasonHasAction = computed(
  () => reasonVisible.value && props.refreshReason?.kind !== 'service'
)
const infoVisible = computed(
  () => timestampVisible.value || Boolean(props.sampleComposition) || reasonVisible.value
)

const formattedGeneratedAt = computed(() => {
  if (!props.generatedAt) return ''
  const value = new Date(props.generatedAt)
  if (!Number.isFinite(value.getTime())) return props.generatedAt
  return new Intl.DateTimeFormat(uiLocale(), {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(value)
})

const emit = defineEmits<{
  refresh: []
  settings: [section?: 'members' | null]
}>()
const infoOpen = ref(false)
const infoTrigger = ref<InstanceType<typeof NButton> | null>(null)
const infoContent = ref<HTMLElement | null>(null)
// The popover is teleported to the end of the page, so Tab from the trigger would skip it: when it
// holds an action, move focus to that action on open.
watch(infoOpen, async (open) => {
  if (!open || !reasonHasAction.value) return
  await nextTick()
  const content = infoContent.value
  if (typeof content?.querySelector !== 'function') return
  content.querySelector<HTMLElement>('button:not([disabled]), [href], [tabindex]')?.focus()
})
async function closeInfo() {
  infoOpen.value = false
  await nextTick()
  infoTrigger.value?.$el?.focus()
}
function openReasonSettings() {
  infoOpen.value = false
  emit('settings', props.refreshReason?.kind === 'members' ? 'members' : null)
}
watch(
  () => props.refreshReason?.kind,
  () => {
    infoOpen.value = false
  }
)
</script>

<style scoped>
.member-analysis-header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  flex: none;
  min-width: 0;
  align-items: start;
  column-gap: 24px;
  row-gap: 12px;
  /* Original Akari TabbedPage header, 34 tall: the 28px controls of the header row sit 3px from the
     top and 2px above the border, so the 24px title is 5px from the top and 4px above the border. */
  padding: 3px 24px 2px;
}

.member-analysis-header__filters {
  min-width: 0;
  width: 100%;
}

/* Original Akari TabbedPage header: 24px icon in the text color, 16/700 title, 8px gap, centered on
   the 28px header-row controls. */
.member-analysis-heading {
  display: flex;
  min-width: 0;
  min-height: 28px;
  align-items: center;
  gap: 8px;
}

.member-analysis-heading__icon {
  flex: none;
  font-size: 24px;
}

.member-analysis-heading__title {
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
}

.member-analysis-header__actions {
  display: flex;
  grid-column: 3;
  flex: none;
  align-items: center;
  min-height: 28px;
  gap: 8px;
}

@media (max-width: 720px) {
  .member-analysis-header {
    column-gap: 16px;
    row-gap: 8px;
  }
}
</style>

<style scoped>
.data-info-content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.data-info-content p {
  margin: 0;
}
</style>
