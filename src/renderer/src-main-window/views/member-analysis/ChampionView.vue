<template>
  <div ref="root" class="ma-panel ma-page-wide champion-view">
    <MemberAnalysisEmpty
      v-if="!champions.length"
      :text="uiText('championEmptyTitle')"
      :action="uiText('resetFilterConditions')"
      @action="store.resetFilters()"
    />
    <template v-else>
      <div
        ref="matrixRegion"
        class="pool-matrix-region"
        tabindex="0"
        role="region"
        :aria-label="uiText('poolMatrix')"
      >
        <table class="pool-matrix" data-pinned-header>
          <colgroup>
            <col class="member-column" />
            <col v-for="role in championPoolRoles" :key="role" />
          </colgroup>
          <thead ref="matrixHeader">
            <tr>
              <th scope="col" class="member-heading">{{ uiText('poolMember') }}</th>
              <th
                v-for="role in championPoolRoles"
                :key="role"
                scope="col"
                :aria-sort="sort?.role === role ? sort.direction : 'none'"
              >
                <button
                  type="button"
                  class="pool-sort-trigger"
                  :data-sort-role="role"
                  :disabled="excludedRole(role)"
                  :aria-label="sortLabel(role)"
                  @click="cycleSort(role)"
                >
                  <span class="pool-role-label"
                    ><PositionIcon class="pool-role-icon" :position="role" aria-hidden="true" />
                    <span>{{ analysisRoleName(role) }}</span></span
                  ><small v-if="sort?.role === role" aria-hidden="true"
                    >{{ uiText(sort.metric === 'games' ? 'poolSortGames' : 'poolSortHeroes') }}
                    {{ sort.direction === 'descending' ? '↓' : '↑' }}</small
                  ><span v-else aria-hidden="true" class="pool-sort-mark">↕</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="member in sortedMembers" :key="member.player">
              <th scope="row" class="member-heading">
                <ul class="pool-member-accounts" role="list">
                  <li
                    v-for="account in accountsForMember(member.player)"
                    :key="account.riotId"
                    class="pool-member-identity"
                  >
                    <MemberProfileAvatar :icon-id="account.iconId" />
                    <!-- Tables show no #tag (design-spec §5); the full Riot ID is the title. -->
                    <span class="pool-member-label" :title="account.riotId">
                      <strong>{{ short(account.riotId) }}</strong>
                    </span>
                  </li>
                </ul>
              </th>
              <td
                v-for="role in championPoolRoles"
                :key="role"
                :class="{
                  'pool-active': !!activePool && activePool.key === member.pools[role]?.key,
                  'pool-unplayed': !member.pools[role]
                }"
              >
                <template v-if="member.pools[role]">
                  <div class="pool-cell-heading">
                    <span>{{ uiText('poolUsed', { count: member.pools[role]!.heroCount }) }}</span>
                    <span class="pool-cell-games">{{
                      uiText('poolGames', { count: member.pools[role]!.games })
                    }}</span>
                    <button
                      type="button"
                      class="pool-more"
                      :aria-label="
                        uiText('poolOpen', {
                          member: short(member.player),
                          role: analysisRoleName(role)
                        })
                      "
                      aria-haspopup="dialog"
                      :aria-expanded="activePool?.key === member.pools[role]!.key"
                      @click="openPool(member.pools[role]!, null, $event)"
                    >
                      ···
                    </button>
                  </div>
                  <div class="pool-heroes">
                    <ChampionPoolPortrait
                      v-for="row in member.pools[role]!.rows.slice(0, 3)"
                      :key="row.champion"
                      :row="row"
                      :name="championName(row.champion)"
                      :champion-id="championId(row.champion)"
                      @open="(event) => openPool(member.pools[role]!, row.champion, event)"
                    />
                  </div>
                </template>
                <span v-else class="pool-cell-empty">{{ uiText('poolEmptyRole') }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <NPopover
        :show="!!renderedPool"
        ref="poolPopover"
        trigger="manual"
        placement="bottom-start"
        :flip="false"
        :animated="false"
        :x="popoverPosition.x"
        :y="popoverPosition.y"
        :show-arrow="false"
        display-directive="if"
        :style="{
          ...popoverTheme,
          width: popoverWidth + 'px',
          maxWidth: popoverWidth + 'px',
          boxSizing: 'border-box',
          padding: '12px',
          margin: '0',
          pointerEvents: activePool ? undefined : 'none',
          maxHeight: popoverMaxHeight + 'px',
          '--pool-panel-max-height': popoverPanelMaxHeight + 'px',
          backgroundColor: 'var(--la-color-bg-primary)',
          backgroundImage: 'linear-gradient(var(--n-color), var(--n-color))',
          boxShadow: '0 0 0 1px var(--la-color-popover-border), var(--n-box-shadow)'
        }"
        @clickoutside="onPoolClickOutside"
      >
        <ChampionPoolPopover
          ref="poolPanel"
          v-if="renderedPool"
          :key="renderedPool.key"
          :pool="renderedPool"
          :inert="!activePool || undefined"
          :aria-hidden="!activePool || undefined"
          :role-label="analysisRoleName(renderedPool.role)"
          :champion-id="championId"
          :champion-name="championName"
          :initial-champion="initialChampion"
          @close="closePool()"
        />
      </NPopover>
    </template>
  </div>
