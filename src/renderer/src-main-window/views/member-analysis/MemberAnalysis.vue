<template>
  <main
    ref="pageRoot"
    class="member-analysis-page"
    :class="{
      'tier-fixed-frame': activeSection === 'champion-tier' && store.viewState === 'ready',
      'has-refresh-feedback': Boolean(refreshFeedback)
    }"
    :data-active-section="activeSection"
    aria-labelledby="member-analysis-title"
  >
    <MemberAnalysisHeader
      :generated-at="store.overview?.generatedAt ?? null"
      :loading="store.loading || jobRunning"
      :refresh-reason="refreshReason"
      :refresh-disabled="refreshUnavailable"
      :sample-composition="sampleComposition"
      @refresh="memberAnalysis.startRefresh"
      @settings="openSettings"
    >
      <template #filters>
        <MemberAnalysisFilters
          v-if="store.settings?.enabled"
          :disabled="activeSection === 'prediction' || independentRouteSelected"
          :scroll-folded="headerFoldedByScroll"
          embedded
          @composition="sampleComposition = $event"
        />
      </template>
    </MemberAnalysisHeader>

    <div ref="pageScrollOwner" class="member-analysis-scroll" @scroll="onPageScroll">
      <nav
        v-if="renderAnalysisTabs"
        ref="navigationRoot"
        class="member-analysis-navigation"
        :aria-label="uiText('shellNavLabel')"
        @click.capture="primaryMotion.capture"
      >
        <NTabs
          class="analysis-group-tabs"
          :value="activeGroup"
          type="line"
          @update:value="selectAnalysisGroup"
          :aria-label="uiText('shellGroupsLabel')"
        >
          <NTab v-for="group in analysisGroups" :key="group.key" :name="group.key">{{
            uiText(group.labelKey)
          }}</NTab>
        </NTabs>
        <NTabs
          v-if="secondarySections.length > 1"
          class="analysis-section-tabs"
          :value="activeSection"
          type="line"
          @update:value="selectSecondarySection"
          :aria-label="uiText('shellPagesLabel')"
        >
          <NTab
            v-for="section in secondarySections"
            :key="section.key"
            :name="section.key"
            :tab="section.label"
            v-bind="primaryTabProps(section.key)"
          />
        </NTabs>
      </nav>
      <MemberAnalysisAlert
        v-if="needsRefreshNotice"
        class="member-analysis-notice"
        type="neutral"
        :title="uiText('dataNeedsRefresh')"
        :retry-label="uiText('shellRefresh')"
        :retry-disabled="refreshUnavailable"
        @retry="memberAnalysis.startRefresh()"
      />

      <div v-if="store.job && jobRunning" class="member-analysis-job">
        <NProgress
          type="line"
          :percentage="Math.round(store.job.progress * 100)"
          :show-indicator="false"
        />
        <span>{{ jobProgressLabel }}</span>
        <NButton size="small" @click="memberAnalysis.cancelRefresh">{{
          uiText('shellCancel')
        }}</NButton>
      </div>

      <MemberAnalysisAlert
        v-if="refreshFeedback"
        class="member-analysis-audit"
        :type="refreshFeedback.type"
        :title="refreshFeedback.title"
        :detail="refreshFeedback.detail || undefined"
        :retry-disabled="refreshFeedback.retry === 'refresh' && refreshUnavailable"
        :on-retry="refreshFeedback.retry ? retryFeedback : undefined"
      />

      <div class="member-analysis-content">
        <template v-if="!independentPageSelected">
          <MemberAnalysisLoading v-if="store.viewState === 'loading'" page />

          <MemberAnalysisEmpty
            v-else-if="store.viewState === 'feature-disabled'"
            :text="uiText('shellDisabledTitle')"
            :action="uiText('openSettings')"
            @action="openSettings()"
          />

          <MemberAnalysisEmpty
            v-else-if="store.viewState === 'first-run' && !membersConfigured"
            :text="uiText('shellFirstRun')"
            :action="uiText('configureMembers')"
            @action="openSettings('members')"
          />

          <MemberAnalysisEmpty
            v-else-if="store.viewState === 'first-run'"
            :text="uiText('dataNeedsRefresh')"
            :action="uiText('shellRefresh')"
            :action-disabled="refreshUnavailable || jobRunning"
            @action="memberAnalysis.startRefresh()"
          />

          <MemberAnalysisEmpty
            v-else-if="store.viewState === 'empty'"
            :text="uiText('shellEmpty')"
          />

          <MemberAnalysisAlert
            v-else-if="store.viewState === 'error'"
            :title="uiText('errorUnavailable')"
            :detail="failureCause || undefined"
            @retry="memberAnalysis.reload()"
          />
        </template>

        <MemberAnalysisEmpty
          v-if="lpPageSelected && store.settings?.experimentalLpTrendEnabled !== true"
          :text="uiText('lpTrendClosed')"
          :action="uiText('openSettings')"
          @action="openSettings()"
        />

        <MemberAnalysisEmpty
          v-if="versionPageSelected && store.settings?.experimentalVersionTrendEnabled !== true"
          :text="uiText('versionTrendClosed')"
          :action="uiText('openSettings')"
          @action="openSettings()"
        />

        <!-- While the shell's own spinner fills the page, the (still empty) panels stay out of
             the way instead of pushing the page into scrolling. -->
        <div
          v-if="renderAnalysisTabs"
          ref="primaryPanels"
          class="member-analysis-ready"
          :class="{ 'is-waiting': !independentPageSelected && store.viewState === 'loading' }"
          @click.capture="primaryMotion.capture"
        >
          <NTabs
            class="analysis-pane-tabs"
            :value="primarySection"
            type="line"
            @update:value="selectPrimarySection"
          >
            <NTabPane
              v-for="section in sections"
              :key="section.key"
              :name="section.key"
              :tab="uiText(section.labelKey)"
              display-directive="show:lazy"
            >
              <div
                :data-member-pane="section.key"
                :id="`${primaryTabId}-panel-${section.key}`"
                role="tabpanel"
                :aria-labelledby="panelLabelledBy(section.key)"
                style="min-width: 0"
              >
                <LpTrendView v-if="section.key === 'lp-trend'" :active="lpPageSelected" />
                <MemberAnalysisEmpty
                  v-else-if="
                    (section.key === 'version-trend' || section.key === 'prediction') &&
                    store.overview?.accountBindingsOutdated
                  "
                  :text="uiText('dataNeedsRefresh')"
                  :action="uiText('shellRefresh')"
                  :action-disabled="refreshUnavailable"
                  @action="memberAnalysis.startRefresh"
                />
                <VersionTrendPanel
                  v-else-if="section.key === 'version-trend'"
                  :active="versionPageSelected"
                />
                <template v-else-if="store.viewState === 'ready'">
                  <CombinationView
                    v-if="section.key === 'pairs'"
                    :view="combinationSection"
                    @update:view="activateCombination"
                  />
                  <MatchesView
                    v-else-if="section.key === 'matches'"
                    :active="primarySection === 'matches'"
                  />
                  <TeamfightPage
                    v-else-if="section.key === 'teamfight'"
                    :active="primarySection === 'teamfight'"
                  />
                  <WinPrediction
                    v-else-if="section.key === 'prediction'"
                    :active="primarySection === 'prediction'"
                  />
                  <MemberRoleView
                    v-else-if="section.key === 'roles'"
                    :active="primarySection === 'roles'"
                  />
                  <ScatterView
                    v-else-if="section.key === 'scatter'"
                    :active="primarySection === 'scatter'"
                  />
                  <ConditionalMetricsView
                    v-else-if="section.key === 'conditional-metrics'"
                    :active="primarySection === 'conditional-metrics'"
                  />
                  <component v-else :is="section.component" />
                </template>
              </div>
            </NTabPane>
          </NTabs>
        </div>
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
import { useInstance } from '@renderer-shared/shards'
import { useMediaQuery } from '@vueuse/core'
import { NButton, NProgress, NTab, NTabPane, NTabs, useMessage } from 'naive-ui'
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  ref,
  useId,
  watch
} from 'vue'
import type { HTMLAttributes } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { usePageFeatureIntro } from '@main-window/shards/feature-intro/usePageFeatureIntro'
import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { selectMemberAnalysisSample } from './analytics'
import { useMemberAnalysisChampionMatch } from './useMemberAnalysisChampionMatch'

