<template>
  <section
    class="rank-details"
    :class="{ 'rank-details-embedded': embedded }"
    :aria-label="uiText('matchOpponentRankTitle')"
  >
    <MemberAnalysisEmpty v-if="!ranks" :text="uiText('matchOpponentCaptureMissing')" />
    <template v-else>
      <div
        class="rank-detail-scroll"
        tabindex="0"
        role="region"
        :aria-label="uiText('matchOpponentTable')"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{{ uiText('matchOpponentRole') }}</th>
              <th scope="col">{{ uiText('rankSolo') }}</th>
              <th scope="col">{{ uiText('rankFlex') }}</th>
              <th scope="col">{{ uiText('matchOpponentQueryStatus') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="opponent in ranks.opponents" :key="opponent.slot">
              <th scope="row">
                <div class="rank-identity">
                  <span class="rank-slot">{{
                    uiText('matchOpponentSlot', { slot: opponent.slot })
                  }}</span
                  ><span class="rank-champion">{{ championLabel(opponent.champion) }}</span>
                </div>
                <span class="rank-role"
                  ><span class="rank-role-label"
                    ><PositionIcon
                      v-if="knownMatchRole(opponent.role)"
                      class="rank-role-icon"
                      :position="opponent.role ?? undefined"
                      aria-hidden="true"
                    /><span>{{ localizedMatchRole(opponent.role) }}</span></span
                  ></span
                >
              </th>
              <td>
                <span class="rank-entry">
                  <img
                    v-if="rankMedal(opponent.snapshot, 'solo')"
                    :src="rankMedal(opponent.snapshot, 'solo')"
                    :data-tier="
                      opponent.snapshot.solo.status === 'ranked'
                        ? opponent.snapshot.solo.rank.tier
                        : undefined
                    "
                    class="rank-medal"
                    width="24"
                    height="24"
                    alt=""
                  />
                  <span
                    class="rank-value"
                    :class="{ 'rank-value-missing': opponent.snapshot.solo.status === 'missing' }"
                    >{{ queueRankText(opponent.snapshot, 'solo') }}</span
                  >
                </span>
              </td>
              <td>
                <span class="rank-entry">
                  <img
                    v-if="rankMedal(opponent.snapshot, 'flex')"
                    :src="rankMedal(opponent.snapshot, 'flex')"
                    :data-tier="
                      opponent.snapshot.flex.status === 'ranked'
                        ? opponent.snapshot.flex.rank.tier
                        : undefined
                    "
                    class="rank-medal"
                    width="24"
                    height="24"
                    alt=""
                  />
                  <span
                    class="rank-value"
                    :class="{ 'rank-value-missing': opponent.snapshot.flex.status === 'missing' }"
                    >{{ queueRankText(opponent.snapshot, 'flex') }}</span
                  >
                </span>
              </td>
              <td>
                <span v-if="opponent.snapshot.reason" class="rank-state">{{
                  rankFailureText(opponent.snapshot)
                }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
import type {
  OpponentRanks,
  PlayerRankSnapshot,
  RankQueue,
  RankValue
} from '@shared/shards/member-analysis/opponent-ranks'
import IronMedal from '@renderer-shared/assets/ranked-icons-large/iron.png'
import BronzeMedal from '@renderer-shared/assets/ranked-icons-large/bronze.png'
import SilverMedal from '@renderer-shared/assets/ranked-icons-large/silver.png'
import GoldMedal from '@renderer-shared/assets/ranked-icons-large/gold.png'
import PlatinumMedal from '@renderer-shared/assets/ranked-icons-large/platinum.png'
import EmeraldMedal from '@renderer-shared/assets/ranked-icons-large/emerald.png'
import DiamondMedal from '@renderer-shared/assets/ranked-icons-large/diamond.png'
import MasterMedal from '@renderer-shared/assets/ranked-icons-large/master.png'
import GrandmasterMedal from '@renderer-shared/assets/ranked-icons-large/grandmaster.png'
import ChallengerMedal from '@renderer-shared/assets/ranked-icons-large/challenger.png'
import { knownMatchRole, localizedMatchRole, queueRankText, rankFailureText } from './format'
import { modernChampionEntries } from '../modern-champion-resources'
import { uiText } from '../ui-text'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import { computed } from 'vue'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
defineProps<{ ranks?: OpponentRanks; embedded?: boolean }>()
const medals: Record<RankValue['tier'], string> = {
  IRON: IronMedal,
  BRONZE: BronzeMedal,
  SILVER: SilverMedal,
  GOLD: GoldMedal,
  PLATINUM: PlatinumMedal,
  EMERALD: EmeraldMedal,
  DIAMOND: DiamondMedal,
  MASTER: MasterMedal,
  GRANDMASTER: GrandmasterMedal,
  CHALLENGER: ChallengerMedal
}
const rankMedal = (snapshot: PlayerRankSnapshot, queue: RankQueue) => {
  const value = snapshot[queue]
  return value.status === 'ranked' ? medals[value.rank.tier] : undefined
}
const league = useLeagueClientStore()
const championKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9\p{L}]/gu, '')
const championLabels = computed(() => {
  const labels = new Map(
    Object.values(league.gameData.champions)
      .filter(({ name }) => name.trim())
      .map(({ id, name }) => [String(id), name] as const)
  )
  for (const [, champion] of modernChampionEntries(league.gameData.champions)) {
    if (!champion.name.trim()) continue
    labels.set(championKey(champion.alias), champion.name)
    labels.set(championKey(champion.name), champion.name)
  }
  return labels
})
const championLabel = (value: string | null) =>
  value ? (championLabels.value.get(championKey(value)) ?? value) : uiText('matchChampionUnknown')
</script>
<style scoped>
.rank-details {
  grid-column: 1 / -1;
  min-width: 0;
  border-top: 1px solid var(--ma-grid);
  padding-top: 16px;
  color: var(--la-color-text-primary);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  line-height: 1.5;
}
.rank-details-embedded {
  border-top: 0;
  padding-top: 0;
}
.rank-detail-scroll {
  overflow-x: auto;
}
.rank-detail-scroll:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.rank-entry {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.rank-entry > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
/* Rank badges by place (design-spec §3.4): inline with the rank text, 24. */
.rank-medal {
  display: block;
  width: var(--ma-rank-badge-inline);
  height: var(--ma-rank-badge-inline);
  flex: 0 0 var(--ma-rank-badge-inline);
  object-fit: contain;
  /* Align the artwork with the neighboring text, not just its line box. */
  transform: translateY(1px);
}
.rank-medal[data-tier='BRONZE'],
.rank-medal[data-tier='SILVER'] {
  /* These native emblems already have lower artwork within the same box. */
  transform: none;
}
.rank-medal[data-tier='IRON'] {
  /* The iron emblem's painted center sits lower than the other native tiers. */
  transform: translateY(-1.5px);
}
.rank-medal[data-tier='CHALLENGER'] {
  /* Preserve the crown's additional 2px correction; total shift is only 3px. */
  transform: translateY(3px);
}
table {
  width: 100%;
  min-width: 660px;
  border-collapse: collapse;
  font-size: 14px;
}
th,
td {
  padding: 9px 12px;
  text-align: left;
  border-bottom: 1px solid var(--ma-grid);
  font-weight: 400;
}
.rank-details-embedded {
  font-family: inherit;
  font-size: 14px;
  line-height: 1.5;
}
.rank-details-embedded table {
  table-layout: fixed;
  font-family: inherit;
  font-size: 14px;
}
.rank-details-embedded th,
.rank-details-embedded td {
  padding: 8px 10px;
  vertical-align: middle;
}
.rank-details-embedded thead th {
  background: rgb(var(--la-card-border-rgb) / 0.06);
  line-height: 20px;
}
.rank-details-embedded thead th:first-child {
  width: 22%;
}
.rank-details-embedded thead th:nth-child(2),
.rank-details-embedded thead th:nth-child(3) {
  width: 21%;
}
.rank-details-embedded tbody tr:last-child th,
.rank-details-embedded tbody tr:last-child td {
  border-bottom: 0;
}
.rank-identity {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: baseline;
}
.rank-champion {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.rank-slot {
  font-size: 12px;
  color: var(--ma-muted);
}
.rank-champion,
.rank-value {
  font-size: 14px;
  color: var(--la-color-text-primary);
}
.rank-role,
.rank-state {
  display: block;
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
}
.rank-role {
  margin-top: 2px;
}
.rank-role-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  vertical-align: middle;
}
.rank-role-label > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.rank-role-icon {
  width: var(--ma-lane-icon-size);
  height: var(--ma-lane-icon-size);
  font-size: var(--ma-lane-icon-size);
  flex: 0 0 var(--ma-lane-icon-size);
}
.rank-value-missing {
  color: var(--ma-muted);
  font-weight: 400;
}
</style>
