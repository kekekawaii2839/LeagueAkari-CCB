<template>
  <div class="analysis-settings-pane">
    <MemberAnalysisSettingsDrawer
      v-if="store.settings"
      ref="form"
      embedded
      :show="active"
      :settings="store.settings"
      :focus-section="store.settingsFocus"
      :saving="savingSettings"
      :save-error="settingsError"
      :cleanup-error="cleanupError"
      :storage-status="store.storageStatus"
      :cleanup-preview="store.cleanupPreview"
      :cleaning="cleaning"
      @update:show="emit('discard')"
      @save="saveSettings"
      @preview-cleanup="previewCleanup"
      @confirm-cleanup="confirmCleanup"
    />
    <!-- Same notice bar as every other read failure (design-spec §5 提示条, §4.6). -->
    <MemberAnalysisAlert
      v-else
      :title="uiText('settingsUnavailableTitle')"
      :on-retry="() => memberAnalysis.reload()"
    />
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useInstance } from '@renderer-shared/shards'
import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import MemberAnalysisSettingsDrawer from '@main-window/views/member-analysis/MemberAnalysisSettingsDrawer.vue'
import MemberAnalysisAlert from '@main-window/views/member-analysis/components/MemberAnalysisAlert.vue'
import { uiText } from '@main-window/views/member-analysis/ui-text'
defineProps<{ active: boolean }>()
const emit = defineEmits<{ discard: [] }>()
const message = useMessage()
const store = useMemberAnalysisStore()
const memberAnalysis = useInstance(MemberAnalysisRenderer)
const form = ref<InstanceType<typeof MemberAnalysisSettingsDrawer> | null>(null)
const savingSettings = ref(false)
const saveFailed = ref(false)
const cleanupErrorKey = ref<'cleanupPreviewFailed' | 'cleanupFailed' | null>(null)
const settingsError = computed(() => (saveFailed.value ? uiText('saveFailed') : ''))
const cleanupError = computed(() => (cleanupErrorKey.value ? uiText(cleanupErrorKey.value) : ''))
const cleaning = ref(false)
defineExpose({ canLeave: () => form.value?.requestClose(false) ?? true })
async function saveSettings(
  settings: Parameters<MemberAnalysisRenderer['updateSettings']>[0],
  complete: (saved: NonNullable<typeof store.settings> | null) => void
) {
  if (savingSettings.value) {
    complete(null)
    return
  }
  savingSettings.value = true
  try {
    saveFailed.value = false
    const result = await memberAnalysis.updateSettings(settings)
    if (result.ok) {
      complete(result.value)
      message.success(uiText('settingsSaved'))
    } else {
      saveFailed.value = true
      complete(null)
    }
  } catch {
    saveFailed.value = true
    complete(null)
  } finally {
    savingSettings.value = false
  }
}

async function previewCleanup() {
  cleaning.value = true
  try {
    cleanupErrorKey.value = null
    const result = await memberAnalysis.previewCleanup()
    if (!result.ok) cleanupErrorKey.value = 'cleanupPreviewFailed'
  } catch {
    cleanupErrorKey.value = 'cleanupPreviewFailed'
  } finally {
    cleaning.value = false
  }
}

async function confirmCleanup(previewId: string) {
  cleaning.value = true
  try {
    cleanupErrorKey.value = null
    const result = await memberAnalysis.confirmCleanup(previewId)
    if (!result.ok) cleanupErrorKey.value = 'cleanupFailed'
  } catch {
    cleanupErrorKey.value = 'cleanupFailed'
  } finally {
    cleaning.value = false
  }
}
</script>
<style scoped>
.analysis-settings-pane {
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
</style>