import MemberAnalysisFilters from './MemberAnalysisFilters.vue'
import MemberAnalysisHeader from './MemberAnalysisHeader.vue'
import MemberAnalysisAlert from './components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from './components/MemberAnalysisLoading.vue'
import ChampionView from './ChampionView.vue'
import TeamMetricsView from './TeamMetricsView.vue'
import TeamfightPage from './teamfight/TeamfightPage.vue'
import EarlyConversionView from './EarlyConversionView.vue'
import JungleView from './JungleView.vue'
import MatchesView from './MatchesView.vue'
import OpponentRanksView from './opponent-ranks/OpponentRanksView.vue'
import MemberRoleView from './MemberRoleView.vue'
import CombinationView from './CombinationView.vue'
import ScatterView from './ScatterView.vue'
import ConditionalMetricsView from './conditional-metrics/ConditionalMetricsView.vue'
import { WinPrediction } from './prediction'
import LpTrendView from './lp-trend/LpTrendView.vue'
import VersionTrendPanel from './version-trend/VersionTrendPanel.vue'
import ChampionTierView from './ChampionTierView.vue'
import './member-analysis-visuals.css'
import './member-analysis-scrollbars.css'
import { observeTableScrollbarInsets } from './table-scrollbar-inset'
import { uiText } from './ui-text'
import { createPrimaryTabMotion } from './primary-tab-motion'
import { observeNavigationScrollbarInset } from './navigation-scrollbar-inset'
import {
  analysisGroups,
  analysisGroupFor,
  analysisGroupDestination,
  resolveAnalysisSection
} from './analysis-navigation'

