<template>
  <NScrollbar>
    <div class="box-border space-y-4 p-4">
      <div class="text-lg font-bold">{{ t('debugTools.matchHistoryFilters') }}</div>
      <!-- <MatchHistoryFilters /> -->
    </div>
  </NScrollbar>
</template>

<script setup lang="ts">
import { useTranslation } from 'i18next-vue'
import { NScrollbar } from 'naive-ui'

const { t } = useTranslation()

// import MatchHistoryFilters from '@main-window/views/player-tabs/components/player-tab/widgets/match-history-filters/MatchHistoryFilters.vue'
</script>
