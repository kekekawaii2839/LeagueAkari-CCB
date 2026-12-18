<template>
  <section
    ref="panel"
    class="pool-popover"
    role="dialog"
    :aria-label="uiText('poolPopover', { member: short(pool.player), role: roleLabel })"
    @keydown.esc="onEscape"
    @keydown.tab="trapTab"
  >
    <header class="popover-header">
      <div>
        <strong class="popover-member-role ma-group-title">
          <span>{{ short(pool.player) }} ·</span>
          <span class="popover-role-label">
            <PositionIcon
              v-if="championPoolRoles.includes(pool.role)"
              class="popover-role-icon"
              :position="pool.role"
              aria-hidden="true"
            />
            <span>{{ roleLabel }}</span>
          </span> </strong
        ><span>{{ uiText('poolGames', { count: pool.games }) }}</span>
      </div>
      <MemberAnalysisDetailClose
        ref="closeButton"
        :label="uiText('poolClose')"
        @click="$emit('close')"
      />
    </header>
    <NScrollbar
      ref="scrollbar"
      class="pool-scroll"
      trigger="none"
      :content-style="{ paddingRight: '20px' }"
    >
      <div class="popover-heroes">
        <button
          v-for="row in pool.rows"
          :key="row.champion"
          type="button"
          class="popover-hero"
          :class="{ selected: selected?.champion === row.champion }"
          :aria-pressed="selected?.champion === row.champion"
          :aria-expanded="selected?.champion === row.champion"
          :aria-controls="detailId"
          @click="select(row.champion)"
        >
          <ChampionIcon class="popover-portrait" :champion-id="championId(row.champion)" />
          <span class="popover-identity"
            ><strong>{{ championName(row.champion) }}</strong
            ><small>{{
              uiText('analysisDisplayWinsLosses', { wins: row.wins, losses: row.games - row.wins })
            }}</small></span
          >
          <span class="popover-rates"
            ><strong
              >{{ uiText('poolWinRate') }}
              <span :class="winRateClass(row.winRate)">{{
                formatMetric(row.winRate, 'pct')
              }}</span></strong
            ><small
              >{{ uiText('poolPickRate') }} {{ formatMetric(row.pickRate, 'pct') }}</small
            ></span
          >
        </button>
      </div>
      <section v-if="selected" :id="detailId" ref="detail" class="popover-detail">
        <div class="detail-heading">
          <h3>{{ championName(selected.champion) }} · {{ uiText('poolHeroDetails') }}</h3>
          <NButton
            class="detail-collapse"
            size="small"
            tertiary
            :theme-overrides="{ heightSmall: '32px', fontSizeSmall: '14px' }"
            :aria-expanded="true"
            :aria-controls="detailId"
            @click="collapseDetail"
          >
            <template #icon>
              <NIcon :size="16" :component="ChevronUp20Regular" aria-hidden="true" />
            </template>
            {{ uiText('poolCancelHero') }}
          </NButton>
        </div>
        <p>{{ uiText('poolInterval') }} {{ intervalText(selected.wins, selected.games) }}</p>
        <div class="detail-sides">
          <span class="ma-blue">{{
            uiText('poolBlue', {
              rate: sideRate(selected.blueWins, selected.blueGames),
              count: selected.blueGames
            })
          }}</span
          ><span class="ma-red">{{
            uiText('poolRed', {
              rate: sideRate(selected.redWins, selected.redGames),
              count: selected.redGames
            })
          }}</span>
        </div>
        <dl class="detail-metrics">
          <div v-for="metric in displayedMetrics" :key="metric.key">
            <dt>
              <MetricHelp
                v-if="metric.description"
                :label="metric.label"
                :definition="metric.description"
              />
              <span v-else>{{ metric.label }}</span>
            </dt>
            <dd :class="metric.signed ? toneClass(selected.performance[metric.key]) : ''">
              <span class="metric-value">{{ metric.value }}</span>
            </dd>
          </div>
        </dl>
      </section>
    </NScrollbar>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { NButton, NIcon, NScrollbar } from 'naive-ui'