const allSections = [
  { key: 'roles', labelKey: 'shellMemberRoles', description: '', component: MemberRoleView },
  { key: 'champions', labelKey: 'shellChampionPools', description: '', component: ChampionView },
  { key: 'pairs', labelKey: 'combinationRoles', description: '', component: CombinationView },
  { key: 'jungle', labelKey: 'shellJungle', description: '', component: JungleView },
  {
    key: 'team-metrics',
    labelKey: 'shellTeamMetrics',
    description: '',
    component: TeamMetricsView
  },
  { key: 'teamfight', labelKey: 'shellTeamfight', description: '', component: TeamfightPage },
  { key: 'early', labelKey: 'shellEarlyOutcomes', description: '', component: EarlyConversionView },
  { key: 'scatter', labelKey: 'shellMetricComparison', description: '', component: ScatterView },
  {
    key: 'conditional-metrics',
    labelKey: 'conditionalTitle',
    description: '',
    component: ConditionalMetricsView
  },
  { key: 'prediction', labelKey: 'shellPrediction', description: '', component: WinPrediction },
  {
    key: 'version-trend',
    labelKey: 'versionTrendTab',
    description: '',
    component: VersionTrendPanel
  },
  { key: 'lp-trend', labelKey: 'lpTrendTab', description: '', component: LpTrendView },
  {
    key: 'opponent-ranks',
    labelKey: 'rankTabTitle',
    description: '',
    component: OpponentRanksView
  },
  {
    key: 'champion-tier',
    labelKey: 'shellChampionTiers',
    description: '',
    component: ChampionTierView
  },
  { key: 'matches', labelKey: 'shellMatches', description: '', component: MatchesView }
] as const

const store = useMemberAnalysisStore()
// Reported by the filter bar; shown in the header's data information popover.
const sampleComposition = ref<string | null>(null)
const { matchChampion } = useMemberAnalysisChampionMatch()
const message = useMessage()
const availableSections = computed(() =>
  allSections.filter(
    (section) =>
      (section.key !== 'prediction' || store.settings?.experimentalPredictionEnabled === true) &&
      (section.key !== 'lp-trend' || store.settings?.experimentalLpTrendEnabled === true) &&
      (section.key !== 'version-trend' || store.settings?.experimentalVersionTrendEnabled === true)
  )
)
const memberAnalysis = useInstance(MemberAnalysisRenderer)
const route = useRoute()
const router = useRouter()
const requestedSection = resolveAnalysisSection(String(route.params.section ?? ''))
const isKnownSection = (section: string) =>
  section === 'synergy' ||
  section === 'lp-trend' ||
  section === 'version-trend' ||
  availableSections.value.some((candidate) => candidate.key === section)
