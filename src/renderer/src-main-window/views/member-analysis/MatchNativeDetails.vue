<template>
  <section class="native-match" :aria-label="uiText('matchNativeRegion')" :aria-busy="loading">
    <MemberAnalysisLoading v-if="loading" />
    <MemberAnalysisAlert v-else-if="error" :title="error" @retry="load" />
    <MemberAnalysisEmpty v-else-if="!match" :text="uiText('dataNeedsRefresh')" />
    <template v-else>
      <p v-if="!match.details">{{ uiText('dataNeedsRefresh') }}</p>
      <div
        class="native-match-scroll"
        tabindex="0"
        role="region"
        :aria-label="uiText('matchNativeScroll')"
      >
        <MatchCard
          :summary="match.summary"
          :details="match.details"
          :extra-details-tab-label="uiText('matchOpponentRankTab')"
          is-expanded
          :hide-privacy="appStore.settings.streamerMode"
          @load-details="load"
          @navigate-to-summoner-by-puuid="navigate"
        >
          <template #extra-details-tab
            ><OpponentRankDetails :ranks="opponentRanks" embedded
          /></template>
        </MatchCard>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
import { uiText } from './ui-text'
import OpponentRankDetails from './opponent-ranks/OpponentRankDetails.vue'
import type { OpponentRanks } from '@shared/shards/member-analysis/opponent-ranks'
import MatchCard from '@renderer-shared/components/match-card/MatchCard.vue'
import { useInstance } from '@renderer-shared/shards'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { computed } from 'vue'
import MemberAnalysisAlert from './components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from './components/MemberAnalysisLoading.vue'
import { PlayerTabsRenderer } from '@main-window/shards/player-tabs'
import { useMemberMatchDetails } from './useMemberMatchDetails'

const props = withDefaults(
  defineProps<{ gameId: number; active?: boolean; opponentRanks?: OpponentRanks }>(),
  { active: true }
)
const { navigateToTabByPuuidAndSgpServerId } = useInstance(PlayerTabsRenderer).useNavigateToTab()
const appStore = useAppCommonStore()
const {
  match,
  loading,
  error: readError,
  load
} = useMemberMatchDetails(
  () => props.gameId,
  () => props.active
)
const error = computed(() => (readError.value ? uiText('matchNativeReadFailed') : ''))
function navigate(puuid: string) {
  if (match.value) void navigateToTabByPuuidAndSgpServerId(puuid, match.value.serverId)
}
</script>
<style scoped>
.native-match {
  min-width: 0;
  grid-column: 1 / -1;
}
/* The shared states carry no outer spacing; keep them clear of the match row above. */
.native-match > :is(.ma-state-loading, .ma-state-empty, .ma-state-alert) {
  margin-top: 8px;
}
.native-match p {
  color: var(--ma-muted);
  font-size: 12px;
}
.native-match-scroll {
  overflow-x: auto;
  min-width: 0;
}
.native-match-scroll:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
</style>
