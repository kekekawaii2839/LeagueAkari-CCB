<template>
  <span class="member-table-identity" :title="player">
    <MemberProfileAvatar :icon-id="store.memberProfileIcons?.[player] ?? null" :size="28" />
    <span class="member-table-name">{{ (name ?? player).split('#')[0] }}</span>
  </span>
</template>

<script setup lang="ts">
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import MemberProfileAvatar from './MemberProfileAvatar.vue'

// A member in a table cell (design-spec §3.4 尺寸表, §5 身份): 28 avatar + name 14/600.
// Tables show no #tag; the full Riot ID stays in the title. `name` is the page's own label
// for the member when it has one.
defineProps<{ player: string; name?: string }>()
const store = useMemberAnalysisStore()
</script>

<style scoped>
.member-table-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.member-table-name {
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
  /* One line: a long name ends in 「…」 instead of breaking mid-word; the full Riot ID is in the
     hover title, and the text itself stays whole for screen readers. */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