const activeSection = ref(isKnownSection(requestedSection) ? requestedSection : 'roles')
const activeGroup = computed(() => analysisGroupFor(activeSection.value))
// Retain lazy pane instances independently from the active group's visible tab triggers.
const sections = availableSections
const availableRouteSections = computed(() => [
  ...availableSections.value.map((section) => section.key as string),
  'synergy'
])
const secondarySections = computed(() => {
  const group = analysisGroups.find((group) => group.key === activeGroup.value)!
  return (group.sections as readonly string[]).flatMap((key) => {
    if (key === 'synergy') return [{ key, label: uiText('shellSynergy') }]
    const section = availableSections.value.find((section) => section.key === key)
    return section ? [{ key: section.key as string, label: uiText(section.labelKey) }] : []
  })
})
const rememberedGroupSections = new Map<string, string>()
watch(activeSection, (section) => rememberedGroupSections.set(analysisGroupFor(section), section))
function selectAnalysisGroup(value: string | number) {
  if (typeof value !== 'string') return
  rememberedGroupSections.set(activeGroup.value, activeSection.value)
  const destination = analysisGroupDestination(
    value,
    availableRouteSections.value,
    rememberedGroupSections.get(value)
  )
  if (destination) selectSecondarySection(destination)
}
const combinationSection = ref<'pairs' | 'synergy'>(
  activeSection.value === 'synergy' ? 'synergy' : 'pairs'
)
const primarySection = computed({
  get: () => (activeSection.value === 'synergy' ? 'pairs' : activeSection.value),
  set: (section: string) => {
    activeSection.value = section === 'pairs' ? combinationSection.value : section
  }
})
const primaryPanels = ref<HTMLElement | null>(null)
const navigationRoot = ref<HTMLElement | null>(null)
const pageScrollOwner = ref<HTMLElement | null>(null)
const pageRoot = ref<HTMLElement | null>(null)
let tableScrollbarRoot: HTMLElement | null = null
let stopTableScrollbars: (() => void) | undefined
function startTableScrollbars() {
  if (!pageRoot.value || tableScrollbarRoot === pageRoot.value) return
  stopTableScrollbars?.()
  tableScrollbarRoot = pageRoot.value
  stopTableScrollbars = observeTableScrollbarInsets(pageRoot.value)
}
function stopTableScrollbarObservation() {
  stopTableScrollbars?.()
  stopTableScrollbars = undefined
  tableScrollbarRoot = null
}
watch(pageRoot, startTableScrollbars, { flush: 'post' })
onActivated(startTableScrollbars)
onDeactivated(stopTableScrollbarObservation)
onBeforeUnmount(stopTableScrollbarObservation)
const primaryTabId = useId()
function primaryTabProps(section: string): HTMLAttributes {
  return {
    id: `${primaryTabId}-${section}`,
    role: 'tab',
    tabindex: activeSection.value === section ? 0 : -1,
    'aria-selected': activeSection.value === section,
    'aria-controls': `${primaryTabId}-panel-${section === 'synergy' ? 'pairs' : section}`,
    onKeydown: (event: KeyboardEvent) => void handlePrimaryTabKey(event, section)
  }
}
async function handlePrimaryTabKey(event: KeyboardEvent, section: string) {
  const keys = secondarySections.value.map((section) => section.key)
  const index = keys.indexOf(section)
  let target: string | undefined
  if (event.key === 'ArrowRight') target = keys[(index + 1) % keys.length]
  else if (event.key === 'ArrowLeft') target = keys[(index - 1 + keys.length) % keys.length]
  else if (event.key === 'Home') target = keys[0]
  else if (event.key === 'End') target = keys.at(-1)
  else if (event.key === 'Enter' || event.key === ' ') target = section
  else return
  if (!target) return
  event.preventDefault()
  selectSecondarySection(target)
  await nextTick()
  const tab = navigationRoot.value?.querySelector<HTMLElement>(`[id="${primaryTabId}-${target}"]`)
  tab?.focus({ preventScroll: true })
  // NTabs follows its active value with its own horizontal XScroll. Calling
  // scrollIntoView here also scrolls the shared vertical owner (including its
  // sticky-nav scroll padding), overwriting the destination's saved position.
}
watch(
  navigationRoot,
  (navigation, _previous, onCleanup) => {
    const owner = pageScrollOwner.value
    if (!navigation || !owner || typeof ResizeObserver === 'undefined') return
    onCleanup(observeNavigationScrollbarInset(owner, navigation, { anchoredAtTop: true }))
  },
  { flush: 'post' }
)
const pageScrollPositions = new Map<string, number>()
let scrollTransition = 0
let restoringPageScroll = false
let scrollRestoreFrame = 0
let restoreScrollAnchoring: (() => void) | null = null
function scheduleScrollFrame(callback: () => void) {
  if (typeof requestAnimationFrame === 'undefined') callback()
  else scrollRestoreFrame = requestAnimationFrame(callback)
}
function cancelPageScrollRestore() {
  scrollTransition++
  if (scrollRestoreFrame && typeof cancelAnimationFrame !== 'undefined')
    cancelAnimationFrame(scrollRestoreFrame)
  scrollRestoreFrame = 0
  restoreScrollAnchoring?.()
  restoreScrollAnchoring = null
  restoringPageScroll = false
}
function rememberPageScroll(section = activeSection.value) {
  const owner = pageScrollOwner.value
  if (restoringPageScroll || !owner) return
  pageScrollPositions.set(section, owner.scrollTop)
}
// Design-spec §5 吸顶区: once the page scrolls down, the header filters fold into chips; back at the
// top they unfold. Hysteresis: fold only after scrolling past the header's own height, unfold only
// within 4px of the top. Folding shortens the header above this scroll owner, so the scroll position
// is reduced by the same amount and the content does not jump; the fold threshold keeps that
// adjusted position away from the top, so it cannot unfold again by itself.
const headerFoldedByScroll = ref(false)
let headerFoldAdjusting = false
function onPageScroll() {
  rememberPageScroll()
  updateHeaderFold()
}
function updateHeaderFold() {
  const owner = pageScrollOwner.value
  if (!owner || headerFoldAdjusting) return
  if (headerFoldedByScroll.value) {
    if (owner.scrollTop <= 4) headerFoldedByScroll.value = false
    return
  }
  const root = pageRoot.value
  const header =
    typeof root?.querySelector === 'function'
      ? root.querySelector<HTMLElement>('.member-analysis-header')
      : null
  const before = header?.offsetHeight ?? 0
  if (owner.scrollTop <= before + 16) return
  headerFoldedByScroll.value = true
  void nextTick(() => {
    const delta = before - (header?.offsetHeight ?? before)
    if (delta <= 0) return
    headerFoldAdjusting = true
    owner.scrollTop = Math.max(0, owner.scrollTop - delta)
    const release = () => {
      headerFoldAdjusting = false
      rememberPageScroll()
    }
    if (typeof requestAnimationFrame === 'undefined') release()
    else requestAnimationFrame(() => requestAnimationFrame(release))
  })
}
watch(
  activeSection,
  async (section, previous) => {
    const owner = pageScrollOwner.value
    if (!owner) return
    rememberPageScroll(previous)
    cancelPageScrollRestore()
    restoringPageScroll = true
    const transition = scrollTransition
    // A lazy pane can briefly retain the shorter outgoing pane's extent after
    // the parent update. Do not save that clamp as the incoming page's position.
    // Browser anchoring must not compete with this explicit tab restoration.
    if (owner.style) {
      const anchoring = owner.style.overflowAnchor
      owner.style.overflowAnchor = 'none'
      restoreScrollAnchoring = () => {
        owner.style.overflowAnchor = anchoring
      }
    }
    await nextTick()
    if (transition !== scrollTransition) return
    scheduleScrollFrame(() => {
      scrollRestoreFrame = 0
      if (transition !== scrollTransition) return
      owner.scrollLeft = 0
      if (!(section === 'matches' && store.matchNavigation))
        owner.scrollTop = pageScrollPositions.get(section) ?? 0
      // Keep intermediate programmatic scroll events out of the memory map
      // until the restored layout has passed a rendering frame.
      scheduleScrollFrame(() => {
        scrollRestoreFrame = 0
        if (transition !== scrollTransition) return
        restoreScrollAnchoring?.()
        restoreScrollAnchoring = null
        restoringPageScroll = false
      })
    })
  },
  { flush: 'sync' }
)
onDeactivated(cancelPageScrollRestore)
onBeforeUnmount(cancelPageScrollRestore)
const lpRouteSelected = computed(() => primarySection.value === 'lp-trend')
const versionRouteSelected = computed(() => primarySection.value === 'version-trend')
const versionPageSelected = computed(
  () => versionRouteSelected.value && store.settings?.enabled === true
)
const independentRouteSelected = computed(() => lpRouteSelected.value || versionRouteSelected.value)
const independentPageSelected = computed(() => lpPageSelected.value || versionPageSelected.value)
const lpPageSelected = computed(() => lpRouteSelected.value && store.settings?.enabled === true)
const renderAnalysisTabs = computed(
  () =>
    store.viewState === 'ready' ||
    (store.settings?.enabled === true &&
      (store.settings.experimentalLpTrendEnabled === true ||
        store.settings.experimentalVersionTrendEnabled === true))
)
// 功能介绍: each sub-page's card, the first time it is shown with data (design-spec §8).
usePageFeatureIntro(
  () => activeSection.value,
  () =>
    store.viewState === 'ready' &&
    !(
      (activeSection.value === 'version-trend' || activeSection.value === 'prediction') &&
      store.overview?.accountBindingsOutdated
    )
)
const reducedTabMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const primaryMotion = createPrimaryTabMotion({
  root: () => primaryPanels.value,
  navigation: () => navigationRoot.value,
  active: () => primarySection.value,
  reduced: () => reducedTabMotion.value,
  rendered: () => nextTick()
})
function panelLabelledBy(section: string) {
  if (section === 'matches') return undefined
  return `${primaryTabId}-${section === 'pairs' ? combinationSection.value : section}`
}
function selectSecondarySection(section: string | number) {
  if (section === 'pairs' || section === 'synergy') {
    activateCombination(section)
    void primaryMotion.enter('pairs')
  } else selectPrimarySection(section)
}
function selectPrimarySection(section: string | number) {
  if (typeof section !== 'string') return
  primarySection.value = section
  void primaryMotion.enter(section)
}
watch(reducedTabMotion, () => primaryMotion.cancel())
watch(
  () => store.viewState,
  () => primaryMotion.cancel()
)
onDeactivated(() => primaryMotion.cancel())
onBeforeUnmount(() => primaryMotion.cancel())
watch(
  () => store.matchNavigation,
  (request) => {
    if (!request) return
    primaryMotion.cancel()
    activeSection.value = 'matches'
  },
  { flush: 'sync' }
)
watch(
  () => store.matchListScope?.sequence,
  (sequence) => {
    if (!sequence || store.matchListScope?.status !== 'active') return
    primaryMotion.cancel()
    activeSection.value = 'matches'
  },
  { flush: 'sync' }
)
watch(activeSection, (section) => {
  if (section !== 'matches') store.cancelMatchNavigation()
})
watch(
  [
    () => store.overview,
    () => JSON.stringify([store.effectiveFilters, store.sampleSize, store.analysisSide])
  ],
  () => {
    if (!store.matchNavigation) return
    const gameId = store.matchNavigation.gameId
    const overviewGames = store.overview?.games ?? []
    const sample = selectMemberAnalysisSample(
      overviewGames,
      store.effectiveFilters,
      store.analysisSide,
      store.sampleSize,
      matchChampion
    ).sample
    if (
      overviewGames.filter((game) => game.gameId === gameId).length === 1 &&
      sample.some((game) => game.gameId === gameId)
    )
      return
    store.cancelMatchNavigation()
    store.matchNavigationFeedback = 'matchNavigationScopeChanged'
  },
  { flush: 'sync' }
)
onDeactivated(() => store.cancelMatchNavigation())
onBeforeUnmount(() => store.cancelMatchNavigation())
function activateCombination(section: 'pairs' | 'synergy') {
  combinationSection.value = section
  activeSection.value = section
}
const jobRunning = computed(() =>
  store.job ? !['completed', 'failed', 'cancelled'].includes(store.job.status) : false
)
const jobProgressLabel = computed(() => {
  if (
    (store.job?.status === 'collecting' || store.job?.status === 'analyzing') &&
    store.job.message.startsWith('opponent-ranks ')
  )
    return uiText('shellGettingOpponentRanks')
  const labels = {
    starting: 'shellJobStarting',
    collecting: 'shellJobCollecting',
    indexing: 'shellJobIndexing',
    analyzing: 'shellJobAnalyzing',
    publishing: 'shellJobPublishing',
    completed: 'shellJobCompleted',
    failed: 'shellJobFailed',
    cancelled: 'shellJobCancelled',
    idle: 'shellJobIdle'
  } as const
  return store.job ? uiText(labels[store.job.status]) : ''
})
const refreshReason = computed(() => {
  if (store.loading || jobRunning.value) return null
  if (!store.settings?.enabled)
    return { kind: 'closed' as const, text: uiText('shellDisabledTitle') }
  if (store.settings.members.length < 5)
    return {
      kind: 'members' as const,
      text: uiText('refreshDisabledMembers', { count: store.settings.members.length })
    }
  if (!store.capabilities?.workerAvailable)
    return { kind: 'service' as const, text: uiText('errorAnalysisUnavailable') }
  return null
})
function openSettings(section: 'collection' | 'members' | null = null) {
  store.settingsFocus = section
  store.settingsDrawerVisible = true
}
const audit = computed(() => store.overview?.collectionAudit ?? null)
const hasLegacyUnknownMetrics = computed(
  () => store.overview?.games.some((game) => game.metricSemantics === 'legacy-unknown') ?? false
)
const refreshUnavailable = computed(
  () =>
    !store.settings?.enabled ||
    store.settings.members.length < 5 ||
    !store.capabilities?.workerAvailable
)
// First use: without five members the page asks to configure them; with them, to refresh.
const membersConfigured = computed(() => (store.settings?.members.length ?? 0) >= 5)
// Legacy metrics, an old collection audit, changed account bindings and a missing same-team
// scope all need the same action, so they share one notice.
const needsRefreshNotice = computed(() => {
  const overview = store.overview
  // A disabled feature shows only 「组排分析已关闭 ［打开设置］」 (spec 4.6).
  if (!overview || !store.settings?.enabled) return false
  if (
    !independentRouteSelected.value &&
    (hasLegacyUnknownMetrics.value || (!audit.value && overview.gameCount > 0))
  )
    return true
  if (refreshFeedback.value) return false
  if (activeSection.value === 'prediction') return false
  if (!independentRouteSelected.value && overview.accountBindingsOutdated) return true
  return !lpRouteSelected.value && !overview.firstRun && !audit.value?.sameTeamScopeVersion
})
const hasPublishedOverview = computed(
  () => store.viewState === 'ready' || store.viewState === 'empty'
)
// Failures stay in the in-page bar with its retry action; no transient notification.
watch(
  () => store.overview,
  (overview, previous) => {
    // Settings rereads of the same generation are not new publications.
    if (
      overview &&
      previous &&
      !store.error &&
      store.job?.status !== 'failed' &&
      (overview.generatedAt !== previous.generatedAt ||
        overview.gameCount !== previous.gameCount ||
        overview.playerCount !== previous.playerCount ||
        overview.source !== previous.source)
    ) {
      message.success(uiText('overviewReloaded'), { closable: true, duration: 3000 })
    }
  }
)
// The short cause behind a read failure; a generic failure has none (spec 4.6).
const failureCause = computed(() => {
  const keys = {
    FEATURE_DISABLED: 'shellDisabledTitle',
    NOT_INITIALIZED: 'errorInitializing',
    INVALID_ARGUMENT: 'errorSettings',
    WORKER_UNAVAILABLE: 'errorAnalysisUnavailable',
    CLIENT_UNAVAILABLE: 'errorClientUnavailable',
    JOB_ALREADY_RUNNING: 'errorJobRunning',
    JOB_NOT_FOUND: 'errorJobMissing',
    CANCELLED: 'errorCancelled',
    INTERNAL_ERROR: null
  } as const
  const key = store.error ? keys[store.error.code] : null
  return key ? uiText(key) : ''
})
const friendlyJobError = computed(() => {
  const diagnostic = store.job?.error?.diagnostic
  const diagnosticKeys = {
    'collection-failed': 'jobDiagnosticCollectionFailed',
    'worker-failed': 'jobDiagnosticWorkerFailed',
    'identity-worker-unavailable': 'jobDiagnosticWorkerFailed',
    'identity-worker-failed': 'jobDiagnosticWorkerFailed',
    'identity-verification-failed': 'jobDiagnosticIdentityVerificationFailed',
    'publication-failed': 'jobDiagnosticPublicationFailed'
  } as const
  if (diagnostic) return uiText(diagnosticKeys[diagnostic])
  const code = store.job?.error?.code
  if (code === 'SUMMARY_STAT_UNAVAILABLE') return uiText('missingRequiredSummary')
  if (code === 'PIPELINE_FAILED') {
    const unresolved = Number(
      /failed to resolve (\d+)/i.exec(store.job?.error?.message ?? '')?.[1] ?? 0
    )
    if (unresolved > 0) return uiText('shellResolveCount', { count: unresolved })
  }
  if (code === 'CANCELLED') return uiText('errorCancelled')
  // A generic failure shows only the title and the retry action.
  return ''
})

