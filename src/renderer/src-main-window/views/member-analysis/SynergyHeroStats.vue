<template>
  <section
    class="synergy-heroes"
    :aria-label="
      uiText(scope === 'role-pair' ? 'combinationRoleHeroHeading' : 'synergyHeroHeading')
    "
  >
    <header class="hero-heading">
      <h3>
        {{ uiText(scope === 'role-pair' ? 'combinationRoleHeroHeading' : 'synergyHeroHeading') }}
      </h3>
    </header>
    <div class="hero-member-grid">
      <section v-for="(member, index) in stats.members" :key="member.player" class="hero-member">
        <header class="hero-heading">
          <h4>{{ member.player }}</h4>
        </header>
        <div
          class="hero-table-wrap"
          tabindex="0"
          role="region"
          :aria-label="uiText('synergyHeroMemberTable', { player: short(member.player) })"
        >
          <table class="hero-table" data-pinned-header>
            <thead>
              <tr>
                <th scope="col">{{ uiText('synergyHeroChampion') }}</th>
                <th scope="col">{{ uiText('synergyHeroUsage') }}</th>
                <th scope="col">{{ uiText('synergyHeroRecord') }}</th>
                <th scope="col">{{ uiText('synergyHeroWinRate') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in member.rows.slice((pages[index] - 1) * 5, pages[index] * 5)"
                :key="row.champion ?? 'unknown'"
              >
                <th scope="row">
                  <span class="hero-identity"
                    ><ChampionIcon
                      v-if="row.champion"
                      :champion-id="hero(row.champion)?.id ?? -1"
                    /><span v-else class="hero-missing" aria-hidden="true">—</span
                    ><span
                      ><b>{{ heroName(row.champion) }}</b
                      ><small class="hero-role-counts">
                        <span
                          v-for="entry in row.roles"
                          :key="entry.role ?? 'unknown'"
                          class="hero-role-count"
                        >
                          <PositionIcon
                            v-if="isCanonicalRole(entry.role)"
                            class="hero-role-icon"
                            :position="entry.role"
                            aria-hidden="true"
                          />
                          <span
                            >{{ roleLabel(entry.role) }}
                            {{ uiText('synergyGames', { count: entry.games }) }}</span
                          >
                        </span>
                      </small></span
                    ></span
                  >
                </th>
                <td>
                  {{ uiText('synergyGames', { count: row.games })
                  }}<small>{{ pct(row.share) }}</small>
                </td>
                <td>
                  {{ uiText('synergyRecord', { wins: row.wins, losses: row.games - row.wins }) }}
                </td>
                <td>
                  <span :class="rateClass(row.winRate)">{{ pct(row.winRate) }}</span
                  ><small>{{ interval(row) }}</small>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <NPagination
          v-if="member.rows.length > 5"
          v-model:page="pages[index]"
          :page-size="5"
          :item-count="member.rows.length"
          :aria-label="uiText('synergyHeroPages', { player: short(member.player) })"
        />
      </section>
    </div>
    <section class="hero-combinations">
      <header class="hero-heading">
        <h4>{{ uiText('synergyHeroPairs', { count: stats.pairs.length }) }}</h4>
        <p>{{ short(stats.members[0].player) }} × {{ short(stats.members[1].player) }}</p>
      </header>
      <div
        class="hero-table-wrap"
        tabindex="0"
        role="region"
        :aria-label="uiText('synergyHeroPairTable')"
      >
        <table class="hero-table hero-pair-table" data-pinned-header>
          <thead>
            <tr>
              <th scope="col">{{ short(stats.members[0].player) }}</th>
              <th scope="col">{{ short(stats.members[1].player) }}</th>
              <th scope="col">{{ uiText('synergyHeroUsage') }}</th>
              <th scope="col">{{ uiText('synergyHeroRecord') }}</th>
              <th scope="col">{{ uiText('synergyHeroWinRate') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in stats.pairs.slice((pages[2] - 1) * 5, pages[2] * 5)" :key="row.key">
              <th
                v-for="(champion, index) in [row.championA, row.championB]"
                :key="index"
                scope="row"
              >
                <span class="hero-identity"
                  ><ChampionIcon v-if="champion" :champion-id="hero(champion)?.id ?? -1" /><span
                    v-else
                    class="hero-missing"
                    aria-hidden="true"
                    >—</span
                  ><span
                    ><b>{{ heroName(champion) }}</b
                    ><small class="hero-role-counts">
                      <span
                        v-for="entry in pairRoles(row.rolePairs, index)"
                        :key="entry.role ?? 'unknown'"
                        class="hero-role-count"
                      >
                        <PositionIcon
                          v-if="isCanonicalRole(entry.role)"
                          class="hero-role-icon"
                          :position="entry.role"
                          aria-hidden="true"
                        />
                        <span
                          >{{ roleLabel(entry.role) }}
                          {{ uiText('synergyGames', { count: entry.games }) }}</span
                        >
                      </span>
                    </small></span
                  ></span
                >
              </th>
              <td>
                {{ uiText('synergyGames', { count: row.games })
                }}<small>{{ pct(row.share) }}</small>
              </td>
              <td>
                {{ uiText('synergyRecord', { wins: row.wins, losses: row.games - row.wins }) }}
              </td>
              <td>
                <span :class="rateClass(row.winRate)">{{ pct(row.winRate) }}</span
                ><small>{{ interval(row) }}</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <NPagination
        v-if="stats.pairs.length > 5"
        v-model:page="pages[2]"
        :page-size="5"
        :item-count="stats.pairs.length"
        :aria-label="uiText('synergyHeroPairPages')"
      />
    </section>
  </section>
</template>
<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { NPagination } from 'naive-ui'
import { computed, ref, watch } from 'vue'
import { formatMetric } from './metric-defs'
import type { SharedHeroStats, SharedHeroRow, SharedHeroPairRow } from './synergy-analysis'
import { modernChampionEntries } from './modern-champion-resources'
import { uiText } from './ui-text'
import { winRateClass } from './visualization'
const props = defineProps<{
  stats: SharedHeroStats
  minimum: number
  scope?: 'shared' | 'role-pair'
}>()
const pages = ref([1, 1, 1]),
  lcs = useLeagueClientStore()
const short = (s: string) => s.split('#')[0]
const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const modernChampions = computed(() =>
  modernChampionEntries(lcs.gameData.champions).map(([, champion]) => champion)
)
const hero = (value: string) => {
  const key = normalize(value)
  return modernChampions.value.find((c) => normalize(c.alias) === key || normalize(c.name) === key)
}
const heroName = (value: string | null) =>
  value ? (hero(value)?.name ?? value) : uiText('synergyHeroUnavailable')
const pct = (value: number) => formatMetric(value, 'pct')
// 分路组合 colours win rates by the neutral band; 同队偏差 is never coloured (design-spec §3.2).
const rateClass = (value: number) => (props.scope === 'role-pair' ? winRateClass(value) : '')
const interval = (row: SharedHeroRow | SharedHeroPairRow) =>
  row.interval ? `${pct(row.interval.low)}–${pct(row.interval.high)}` : '—'
const roleKeys = {
  TOP: 'synergyRoleTop',
  JUNGLE: 'synergyRoleJungle',
  MIDDLE: 'synergyRoleMiddle',
  BOTTOM: 'synergyRoleBottom',
  UTILITY: 'synergyRoleUtility'
} as const
const roleLabel = (role: string | null) =>
  uiText(isCanonicalRole(role) ? roleKeys[role] : 'synergyUnknownRole')
const isCanonicalRole = (role: unknown): role is keyof typeof roleKeys =>
  typeof role === 'string' && Object.hasOwn(roleKeys, role)
const pairRoles = (roles: SharedHeroPairRow['rolePairs'], index: number) => {
  const counts = new Map<string | null, number>()
  for (const r of roles) {
    const key = index === 0 ? r.roleA : r.roleB
    counts.set(key, (counts.get(key) ?? 0) + r.games)
  }
  return [...counts].map(([role, games]) => ({ role, games }))
}
watch(
  () => props.stats,
  (stats) => {
    const sizes = [...stats.members.map((m) => m.rows.length), stats.pairs.length]
    pages.value = pages.value.map((page, i) => Math.min(page, Math.max(1, Math.ceil(sizes[i] / 5))))
  }
)
</script>
<style scoped>
.synergy-heroes {
  min-width: 0;
  border-top: 1px solid var(--ma-grid-strong);
  padding-top: 12px;
}
.hero-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-bottom: 12px;
}
.hero-heading h3,
.hero-heading h4 {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  margin: 0;
}
.hero-heading p {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  font-size: 12px;
  color: var(--ma-muted);
  line-height: 1.6;
  margin: 0;
}
/* The tables take their content width (champion, usage, record, rate: about 640; the pair table
   about 860) and leave the rest empty on their right; the two member tables sit 48 apart
   (design-spec §5 数据表). */
.synergy-heroes {
  --hero-table-width: 640px;
  --hero-pair-table-width: 860px;
}
.hero-member-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, var(--hero-table-width)));
  justify-content: start;
  gap: 24px var(--ma-table-pair-gap);
}
.hero-table-wrap {
  min-width: 0;
  max-width: 100%;
  /* Reserve one five-row page even on short/last pages (header 40 + 5 × 48 + a scrollbar);
     keep the footer outside scrolling. */
  height: 292px;
  overflow: auto;
  scrollbar-gutter: stable;
}
.hero-table-wrap:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.hero-table {
  /* The pinned header moves (useStickyTableHeader); cells must own their borders. */
  border-collapse: separate;
  border-spacing: 0;
  width: 100%;
  min-width: 470px;
  max-width: var(--hero-table-width);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.hero-table th,
.hero-table td {
  text-align: right;
  padding: 8px 12px;
  border-bottom: 1px solid var(--ma-grid);
  vertical-align: middle;
}
/* Pinned under the page tabs, or at the top of a box that scrolls the table, until it ends
   (the owning view's useStickyTableHeader). */
.hero-table thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background: var(--la-color-bg-primary);
  border-bottom: 1px solid var(--ma-grid-strong);
}
.hero-table th:first-child,
.hero-table tbody th {
  text-align: left;
}
/* Header 40, rows 48 (design-spec §3.4). */
.hero-table thead th {
  box-sizing: border-box;
  height: 40px;
  padding-block: 0;
}
.hero-table tbody > tr > * {
  box-sizing: border-box;
  height: 48px;
  padding-block: 0;
}
.hero-table tbody th {
  font-weight: 400;
}
.hero-table small {
  display: block;
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
  line-height: 1.5;
  margin-top: 2px;
}
.hero-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 140px;
}
.hero-identity b {
  overflow-wrap: anywhere;
}
.hero-table .hero-role-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
}
.hero-role-count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.hero-role-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--ma-lane-icon-size);
  height: var(--ma-lane-icon-size);
  flex: none;
  font-size: var(--ma-lane-icon-size);
  line-height: 1;
}
.hero-role-icon :deep(svg) {
  display: block;
}
.hero-identity :deep(.champion-icon-container),
.hero-missing {
  width: var(--ma-champion-size-row);
  height: var(--ma-champion-size-row);
  flex: none;
}
.hero-missing {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ma-grid);
  color: var(--ma-muted);
}
.hero-combinations {
  margin-top: 20px;
}
.hero-pair-table {
  min-width: 680px;
  max-width: var(--hero-pair-table-width);
}
.hero-pair-table thead th:nth-child(2) {
  text-align: left;
}
.synergy-heroes :deep(.n-pagination) {
  margin-top: 12px;
}
@media (max-width: 1200px) {
  .hero-member-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 20px;
  }
}
</style>