</template>
<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  ref,
  shallowRef,
  toRaw,
  watch
} from 'vue'
import {
  useEventListener,
  useMediaQuery,
  useMutationObserver,
  useResizeObserver
} from '@vueuse/core'
import { NPopover } from 'naive-ui'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import {
  buildChampionPools,
  championPoolRoles,
  isIdentifiedChampion,
  sortChampionPools,
  type ChampionPool,
  type ChampionPoolRole
} from './champion-pools'
import ChampionPoolPortrait from './ChampionPoolPortrait.vue'
import ChampionPoolPopover from './ChampionPoolPopover.vue'
import MemberProfileAvatar from './MemberProfileAvatar.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { modernChampionEntries } from './modern-champion-resources'
import { uiText } from './ui-text'
import { analysisRoleName } from './role-metric-copy'
import { resolveChampionPoolPosition } from './champion-pool-position'
import { createChampionPoolMotion } from './champion-pool-motion'
import { resolveChampionPoolAlternates } from './champion-pool-accounts'
import { useStickyTableHeader } from './useStickyTableHeader'
const store = useMemberAnalysisStore()
const { champions } = useMemberAnalysisData()
const league = useLeagueClientStore()
const extra = useExtraAssetsStore()
const resources = useAkariResourceProvider()
const root = ref<HTMLElement | null>(null)
const matrixHeader = ref<HTMLElement | null>(null)
const matrixRegion = ref<HTMLElement | null>(null)
const pageScroller = computed(() => root.value?.closest('.member-analysis-scroll'))
const pageNavigation = () =>
  pageScroller.value?.querySelector(':scope > .member-analysis-navigation')
// The matrix scrolls sideways in its own box; its header follows the page below the sticky tabs.
useStickyTableHeader(root)

const members = computed(() => buildChampionPools(champions.value, store.settings?.members ?? []))
const alternateAccounts = computed(() =>
  resolveChampionPoolAlternates(toRaw(store.overview), store.settings?.members ?? [])
)
const accountsForMember = (player: string) => [
  { riotId: player, iconId: store.memberProfileIcons[player] ?? null },
  ...(alternateAccounts.value.get(player) ?? [])
]
const sort = computed(() => store.championViewState.sort)
const sortedMembers = computed(() => sortChampionPools(members.value, sort.value))
const sortOptions = [
  { metric: 'games', direction: 'descending', label: 'poolSortGamesDesc' },
  { metric: 'games', direction: 'ascending', label: 'poolSortGamesAsc' },
  { metric: 'heroes', direction: 'descending', label: 'poolSortHeroesDesc' },
  { metric: 'heroes', direction: 'ascending', label: 'poolSortHeroesAsc' }
] as const
const excludedRole = (role: ChampionPoolRole) =>
  store.filters.matchRole !== 'all' && store.filters.matchRole !== role