// Keep a failed refresh or reload visible in the page until the next attempt (spec 4.6).
const refreshFeedback = computed(() => {
  if (!store.settings?.enabled || store.loading || jobRunning.value) return null
  const overview = store.overview
  const waitingForNewPublication = Boolean(
    overview &&
    !overview.firstRun &&
    (overview.accountBindingsOutdated || !audit.value?.sameTeamScopeVersion)
  )
  if (store.error && (hasPublishedOverview.value || waitingForNewPublication))
    return {
      type: 'error' as const,
      title: uiText('errorUnavailable'),
      detail: failureCause.value,
      retry: 'reload' as const
    }
  if (store.job?.status === 'failed')
    return {
      type: 'error' as const,
      title: uiText('jobRefreshFailed'),
      detail: friendlyJobError.value,
      retry: 'refresh' as const
    }
  if (waitingForNewPublication && store.job?.status === 'cancelled')
    return { type: 'neutral' as const, title: uiText('errorCancelled'), detail: '', retry: null }
  return null
})
function retryFeedback() {
  if (refreshFeedback.value?.retry === 'reload') void memberAnalysis.reload()
  else void memberAnalysis.startRefresh()
}

watch(activeSection, (section) => {
  if (section === 'pairs' || section === 'synergy') combinationSection.value = section
  void router.replace({ name: 'member-analysis', params: { section } })
})