import ChevronUp20Regular from '@vicons/fluent/es/ChevronUp20Regular'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { championPoolRoles, type ChampionPool } from './champion-pools'
import MemberAnalysisDetailClose from './components/MemberAnalysisDetailClose.vue'
import MetricHelp from './MetricHelp.vue'
import { formatMetric } from './metric-defs'
import { formatMetricValue, metricHelp, metricName, metricSigned } from './metrics'
import { finiteOrNull, wilsonInterval, winRateClass } from './visualization'
import { uiText } from './ui-text'
import { createChampionPoolMotion } from './champion-pool-motion'
const props = defineProps<{
  pool: ChampionPool
  roleLabel: string
  championId: (name: string) => number
  championName: (name: string) => string
  initialChampion: string | null
}>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
const detail = ref<HTMLElement | null>(null)
const scrollbar = ref<InstanceType<typeof NScrollbar> | null>(null)
const closeButton = ref<InstanceType<typeof MemberAnalysisDetailClose> | null>(null)
const detailId = useId()
const selectedChampion = ref(props.initialChampion)
const selected = computed(() =>
  props.pool.rows.find((row) => row.champion === selectedChampion.value)
)
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const detailMotion = createChampionPoolMotion(() => reducedMotion.value)
watch(reducedMotion, () => detailMotion.finish())
watch(selected, (row) => {
  detailMotion.cancel()
  if (!row) return
  void nextTick(() => {
    if (selected.value === row) detailMotion.enter(detail.value)
  })
})
onBeforeUnmount(() => detailMotion.cancel())
watch(
  () => [props.pool.key, props.initialChampion],
  async () => {
    selectedChampion.value = props.initialChampion
    await nextTick()
    if (selected.value && detail.value) {
      scrollToDetail()
    } else scrollbar.value?.scrollTo({ top: 0 })
  }
)
async function select(champion: string) {
  selectedChampion.value = selectedChampion.value === champion ? null : champion
  await nextTick()
  if (detail.value) {
    scrollToDetail()
  }
}
async function collapseDetail() {
  const trigger = panel.value?.querySelector<HTMLElement>('.popover-hero[aria-expanded="true"]')
  selectedChampion.value = null
  await nextTick()
  // Focus without scrolling the parent page (which could dismiss the anchored pool).
  trigger?.focus({ preventScroll: true })
  const scroller = scrollbar.value?.scrollbarInstRef?.containerRef
  if (trigger && scroller) {
    const viewport = scroller.getBoundingClientRect()
    const bounds = trigger.getBoundingClientRect()
    if (bounds.top < viewport.top) scroller.scrollTop += bounds.top - viewport.top
    else if (bounds.bottom > viewport.bottom) scroller.scrollTop += bounds.bottom - viewport.bottom
  }
}
function scrollToDetail() {
  const scroller = scrollbar.value?.scrollbarInstRef?.containerRef
  if (!detail.value || !scroller) return
  scroller.scrollTop +=
    detail.value.getBoundingClientRect().top - scroller.getBoundingClientRect().top
}
onMounted(async () => {
  await nextTick()
  if (selected.value) scrollToDetail()
  if (selected.value) detailMotion.enter(detail.value)
  closeButton.value?.$el?.focus({ preventScroll: true })
})
function onEscape(event: KeyboardEvent) {
  if (panel.value?.querySelector('.metric-help[aria-expanded="true"]')) return
  event.preventDefault()
  event.stopPropagation()
  emit('close')
}
function trapTab(event: KeyboardEvent) {
  const controls = [
    ...(panel.value?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input, select, summary, [tabindex="0"]'
    ) ?? [])
  ].filter((el) => el.getClientRects().length > 0)
  const first = controls[0],
    last = controls.at(-1)
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}
const short = (value: string) => value.split('#')[0]
const sideRate = (wins: number, games: number) => (games ? formatMetric(wins / games, 'pct') : '—')
const intervalText = (wins: number, games: number) => {
  const i = wilsonInterval(wins, games)
  return i ? formatMetric(i.low, 'pct') + '–' + formatMetric(i.high, 'pct') : '—'
}
const toneClass = (value: unknown) => {
  const n = finiteOrNull(value)
  return n === null || n === 0 ? '' : n > 0 ? 'ma-positive' : 'ma-negative'
}
// The catalog's name, i (with the unit) and format; values carry no unit suffix.
const detailMetrics = ['kda', 'dpm', 'gpm', 'kp', 'damageConversion', 'gd15'] as const
const displayedMetrics = computed(() =>
  detailMetrics.map((key) => ({
    key,
    label: metricName(key),
    description: metricHelp(key),
    signed: metricSigned(key),
    value: formatMetricValue(key, selected.value?.performance[key])
  }))
)
</script>
<style scoped>
.pool-popover {
  /* Move only the rail into 8px of the popover's existing right padding.
     Matching content padding preserves the text width and column positions. */
  width: calc(100% + 8px);
  max-height: min(520px, var(--pool-panel-max-height, calc(100vh - 56px)));
  overflow: hidden;
  font-size: 14px;
  color: var(--la-color-text-primary);
  font-variant-numeric: tabular-nums;
  container-type: inline-size;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}