function sortLabel(role: ChampionPoolRole) {
  const label = uiText('poolSort', { role: analysisRoleName(role) })
  const selected = sort.value?.role === role ? sort.value : null
  const option = sortOptions.find(
    (option) => option.metric === selected?.metric && option.direction === selected?.direction
  )
  return option ? label + ' · ' + uiText(option.label) : label
}
async function cycleSort(role: ChampionPoolRole) {
  if (excludedRole(role)) return
  await closePool(false)
  const current = sort.value?.role === role ? sort.value : null
  const index = sortOptions.findIndex(
    (option) => option.metric === current?.metric && option.direction === current?.direction
  )
  const next = sortOptions[index + 1]
  store.championViewState.sort = next
    ? { role, metric: next.metric, direction: next.direction }
    : null
}
watch(
  () => store.filters.matchRole,
  () => {
    if (sort.value && excludedRole(sort.value.role)) store.championViewState.sort = null
  }
)
const poolKey = ref<string | null>(null)
const initialChampion = ref<string | null>(null)
const activePool = computed(() =>
  members.value
    .flatMap((member) => Object.values(member.pools))
    .find((pool) => pool.key === poolKey.value)
)
const renderedPool = shallowRef<ChampionPool | null>(null)
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const poolMotion = createChampionPoolMotion(() => reducedMotion.value)
let interactionSequence = 0
watch(reducedMotion, () => poolMotion.finish())
watch(activePool, (pool) => {
  if (pool) renderedPool.value = pool
})
const popoverWidth = ref(560)
const popoverMaxHeight = ref(544)
const popoverPanelMaxHeight = ref(520)
const poolPanel = ref<InstanceType<typeof ChampionPoolPopover> | null>(null)
const poolPopover = ref<InstanceType<typeof NPopover> | null>(null)
const popoverTheme = ref<Record<string, string>>({})
const popoverPosition = ref({ x: 0, y: 0 })
let poolTrigger: HTMLElement | null = null
function positionPool() {
  if (!root.value || !activePool.value) return
  const theme = getComputedStyle(root.value)
  popoverTheme.value = Object.fromEntries(
    [
      '--ma-blue',
      '--ma-red',
      '--ma-positive',
      '--ma-negative',
      '--ma-grid',
      '--ma-grid-strong',
      '--ma-muted',
      '--ma-series-1'
    ].map((name) => [name, theme.getPropertyValue(name)])
  )
  if (!poolTrigger?.isConnected) {
    void closePool(false)
    return
  }
  const page =
    root.value.closest('.member-analysis-page')?.getBoundingClientRect() ??
    root.value.getBoundingClientRect()
  const trigger = poolTrigger.getBoundingClientRect()
  const scroller = pageScroller.value?.getBoundingClientRect()
  const nav = pageNavigation()
  const bounds = {
    left: Math.max(0, page.left) + 8,
    right: Math.min(window.innerWidth, page.right) - 8,
    top:
      Math.max(
        scroller?.top ?? 0,
        nav?.getBoundingClientRect().bottom ?? 0,
        // The header cells carry the page-scroll offset; the row element does not.
        matrixHeader.value?.querySelector('th')?.getBoundingClientRect().bottom ?? 0
      ) + 8,
    bottom: Math.min(window.innerHeight, scroller?.bottom ?? window.innerHeight) - 8
  }
  const body = (poolPanel.value?.$el as HTMLElement | undefined)?.closest<HTMLElement>('.n-popover')
  const position = resolveChampionPoolPosition(bounds, trigger, body?.offsetHeight || undefined)
  if (!position) {
    void closePool(false)
    return
  }
  popoverWidth.value = position.width
  popoverMaxHeight.value = position.maxHeight
  popoverPanelMaxHeight.value = position.panelMaxHeight
  // Akari offsets vueuc's measured viewport below the native titlebar. Manual
  // point coordinates are relative to that viewport, unlike client rects.
  const measuredView = document.getElementById('v-binder-view-measurer')?.getBoundingClientRect()
  const titlebarHeight =
    Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--la-titlebar-height')
    ) || 0
  popoverPosition.value = {
    x: position.x - (measuredView?.left ?? 0),
    y: position.y - (measuredView?.top ?? titlebarHeight)
  }
  void nextTick(() => poolPopover.value?.syncPosition())
}
async function openPool(pool: ChampionPool, champion: string | null, event: MouseEvent) {
  const sequence = ++interactionSequence
  poolMotion.cancel()
  poolTrigger = event.currentTarget as HTMLElement
  initialChampion.value = champion
  poolKey.value = pool.key
  renderedPool.value = pool
  positionPool()
  await nextTick()
  if (sequence !== interactionSequence || !activePool.value) return
  positionPool()
  poolMotion.enter(
    (poolPanel.value?.$el as HTMLElement | undefined)?.closest<HTMLElement>('.n-popover')
  )
}
async function closePool(restoreFocus = true) {
  const sequence = ++interactionSequence
  const wasOpen = !!poolKey.value
  poolKey.value = null
  const clear = () => {
    renderedPool.value = null
    initialChampion.value = null
  }
  if (!restoreFocus || !wasOpen) {
    poolMotion.cancel()
    clear()
  }
  await nextTick()
  if (sequence !== interactionSequence) return
  if (wasOpen && restoreFocus && poolTrigger?.isConnected)
    poolTrigger.focus({ preventScroll: true })
  if (wasOpen && restoreFocus)
    poolMotion.leave(
      (poolPanel.value?.$el as HTMLElement | undefined)?.closest<HTMLElement>('.n-popover'),
      clear
    )
}
function onPoolClickOutside(event: MouseEvent) {
  // The manual popover remains mounted during exit. A new pool entrance is
  // outside that surface but must win over its document click-outside handler.
  if (
    event.target instanceof Element &&
    root.value?.contains(event.target) &&
    event.target.closest('.pool-hero, .pool-more')
  )
    return
  void closePool(false)
}
watch(champions, () => {
  if (renderedPool.value && !activePool.value) void closePool(false)
  else if (activePool.value) {
    if (!activePool.value.rows.some((row) => row.champion === initialChampion.value))
      initialChampion.value = null
    void nextTick(positionPool)
  }
})
useEventListener(typeof window === 'undefined' ? undefined : window, 'resize', positionPool)
useResizeObserver(
  computed(() => poolPanel.value?.$el as HTMLElement | undefined),
  positionPool
)
useEventListener(
  computed(() => (activePool.value ? matrixRegion.value : undefined)),
  'scroll',
  positionPool,
  { passive: true }
)
useResizeObserver(root, () => {
  if (!activePool.value) return
  if (!root.value?.getClientRects().length) void closePool(false)
  else positionPool()
})
useEventListener(
  computed(() => (activePool.value ? pageScroller.value : undefined)),
  'scroll',
  positionPool,
  { passive: true }
)
useMutationObserver(
  typeof document === 'undefined' ? undefined : document.documentElement,
  positionPool,
  { attributes: true, attributeFilter: ['data-theme', 'data-theme-id'] }
)
function disposePool() {
  interactionSequence++
  poolMotion.cancel()
  poolKey.value = null
  renderedPool.value = null
  initialChampion.value = null
  poolTrigger = null
}
onDeactivated(disposePool)
onBeforeUnmount(disposePool)
const short = (value: string) => value.split('#')[0]
const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9\p{L}]/gu, '')
const championInfos = computed(() => {
  const index = new Map<string, { id: number; name: string }>()
  for (const [, hero] of modernChampionEntries(extra.heroListMap)) {
    const info = { id: Number(hero.heroId), name: hero.name }
    index.set(normalize(hero.alias), info)
    index.set(normalize(hero.name), info)
    if (hero.title) index.set(normalize(hero.title), info)
  }
  for (const [, hero] of modernChampionEntries(league.gameData.champions)) {
    const info = { id: hero.id, name: hero.name }
    index.set(normalize(hero.alias), info)
    index.set(normalize(hero.name), info)
  }
  return index
})
const championId = (name: string) => championInfos.value.get(normalize(name))?.id ?? -1
const championName = (name: string) => {
  if (!isIdentifiedChampion(name)) return uiText('poolUnknown')
  const info = championInfos.value.get(normalize(name))
  return info ? resources.champions.name(info.id) : name
}
</script>
<style scoped>
.champion-view {
  min-width: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
/* Only the lane columns scroll sideways, inside this box; the page itself never does
   (design-spec §7). Frozen member cells and the header stay inside this layer. */
.pool-matrix-region {
  position: relative;
  isolation: isolate;
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  scroll-padding-left: 168px;
}
.pool-matrix-region:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.pool-matrix {
  width: 100%;
  min-width: 1120px;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  text-align: left;
}
/* Member column 168 (design-spec §3.4); the large 34 avatar stays beside the hero rings. */
.pool-matrix .member-column {
  width: 168px;
}
.pool-matrix th,
.pool-matrix td {
  border-bottom: 1px solid var(--ma-grid);
  padding: 10px 8px;
}
.pool-matrix tr > :nth-child(n + 3) {
  box-shadow: inset 1px 0 0 var(--ma-grid);
}
.pool-matrix tbody th {
  font-weight: 600;
}
.pool-matrix td {
  padding: 12px;
  vertical-align: top;
}
.pool-matrix td.pool-unplayed {
  vertical-align: middle;
}
/* Header 40 (design-spec §3.4); the rows keep the height the hero rings need. */
.pool-matrix thead th {
  box-sizing: border-box;
  height: 40px;
  padding-block: 0;
  background: var(--la-color-bg-primary);
}
.pool-matrix thead th:not(.member-heading) {
  padding-inline: 12px;
}
/* The horizontal scroll box cannot also pin the header to the page, so the header cells
   follow the page scroll by an offset kept within the table (useStickyTableHeader). The
   opaque second shadow keeps scrolled glyphs out of the translucent divider. */
.pool-matrix thead th {
  position: relative;
  z-index: 3;
  transform: translateY(var(--ma-table-header-offset, 0px));
  box-shadow:
    0 1px 0 var(--ma-grid-strong),
    0 2px 0 var(--la-color-bg-primary);
}
.pool-matrix thead tr > :nth-child(n + 3) {
  box-shadow:
    inset 1px 0 0 var(--ma-grid),
    0 1px 0 var(--ma-grid-strong),
    0 2px 0 var(--la-color-bg-primary);
}
.pool-matrix .member-heading {
  position: sticky;
  left: 0;
  z-index: 1;
  background: var(--la-color-bg-primary);
  overflow-wrap: anywhere;
  font-size: 14px;
}
.pool-matrix thead .member-heading {
  z-index: 4;
}
.pool-member-accounts {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.pool-member-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pool-member-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  overflow-wrap: anywhere;
  line-height: 1.5;
}
.pool-member-label strong {
  font-size: 14px;
  font-weight: 600;
}
.pool-member-label small {
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
}
.pool-sort-trigger {
  display: flex;
  align-items: baseline;
  align-content: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-height: 32px;
  color: inherit;
  font: inherit;
  line-height: 1.5;
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.pool-role-label {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}
.pool-role-icon {
  align-self: center;
  flex: none;
  width: 16px;
  height: 16px;
  font-size: 16px;
  line-height: 1;
}
.pool-sort-trigger small,
.pool-sort-mark {
  font-size: 12px;
  font-weight: 400;
  color: var(--ma-muted);
}
.pool-sort-trigger:disabled {
  cursor: default;
}
.pool-sort-trigger:focus-visible,
.pool-more:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.pool-cell-heading {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 4px;
  align-items: center;
  font-size: 12px;
  line-height: 1.5;
}
.pool-cell-games {
  margin-left: auto;
  color: var(--ma-muted);
}
.pool-more {
  font: inherit;
  color: var(--ma-muted);
  background: transparent;
  border: 0;
  border-radius: var(--ma-radius-control);
  min-width: 24px;
  min-height: 24px;
  padding: 0 2px;
  cursor: pointer;
}
.pool-more:hover {
  background: var(--ma-hover);
}
.pool-heroes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  align-items: stretch;
  margin-top: 4px;
}
.pool-cell-empty {
  display: block;
  text-align: center;
  color: var(--ma-muted);
  font-size: 12px;
  line-height: 1.5;
}
.pool-active {
  background: var(--ma-selected);
}
/* A hero tile inside the open pool keeps the selected background under the pointer. */
.pool-active :deep(.pool-hero:hover) {
  background: transparent;
}
</style>