watch(
  [
    () => route.params.section,
    () => store.settings?.experimentalPredictionEnabled,
    () => store.loading
  ],
  ([section]) => {
    // Wait for persisted settings before rejecting an opted-in prediction deep link.
    if (store.loading) return
    const requested = String(section ?? '')
    const next = resolveAnalysisSection(requested)
    if (next !== requested) {
      primaryMotion.cancel()
      if (activeSection.value === next) {
        void router.replace({ name: 'member-analysis', params: { section: next } })
      } else {
        activeSection.value = next
      }
      return
    }
    if (next === 'prediction' && store.settings?.experimentalPredictionEnabled !== true) {
      primaryMotion.cancel()
      activeSection.value = 'roles'
      void router.replace({ name: 'member-analysis', params: { section: 'roles' } })
    } else if (isKnownSection(next) && activeSection.value !== next) {
      primaryMotion.cancel()
      activeSection.value = next
    }
  },
  { immediate: true }
)
</script>

<style scoped>
.member-analysis-page {
  position: relative;
  display: flex;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  color: var(--la-color-text-primary);
}

/* Only the active Scatter workspace needs a definite-height tab chain.
   Other pages retain their existing shared scroll owner and restoration. */
.member-analysis-page[data-active-section='scatter'] .member-analysis-scroll {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.member-analysis-page[data-active-section='scatter'] .member-analysis-content {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.member-analysis-page[data-active-section='scatter'] .member-analysis-ready {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.member-analysis-page[data-active-section='scatter'] .member-analysis-ready > :deep(.n-tabs) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
}
.member-analysis-page[data-active-section='scatter']
  .member-analysis-ready
  > :deep(.n-tabs > .n-tabs-nav) {
  flex: none;
}
.member-analysis-page[data-active-section='scatter']
  .member-analysis-ready
  > :deep(.n-tabs > .n-tab-pane) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  box-sizing: border-box;
}
.member-analysis-page[data-active-section='scatter']
  .member-analysis-ready
  > :deep(.n-tabs > .n-tab-pane > [data-member-pane='scatter']) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  padding-bottom: 8px;
  box-sizing: border-box;
}

