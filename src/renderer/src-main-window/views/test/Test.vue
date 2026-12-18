<template>
  <TabbedPage
    :icon="ToolFilled"
    :title="t('navigation.sidebar.menu.test')"
    :tabs="tabs"
    route-name="test"
    default-tab="markdown"
    disable-transition
  />
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import { ToolFilled } from '@vicons/antd'
import {
  ArrowSync24Filled,
  DataUsage24Filled,
  DocumentText24Filled,
  Filter20Regular,
  Keyboard24Regular
} from '@vicons/fluent'
import { computed } from 'vue'

import TabbedPage, { TabConfig } from '@main-window/components/TabbedPage.vue'

import GameDataTest from './GameDataTest.vue'
import KeyboardShortcutsTest from './KeyboardShortcutsTest.vue'
import MarkdownTest from './MarkdownTest.vue'
import MatchHistoryFiltersTest from './MatchHistoryFiltersTest.vue'
import SelfUpdateTest from './SelfUpdateTest.vue'

const { t } = useTranslation()

const tabs = computed<TabConfig[]>(() => [
  {
    key: 'markdown',
    name: t('debugTools.markdown.title'),
    icon: DocumentText24Filled,
    component: MarkdownTest
  },
  {
    key: 'self-update',
    name: t('debugTools.selfUpdate.title'),
    icon: ArrowSync24Filled,
    component: SelfUpdateTest
  },
  {
    key: 'game-data',
    name: t('debugTools.gameData.title'),
    icon: DataUsage24Filled,
    component: GameDataTest
  },
  {
    key: 'match-history-filters',
    name: t('debugTools.matchHistoryFilters'),
    icon: Filter20Regular,
    component: MatchHistoryFiltersTest
  },
  {
    key: 'keyboard-shortcuts',
    name: t('debugTools.shortcuts.title'),
    icon: Keyboard24Regular,
    component: KeyboardShortcutsTest
  }
])
</script>
