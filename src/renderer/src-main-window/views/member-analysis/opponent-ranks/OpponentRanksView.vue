<template>
  <div class="ma-panel ma-workspace ma-page-narrow opponent-ranks-view">
    <OpponentRankSummary
      :games="games"
      :refresh-disabled="!store.settings?.enabled || !store.capabilities?.workerAvailable"
      @clear-filters="store.resetFilters()"
      @refresh="memberAnalysis.startRefresh"
    />
  </div>
</template>

<script setup lang="ts">
import { useInstance } from '@renderer-shared/shards'
import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { useMemberAnalysisData } from '../useMemberAnalysisData'
import OpponentRankSummary from './OpponentRankSummary.vue'

const store = useMemberAnalysisStore()
const memberAnalysis = useInstance(MemberAnalysisRenderer)
const { games } = useMemberAnalysisData()
</script>
