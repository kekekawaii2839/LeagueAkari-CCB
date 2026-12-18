<template>
  <NModal
    :show="store.session !== null"
    preset="card"
    size="small"
    :bordered="false"
    :closable="false"
    :auto-focus="false"
    :title="text('title')"
    class="feature-intro-dialog"
    :style="{ width: 'min(520px, calc(100vw - 48px))' }"
    @update:show="(show: boolean) => !show && store.close()"
    @after-enter="focusPrimary"
    @after-leave="clearShown"
  >
    <template v-if="page">
      <div v-if="pictureUrl" class="feature-intro-picture">
        <img :src="pictureUrl" alt="" draggable="false" />
      </div>
      <h2 class="feature-intro-name">
        <NIcon v-if="pageIcon" :component="pageIcon" :size="16" />
        <span>{{ featureIntroPageName(page.subject) }}</span>
        <span v-if="page.heading" class="feature-intro-heading">
          · {{ text(`heading.${page.id}`) }}
        </span>
      </h2>
      <p class="feature-intro-text">{{ text(`text.${page.id}`) }}</p>
    </template>
    <template #footer>
      <div v-if="session" class="feature-intro-footer">
        <div
          v-if="session.pages.length > 1"
          class="feature-intro-dots"
          :style="{ '--feature-intro-current': themeVars.primaryColor }"
          role="img"
          :aria-label="text('pageOf', { current: session.index + 1, total: session.pages.length })"
        >
          <span
            v-for="(_, index) in session.pages"
            :key="index"
            :class="{ current: index === session.index }"
          />
        </div>
        <NButton v-if="!isLast" size="small" quaternary @click="store.close()">
          {{ text('skip') }}
        </NButton>
        <NButton v-if="page?.open" size="small" secondary @click="openPage(page.open)">
          {{ text(`open.${page.open}`) }}
        </NButton>
        <NButton ref="primaryButton" size="small" type="primary" @click="store.advance()">
          {{ isLast ? text('done') : text('next') }}
        </NButton>
      </div>
    </template>
  </NModal>
</template>

<script setup lang="ts">
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { DocumentBulletList24Regular } from '@vicons/fluent'
import { GroupsRound, ViewModuleRound } from '@vicons/material'
import { NButton, NIcon, NModal, useThemeVars } from 'naive-ui'
import { type Component, computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'

import type { FeatureIntroPageTarget } from './cards'
import { featureIntroPageName, useFeatureIntroText } from './copy'
import { featureIntroPictureUrl } from './pictures'
import { useFeatureIntroStore } from './store'

const store = useFeatureIntroStore()
const appCommonStore = useAppCommonStore()
const router = useRouter()
const text = useFeatureIntroText()
const themeVars = useThemeVars()

// What is on screen: kept through the closing animation so the card does not empty out.
const session = shallowRef(store.session)
const page = computed(() => session.value?.pages[session.value.index] ?? null)
function clearShown() {
  if (!store.session) session.value = null
}
const isLast = computed(() =>
  session.value ? session.value.index === session.value.pages.length - 1 : true
)
const pictureUrl = computed(() =>
  page.value ? featureIntroPictureUrl(page.value.image, appCommonStore.colorTheme) : null
)

// Overview pages carry the sidebar icon of the page they introduce.
const OPEN_ICONS: Record<FeatureIntroPageTarget, Component> = {
  'member-analysis': GroupsRound,
  bp: ViewModuleRound,
  'patch-notes': DocumentBulletList24Regular
}
const pageIcon = computed(() => (page.value?.open ? OPEN_ICONS[page.value.open] : null))

const ROUTE_NAMES: Record<FeatureIntroPageTarget, string> = {
  'member-analysis': 'member-analysis',
  bp: 'champion-pool',
  'patch-notes': 'patch-notes'
}

function openPage(target: FeatureIntroPageTarget) {
  store.close()
  router.replace({ name: ROUTE_NAMES[target] }).catch(() => {})
}

// Focus the main button once the dialog is in and on every page, so Enter keeps paging.
const primaryButton = useTemplateRef<InstanceType<typeof NButton>>('primaryButton')
function focusPrimary() {
  ;(primaryButton.value?.$el as HTMLElement | undefined)?.focus()
}
watch(
  () => store.session,
  async (next, previous) => {
    if (!next) return
    session.value = next
    // Keys pressed while it opens must not reach the page underneath (tabs, search boxes).
    if (!previous) (document.activeElement as HTMLElement | null)?.blur()
    else if (next.index !== previous.index) {
      await nextTick()
      focusPrimary()
    }
  },
  { flush: 'post' }
)
</script>

<style scoped>
.feature-intro-picture {
  width: 100%;
  aspect-ratio: 16 / 9;
  /* Short windows keep the text and buttons in view: the picture gives way first. */
  max-height: calc(100vh - 300px);
  min-height: 120px;
  overflow: hidden;
  border-radius: 6px;
  background: rgb(var(--la-card-border-rgb) / 0.08);
}

.feature-intro-picture img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: left top;
  user-select: none;
}

.feature-intro-name {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 14px 0 4px;
  font-size: 14px;
  font-weight: 600;
  line-height: 20px;
}

.feature-intro-heading {
  font-weight: 400;
  color: var(--ma-muted, color-mix(in srgb, var(--la-color-text-primary) 70%, transparent));
}

.feature-intro-text {
  min-height: calc(13px * 1.6 * 3);
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}

.feature-intro-footer {
  display: flex;
  align-items: center;
  gap: 8px;
}

.feature-intro-dots {
  display: flex;
  flex: 1;
  gap: 6px;
}

.feature-intro-dots span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgb(var(--la-card-border-rgb) / 0.3);
}

.feature-intro-dots span.current {
  background: var(--feature-intro-current);
}

.feature-intro-footer > :first-child:not(.feature-intro-dots) {
  margin-left: auto;
}
</style>