.pool-popover :deep(.pool-scroll) {
  height: auto;
}
.pool-popover :deep(.n-scrollbar-container) {
  overflow-x: hidden;
  overscroll-behavior: contain;
}
.popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 8px;
  padding: 0 20px 4px 0;
}
.popover-header > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 12px;
  overflow-wrap: anywhere;
  min-width: 0;
  flex: 1;
}
.popover-header > :deep(.n-button) {
  flex: none;
}
.popover-member-role {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
  line-height: 1.5;
}
.popover-role-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.popover-role-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: none;
  font-size: 16px;
  line-height: 1;
}
.popover-role-icon :deep(svg) {
  display: block;
}
.popover-header > div > span {
  font-size: 12px;
  color: var(--ma-muted);
}
.popover-heroes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.popover-hero {
  display: grid;
  grid-template-columns: var(--ma-champion-size-row) minmax(0, 1fr) max-content;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font: inherit;
  color: inherit;
  text-align: left;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--ma-grid);
  border-radius: var(--ma-radius-control);
  padding: 10px 2px;
  cursor: pointer;
}
.popover-hero:hover {
  background: var(--ma-hover);
}
.popover-hero.selected {
  background: var(--ma-selected);
}
.popover-hero:focus-visible {
  outline: 2px solid var(--la-color-link);
  outline-offset: -1px;
}
.popover-portrait {
  width: var(--ma-champion-size-row);
  height: var(--ma-champion-size-row);
  border-radius: var(--ma-champion-portrait-radius);
}
.popover-identity {
  min-width: 0;
  overflow-wrap: anywhere;
}
.popover-hero strong,
.popover-hero small {
  display: block;
  line-height: 1.5;
}
.popover-hero strong {
  font-size: 14px;
}
/* Same type as table rows (design-spec §3.3): hero name 400, value 600. */
.popover-identity strong {
  font-weight: 400;
}
.popover-rates strong {
  font-weight: 600;
}
.popover-hero small {
  font-size: 12px;
  color: var(--ma-muted);
}
.popover-rates {
  text-align: right;
}
.popover-detail {
  margin-top: 12px;
  border-top: 1px solid var(--ma-grid);
  padding-top: 8px;
}
.detail-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.detail-heading h3 {
  flex: 1 1 180px;
  min-width: 0;
  margin: 0;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.detail-collapse {
  flex: 0 0 auto;
}
.popover-detail p {
  font-size: 14px;
  line-height: 1.5;
  color: var(--ma-muted);
  margin: 8px 0;
}
.detail-sides {
  display: flex;
  gap: 8px 16px;
  flex-wrap: wrap;
  font-size: 14px;
  line-height: 1.5;
}
.detail-metrics {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  margin: 12px 0;
}
.detail-metrics > div {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: baseline;
  gap: 16px;
  min-width: 0;
  padding: 4px 0;
  border-bottom: 1px solid var(--ma-grid);
}
.detail-metrics > div:last-child {
  border-bottom: 0;
}
.detail-metrics dt {
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--la-color-text-primary);
  overflow-wrap: anywhere;
}
.detail-metrics dt :deep(.metric-help) {
  line-height: inherit;
}
.detail-metrics dt :deep(.metric-help:focus-visible) {
  outline: 2px solid var(--la-color-link);
  outline-offset: 2px;
}
.detail-metrics dd {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  font-weight: 600;
  text-align: right;
  white-space: nowrap;
}
@container (max-width: 438px) {
  .popover-heroes {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