.member-analysis-scroll {
  scroll-padding-top: var(--member-navigation-scrollbar-inset, 100px);
  min-height: 0;
  overflow: auto;
  flex: 1;
}
/* Tier is a master/detail workbench: only its inner list and detail pane scroll.
   Keep this height chain scoped to the active, ready Tier page. */
.tier-fixed-frame .member-analysis-scroll,
.tier-fixed-frame .member-analysis-content,
.tier-fixed-frame .member-analysis-ready,
.tier-fixed-frame .member-analysis-ready > :deep(.analysis-pane-tabs) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}
.tier-fixed-frame .member-analysis-content {
  padding-bottom: 8px;
}
.tier-fixed-frame .member-analysis-ready > :deep(.analysis-pane-tabs > .n-tab-pane),
.tier-fixed-frame .member-analysis-ready > :deep(.analysis-pane-tabs > .n-tabs-pane-wrapper),
.tier-fixed-frame
  .member-analysis-ready
  > :deep(.analysis-pane-tabs > .n-tabs-pane-wrapper > .n-tab-pane),
.tier-fixed-frame .member-analysis-ready :deep([data-member-pane='champion-tier']) {
  display: flex;
  flex-direction: column;
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}
.member-analysis-scroll::-webkit-scrollbar-track:vertical {
  margin-top: var(--member-navigation-scrollbar-inset, 60px);
}
/* The shared notice bar in its neutral tone (design-spec §5 提示条).
   16 below the sub-tab line; the page content follows 16 below it (pane padding). */
