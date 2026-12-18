<template>
  <main class="patch-notes-page member-analysis-page">
    <header
      class="patch-notes-header border-b border-black/10 text-black/80 dark:border-white/10 dark:text-white/80"
    >
      <NIcon :component="DocumentBulletList24Regular" :size="24" />
      <h1>{{ uiText('patchNotesTitle') }}</h1>
    </header>
    <div class="patch-notes-content"><PatchNotesPanel :active="active" /></div>
  </main>
</template>
<script setup lang="ts">
import { DocumentBulletList24Regular } from '@vicons/fluent'
import { NIcon } from 'naive-ui'
import { onActivated, onDeactivated, ref } from 'vue'
import { usePageFeatureIntro } from '@main-window/shards/feature-intro/usePageFeatureIntro'
import PatchNotesPanel from '../member-analysis/version-trend/PatchNotesPanel.vue'
import { uiText } from '../member-analysis/ui-text'
import '../member-analysis/member-analysis-visuals.css'
const active = ref(true)
onActivated(() => {
  active.value = true
})
onDeactivated(() => {
  active.value = false
})
usePageFeatureIntro(() => 'patch-notes')
</script>
<style scoped>
.patch-notes-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  color: var(--la-color-text-primary);
}
/* Original Akari TabbedPage header: 24px icon, 16/700 title, 8px gap, 24px sides, bottom border,
   34px tall with the title 5px from the top and 4px above the border. */
.patch-notes-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 24px 4px;
}
.patch-notes-header h1 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
}
.patch-notes-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px 24px;
}
</style>
