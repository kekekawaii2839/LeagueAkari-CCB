<template>
  <section ref="root" class="rank-summary" :aria-label="uiText('rankTabTitle')">
    <header class="rank-heading">
      <MemberAnalysisSegments
        :model-value="queue"
        :options="queueOptions"
        :ariaLabel="uiText('rankQueue')"
        aria-controls="opponent-rank-comparison"
        @update:model-value="selectQueue"
      />
    </header>
    <MemberAnalysisEmpty
      v-if="!stats.totalGames"
      :text="uiText('rankEmptyMatches')"
      :action="uiText('resetFilterConditions')"
      @action="emit('clear-filters')"
    />
    <MemberAnalysisEmpty
      v-else-if="!stats.lastFetchedAt"
      :text="uiText('rankRecovery')"
      :action="uiText('shellRefresh')"
      :action-disabled="refreshDisabled"
      @action="emit('refresh')"
    />
    <div v-else id="opponent-rank-comparison" class="rank-columns">
      <div class="rank-comparison">
        <div
          class="rank-table-wrap"
          tabindex="0"
          role="region"
          :aria-label="uiText('rankTableTitle')"
        >
          <table data-pinned-header>
            <caption class="sr-only">
              {{
                uiText('rankTableTitle')
              }}
            </caption>
            <colgroup>
              <col class="identity-col" />
              <col />
              <col />
              <col class="sample-col" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{{ uiText('rankTier') }}</th>
                <th scope="col">
                  {{ uiText('rankAppearances') }}
                  <div class="rank-axis distribution-axis" aria-hidden="true">
                    <span>0</span><span>{{ scaleMax }}</span>
                  </div>
                </th>
                <th scope="col">
                  <MetricHelp
                    :label="uiText('rankGroupedRate')"
                    :definition="uiText('rankRateHelp')"
                  />
                  <div class="rank-axis rate-axis" aria-hidden="true">
                    <span>0%</span><span>50%</span><span>100%</span>
                  </div>
                </th>
                <th scope="col" class="rank-sample">
                  {{ uiText('rankGroupedGames') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in stats.rows"
                :key="row.tier"
                :class="{ selected: selected?.tier === row.tier }"
                @click="toggleTier(row.tier)"
              >
                <th scope="row">
                  <button
                    class="rank-identity"
                    type="button"
                    :aria-pressed="selected?.tier === row.tier"
                    :aria-label="rowLabel(row)"
                    @click.stop="toggleTier(row.tier)"
                  >
                    <img :src="medals[row.tier]" alt="" />
                    <span>{{ localizedRankTier(row.tier) }}</span>
                  </button>
                </th>
                <td>
                  <div class="rank-distribution">
                    <span class="rank-track" aria-hidden="true"
                      ><i
                        :style="{
                          width: `${(row.appearances / scaleMax) * 100}%`
                        }"
                    /></span>
                    <b>{{ row.appearances }}</b>
                  </div>
                </td>
                <td>
                  <div class="rank-rate">
                    <WinRateInterval
                      :wins="row.wins"
                      :games="row.games"
                      :low="row.games > 0 && row.games < 10"
                      :label="uiText('rankGroupedRate')"
                    />
                    <b :class="winRateClass(row.winRate)">{{ percent(row.winRate) }}</b>
                  </div>
                </td>
                <td class="rank-sample">
                  {{ uiText('rankGamesValue', { count: row.games }) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <aside class="rank-aside">
        <section class="rank-selection" :aria-label="uiText('rankSelected')" aria-live="polite">
          <template v-if="selected">
            <div class="rank-selection-heading">
              <img :src="medals[selected.tier]" alt="" />
              <div>
                <strong class="ma-group-title">{{ localizedRankTier(selected.tier) }}</strong>
              </div>
            </div>
            <div class="rank-selected-rate">
              <span :class="winRateClass(selected.winRate)">{{ percent(selected.winRate) }}</span
              ><small>{{ uiText('rankGroupedRate') }}</small>
            </div>
            <dl>
              <div>
                <dt>{{ uiText('rankWinsLosses') }}</dt>
                <dd>
                  {{
                    selected.games
                      ? uiText('rankWinsLossesValue', {
                          wins: selected.wins,
                          losses: selected.games - selected.wins
                        })
                      : '—'
                  }}
                </dd>
              </div>
              <div>
                <dt>{{ uiText('rankWilson') }}</dt>
                <dd>{{ intervalText(selected) }}</dd>
              </div>
              <div>
                <dt>{{ uiText('rankAppearances') }}</dt>
                <dd>
                  {{
                    uiText('rankAppearancesValue', {
                      count: selected.appearances
                    })
                  }}
                </dd>
              </div>
              <div>
                <dt>{{ uiText('rankRankedShare') }}</dt>
                <dd>
                  {{ percent(stats.ranked ? selected.appearances / stats.ranked : null) }}
                </dd>
              </div>
            </dl>
          </template>
        </section>
      </aside>
    </div>
  </section>
</template>
<script setup lang="ts">
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { type RankQueue, type RankValue } from '@shared/shards/member-analysis/opponent-ranks'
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
import { computed, ref, watch } from 'vue'
import MemberAnalysisSegments from '../components/MemberAnalysisSegments.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MetricHelp from '../MetricHelp.vue'
import WinRateInterval from '../WinRateInterval.vue'
import { formatMetric } from '../metric-defs'
import { uiText } from '../ui-text'
import { winRateClass } from '../visualization'
import { summarizeOpponentRanks } from './analysis'
import { localizedRankTier } from './format'
import { useStickyTableHeader } from '../useStickyTableHeader'

const props = defineProps<{ games: MemberAnalysisGame[]; refreshDisabled?: boolean }>()
const root = ref<HTMLElement | null>(null)
useStickyTableHeader(root)
const emit = defineEmits<{ 'clear-filters': []; refresh: [] }>()
type Tier = RankValue['tier']
type Row = ReturnType<typeof summarizeOpponentRanks>['rows'][number]
const medals: Record<Tier, string> = {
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
const queue = ref<RankQueue>('flex')
const queueOptions = computed(() => [
  { value: 'flex', label: uiText('rankFlex') },
  { value: 'solo', label: uiText('rankSolo') }
])
const selectQueue = (value: string | number) => {
  if (value === 'flex' || value === 'solo') queue.value = value
}
const stats = computed(() => summarizeOpponentRanks(props.games, queue.value))
const scaleMax = computed(() => {
  const max = Math.max(1, ...stats.value.rows.map((row) => row.appearances))
  const step = 10 ** Math.floor(Math.log10(max))
  return Math.ceil(max / step) * step
})
const selectedTier = ref<Tier | null>(null)
const toggleTier = (tier: Tier) => {
  selectedTier.value = selectedTier.value === tier ? null : tier
}
let initializedSelection = false
watch(
  stats,
  (value) => {
    if (!initializedSelection && value.rows.some((row) => row.appearances || row.games)) {
      selectedTier.value = value.rows.find((row) => row.appearances || row.games)!.tier
      initializedSelection = true
    } else if (
      selectedTier.value &&
      !value.rows.some((row) => row.tier === selectedTier.value && (row.appearances || row.games))
    ) {
      selectedTier.value = null
    }
  },
  { immediate: true }
)
const selected = computed(
  () => stats.value.rows.find((row) => row.tier === selectedTier.value) ?? null
)
const percent = (value: number | null) => formatMetric(value, 'pct')
const intervalText = (row: Row) =>
  row.interval ? `${percent(row.interval.low)}–${percent(row.interval.high)}` : '—'
const rowLabel = (row: Row) =>
  uiText('rankRowDescription', {
    tier: localizedRankTier(row.tier),
    appearances: row.appearances,
    games: row.games,
    wins: row.wins,
    rate: percent(row.winRate),
    interval: intervalText(row)
  })
</script>
<style scoped>
.rank-summary {
  --rank-bar: color-mix(in srgb, var(--la-color-link) 70%, var(--la-color-text-primary));
  min-width: 0;
  container-type: inline-size;
  color: var(--la-color-text-primary);
  font-size: 14px;
  line-height: 1.5;
}
.rank-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 20px;
  margin-bottom: 24px;
}
p {
  margin: 0;
}
.rank-heading p {
  color: var(--ma-muted);
  font-size: 12px;
  margin-top: 4px;
}
.rank-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 245px;
  gap: 28px;
}
.rank-comparison {
  min-width: 0;
}
.rank-table-wrap {
  overflow-x: auto;
}
table {
  /* The pinned header moves (useStickyTableHeader); cells own their borders. */
  border-collapse: separate;
  border-spacing: 0;
  width: 100%;
  min-width: 590px;
  table-layout: fixed;
  font-variant-numeric: tabular-nums;
}
.identity-col {
  width: 120px;
}
.sample-col {
  width: 92px;
}
th,
td {
  text-align: left;
  padding: 8px 12px;
  border-bottom: 1px solid var(--ma-grid);
  vertical-align: middle;
  font-weight: 400;
}
/* Pinned below the sticky tabs until the table ends, above the frozen tier cells. */
thead th {
  position: relative;
  z-index: 2;
  transform: translateY(var(--ma-table-header-offset, 0px));
  /* The header carries axes: 72 (design-spec §3.4). */
  box-sizing: border-box;
  height: 72px;
  padding-top: 0;
  padding-bottom: 13px;
  border-bottom: 1px solid var(--ma-grid-strong);
  background: var(--la-color-bg-primary);
}
thead th:first-child {
  position: sticky;
  left: 0;
  z-index: 3;
  background: var(--la-color-bg-primary);
}
.rank-axis {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 400;
  margin-top: 8px;
}
.distribution-axis {
  padding-right: 46px;
}
.rate-axis {
  padding-right: 66px;
}
tbody tr {
  cursor: pointer;
}
tbody tr:hover {
  background: var(--ma-hover);
}
/* The frozen tier cell keeps its opaque fill and takes the hover layer on top. */
tbody tr:hover th {
  background-image: linear-gradient(var(--ma-hover), var(--ma-hover));
}
tbody tr.selected,
tbody tr.selected th {
  background: var(--ma-selected);
}
tbody th {
  padding: 0;
  position: sticky;
  left: 0;
  z-index: 1;
  background: var(--la-color-bg-primary);
}
/* Rows 48 with the divider (design-spec §3.4). */
tbody td {
  box-sizing: border-box;
  height: 48px;
  padding-block: 0;
}
.rank-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  /* Row 48 with its 1px divider (design-spec §3.4): the 36 badge plus 5px above and below. */
  min-height: 47px;
  padding: 5px 12px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font: inherit;
}
/* Rank badges by place (design-spec §3.4): table row start 36 at every width. */
.rank-identity img {
  width: var(--ma-rank-badge-row);
  height: var(--ma-rank-badge-row);
  object-fit: contain;
  flex: none;
}
.rank-distribution {
  display: flex;
  align-items: center;
  gap: 8px;
}
.rank-track {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 8px;
  border-radius: 2px;
  background: var(--ma-grid);
}
.rank-track i {
  display: block;
  height: 8px;
  border-radius: 2px;
  background: var(--rank-bar);
}
.rank-distribution b {
  width: 38px;
  text-align: right;
}
.rank-rate {
  display: flex;
  align-items: center;
  gap: 10px;
}
.rank-rate :deep(.win-rate-interval),
.rank-rate :deep(.no-rate) {
  flex: 1;
  min-width: 0;
}
.rank-rate :deep(.no-rate) {
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
.rank-rate b {
  width: 56px;
  text-align: right;
  flex: none;
  font-weight: 600;
}
.rank-sample {
  text-align: right;
}
.rank-aside {
  border-left: 1px solid var(--ma-grid-strong);
  padding-left: 24px;
}
dl {
  margin: 0;
}
dl > div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin: 8px 0;
  font-size: 14px;
}
dt {
  color: var(--ma-muted);
}
dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}
.rank-selection-heading {
  display: flex;
  align-items: center;
  gap: 12px;
}
.rank-selection-heading img {
  width: var(--ma-rank-badge-detail);
  height: var(--ma-rank-badge-detail);
  object-fit: contain;
}
.rank-selected-rate {
  font-size: 14px;
  font-weight: 600;
  margin: 14px 0 4px;
}
.rank-selected-rate small {
  font-size: 14px;
  font-weight: 400;
  color: var(--ma-muted);
  margin-left: 6px;
}
.rank-identity:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -2px;
}
.rank-table-wrap:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@container (max-width: 900px) {
  .rank-columns {
    grid-template-columns: 1fr;
    row-gap: 24px;
  }
  .rank-aside {
    border-left: 0;
    border-top: 1px solid var(--ma-grid-strong);
    /* Title 16 below the divider (design-spec §5 详情区). */
    padding: 16px 0 0;
  }
}
</style>