.member-analysis-notice {
  margin: 16px 24px 0;
}
.member-analysis-content {
  min-width: 0;
  flex: 1;
  padding: 0 24px 24px;
}

.member-analysis-job {
  display: grid;
  grid-template-columns: minmax(120px, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  padding: 8px 24px;
  border-bottom: 1px solid rgb(var(--la-card-border-rgb) / 0.12);
  font-size: 12px;
}

.member-analysis-audit {
  margin: 16px 24px 0;
}
/* The reloading notice sits inside the content's own 24px sides. */
.member-analysis-content > .member-analysis-notice {
  margin-inline: 0;
}

.member-analysis-context {
  display: flex;
  min-height: 36px;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 18px;
  padding: 0 24px;
  border-bottom: 1px solid rgb(var(--la-card-border-rgb) / 0.12);
  color: color-mix(in srgb, var(--la-color-text-primary) 62%, transparent);
  font-size: 12px;
}
.member-analysis-context strong {
  color: var(--la-color-text-primary);
  font-weight: 500;
}

/* Page-level states sit where the content starts: 16 below the header or tabs (design-spec §3.4).
   The shared state components carry no outer spacing of their own. */
.member-analysis-content > :is(.ma-state-alert, .ma-state-empty, .ma-state-loading) {
  margin-top: 16px;
}

.member-analysis-ready {
  min-width: 0;
  min-height: 360px;
  padding: 0;
}
.member-analysis-ready.is-waiting {
  display: none;
}

.member-analysis-navigation {
  position: sticky;
  top: 0;
  z-index: 6;
  flex: none;
  min-width: 0;
  padding: 0 24px;
  background: var(--la-color-bg-primary);
}
.member-analysis-navigation :deep(.n-tabs-nav) {
  position: relative;
  top: auto;
  padding-top: 8px;
  background: transparent;
}
.member-analysis-navigation :deep(.n-tabs-tab) {
  white-space: nowrap;
}
.member-analysis-navigation :deep(.n-tabs-pane-wrapper) {
  display: none;
}
.member-analysis-ready > :deep(.analysis-pane-tabs > .n-tabs-nav) {
  display: none;
}
/* Design-spec §3.4: every sub-page starts 16 below the sub-tab line (or the notice under it);
   views add no top padding of their own. */
.member-analysis-ready > :deep(.analysis-pane-tabs > .n-tab-pane),
.member-analysis-ready > :deep(.analysis-pane-tabs > .n-tabs-pane-wrapper > .n-tab-pane) {
  padding-top: 16px;
}

/* Naive UI clips tab panes by default, which prevents view-local sticky controls
   from using member-analysis-content as their scroll container. */
.member-analysis-ready :deep(.n-tabs-pane-wrapper) {
  overflow: visible;
}

@media (max-height: 680px) {
  .member-analysis-context {
    min-height: 28px;
    padding-top: 4px;
    padding-bottom: 4px;
  }
  .member-analysis-navigation :deep(.n-tabs-nav) {
    padding-top: 0;
  }
}
/* Tier keeps its version filter in the ordinary row. At narrow widths give
   those controls the full header width instead of stacking in the middle column. */
/* Short windows fold the header filters into chips (MemberAnalysisFilters), which fit beside the title. */
@media (max-width: 1008px) and (min-height: 721px) {
  .tier-fixed-frame :deep(.member-analysis-header) {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .tier-fixed-frame :deep(.member-analysis-header__actions) {
    grid-column: 2;
    grid-row: 1;
  }
  .tier-fixed-frame :deep(.member-analysis-header__filters) {
    grid-column: 1 / -1;
    grid-row: 2;
  }
}
@media (max-height: 560px) {
  /* A multiline diagnostic must not squeeze the results below their header. */
  .tier-fixed-frame.has-refresh-feedback .member-analysis-scroll {
    overflow-y: auto;
  }
  .tier-fixed-frame.has-refresh-feedback .member-analysis-content {
    flex: 1 0 280px;
  }
}
@media (max-width: 1008px) and (max-height: 560px) {
  .tier-fixed-frame :deep(.member-analysis-header) {
    row-gap: 4px;
  }
  .tier-fixed-frame .member-analysis-ready :deep(.n-tab-pane) {
    padding-top: 0;
  }
  .tier-fixed-frame :deep(.champion-tier) {
    padding-top: 4px;
    padding-bottom: 4px;
  }
}
</style>
