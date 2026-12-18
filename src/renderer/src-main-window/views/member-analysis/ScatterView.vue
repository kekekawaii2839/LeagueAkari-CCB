<template>
  <div
    ref="scatterRoot"
    class="ma-panel ma-workspace ma-page-narrow scatter-workspace"
    :style="{ '--scatter-match-neutral': themeMemberNeutral }"
    :class="{ 'short-fallback': shortFallback }"
  >
    <!-- Prototype (2026-12-17): at short windows only the mode switch (and the axis pickers when
         they fit) stay in the row; the rest open from the settings button as a panel over the plot.
         In ordinary windows the wrappers are display: contents and the row is unchanged. -->
    <div class="controls ma-view-toolbar" :class="{ 'controls--short': shortWindow }">
      <MemberAnalysisSegments
        :model-value="scatterMode"
        :options="modeOptions"
        :slot-width="uiLocale().startsWith('zh') ? 120 : 176"
        :ariaLabel="uiText('scatterMode')"
        @update:model-value="selectScatterMode"
      />
      <div
        :id="settingsId"
        ref="settingsPanel"
        class="scatter-settings"
        :class="{
          'scatter-settings--panel': shortWindow,
          'scatter-settings--closed': shortWindow && !settingsOpen
        }"
        :role="shortWindow ? 'group' : undefined"
        :aria-label="shortWindow ? uiText('scatterSettings') : undefined"
        @keydown.esc="onSettingsEscape"
      >
        <MemberAnalysisSegments
          class="scatter-settings__role"
          :model-value="roleFilter"
          :options="roleOptions"
          :render-label="renderRoleSegmentLabel"
          :slot-width="96"
          :ariaLabel="uiText('scatterLaneScope')"
          @update:model-value="selectRoleFilter"
        />
        <div :id="axisSlotId" class="scatter-settings__axis-slot" />
        <div class="summary-minimum-control">
          <label for="scatter-summary-minimum">{{ minimumLabel }}</label>
          <NInputNumber
            :value="summaryMinimumGames"
            :min="0"
            :precision="0"
            :step="1"
            :input-props="{
              id: 'scatter-summary-minimum',
              'aria-describedby': 'scatter-summary-minimum-help'
            }"
            :aria-label="minimumLabel"
            @update:value="summaryMinimumGames = normalizeSummaryMinimumGames($event)"
          />
          <span id="scatter-summary-minimum-help" class="scatter-zoom-help">{{
            uiText(patchMode ? 'scatterPatchMinimumHelp' : 'scatterMinimumHelp')
          }}</span>
          <NButton
            ref="filterToggle"
            :aria-expanded="filterExpanded"
            :aria-controls="filterExpanded ? filterFieldsId : undefined"
            @click="filterExpanded = !filterExpanded"
            >{{ uiText('scatterFilters') }}</NButton
          >
          <NButton v-if="additionalFilters" quaternary @click="clearScatterFilters">{{
            uiText('scatterClearFilters')
          }}</NButton>
          <NButton
            :disabled="!props.active || !geometryReady || !points.length || filterLoading"
            :loading="exportingImage"
            @click="exportImage"
            >{{ uiText('scatterExportImage') }}</NButton
          >
        </div>
      </div>
      <Teleport defer :to="`#${axisSlotId}`" :disabled="!axisInPanel">
        <div class="scatter-axis">
          <MetricSelect
            v-model:value="xMetric"
            :metrics="metricKeys"
            :disabled="laneDisabledMetrics"
            :aria-label="uiText('scatterXAxisMetric')"
          />
          <span>{{ uiText('scatterVersus') }}</span>
          <MetricSelect
            v-model:value="yMetric"
            :metrics="metricKeys"
            :disabled="laneDisabledMetrics"
            :aria-label="uiText('scatterYAxisMetric')"
          />
        </div>
      </Teleport>
      <NButton
        v-if="shortWindow"
        ref="settingsButton"
        class="scatter-settings-button"
        secondary
        :aria-expanded="settingsOpen"
        :aria-controls="settingsId"
        @click="settingsOpen ? closeSettings() : openSettings()"
        >{{ uiText('scatterSettings') }}</NButton
      >
    </div>
    <ScatterFilterPanel
      v-if="filterExpanded || additionalFilters"
      v-model="store.scatterViewState.filters"
      :expanded="filterExpanded"
      :fields-id="filterFieldsId"
      :members="filterMembers"
      :champions="filterChampions"
    />
    <MemberAnalysisAlert
      v-if="scatterSelection.error"
      class="scatter-filter-status"
      :title="scatterSelection.error"
      :on-retry="filterFailed ? retryScatterFilters : undefined"
    />
    <MemberAnalysisAlert
      v-if="exportImageFailed"
      class="scatter-filter-status"
      :title="uiText('scatterExportFailed')"
    />
    <div v-if="matchMode" class="member-controls">
      <NCheckbox v-model:checked="perMember">{{ uiText('scatterSeparateFits') }}</NCheckbox>
      <div class="member-visibility" role="group" :aria-label="uiText('scatterMemberVisibility')">
        <span>{{ uiText('scatterShowMembers') }}</span>
        <NCheckbox
          v-for="player in roleMembers"
          :key="player"
          :checked="!hiddenMembers.includes(player)"
          :aria-label="`${memberStyle(player).number}. ${player}`"
          @update:checked="setMemberVisible(player, $event)"
        >
          <span
            class="member-swatch"
            :data-scatter-member="player"
            :style="{ background: memberColor(player) }"
            aria-hidden="true"
          /><span class="member-visible-name" :title="player"
            >{{ memberStyle(player).number }}. {{ short(player) }}</span
          >
        </NCheckbox>
      </div>
    </div>
    <!-- In the chart's own box, so the exact values below stay where they will be. -->
    <MemberAnalysisLoading v-if="filterLoading" :style="{ height: `${canvasHeight}px` }" />
    <MemberAnalysisEmpty
      v-else-if="!points.length && !scatterSelection.error"
      :text="uiText('noData')"
      :action="uiText('resetFilterConditions')"
      @action="additionalFilters ? clearScatterFilters() : store.resetFilters()"
    />
    <div
      v-else-if="points.length"
      class="scatter-visual-region"
      :style="{ height: `${canvasHeight}px` }"
    >
      <section ref="chartRegion" class="ma-chart scatter-wrap">
        <div
          v-if="!matchMode"
          class="scatter-zoom-controls"
          role="group"
          :aria-label="uiText('scatterZoomControls')"
          @keydown="zoomKeydown"
        >
          <NButton
            size="small"
            quaternary
            :type="zoomSelecting ? 'primary' : 'default'"
            :aria-pressed="zoomSelecting"
            aria-describedby="scatter-zoom-help"
            @click="zoomSelecting = !zoomSelecting"
            >{{ uiText(zoomSelecting ? 'scatterCancelZoomSelection' : 'scatterBoxZoom') }}</NButton
          >
          <NButton
            size="small"
            quaternary
            :aria-label="uiText('scatterZoomInLabel')"
            @click="changeZoom(0.5)"
            >{{ uiText('scatterZoomIn') }}</NButton
          >
          <NButton size="small" quaternary :disabled="!zoomed" @click="changeZoom(2)">{{
            uiText('scatterZoomOut')
          }}</NButton>
          <NButton size="small" quaternary :disabled="!zoomed" @click="resetZoom">{{
            uiText('scatterResetZoom')
          }}</NButton>
          <span v-if="zoomed" class="scatter-zoom-status" role="status">{{
            uiText('scatterZoomed')
          }}</span>
          <span id="scatter-zoom-help" class="scatter-zoom-help">{{
            uiText('scatterZoomHelp')
          }}</span>
        </div>
        <span v-if="matchMode || patchMode" class="scatter-chart-meta ma-view-meta">
          <template v-if="patchMode">{{
            uiText('scatterPatchCount', { count: observations.length })
          }}</template>
          <span v-if="matchMode" class="scatter-meta-value">{{
            uiText('scatterMatchCount', { count: matchCount })
          }}</span>
        </span>
        <svg
          v-if="geometryReady"
          ref="chartSvg"
          v-memo="[
            pointGroups,
            pointCopies,
            pointLabels,
            activeMatchLabel,
            selectedIndex,
            modelPaths,
            canvasWidth,
            drawingHeight,
            xMetric,
            yMetric,
            matchMode,
            patchMode,
            allMembers,
            zoomSelecting,
            zoomDrag,
            winRateReferenceY,
            zeroReferenceX,
            zeroReferenceY,
            zeroLabels,
            yAxisDisplay
          ]"
          :viewBox="`0 0 ${canvasWidth} ${plotHeight + 100}`"
          role="img"
          aria-labelledby="scatter-title scatter-desc"
          @pointerover="showPointerLabel"
          @pointerleave="hoveredPoint = null"
          @focusin="showFocusLabel"
          @focusout="focusedPoint = null"
          :class="{ 'zoom-selecting': !matchMode && zoomSelecting }"
          @pointerdown="startZoomDrag"
          @pointermove="moveZoomDrag"
          @pointerup="finishZoomDrag"
          @pointercancel="cancelZoomDrag"
          @lostpointercapture="cancelZoomDrag"
        >
          <title id="scatter-title">
            {{
              uiText(
                matchMode
                  ? binaryOutcome
                    ? 'scatterLogisticChart'
                    : 'scatterLinearChart'
                  : 'scatterMemberChart'
              )
            }}
          </title>
          <desc id="scatter-desc">
            {{ uiText('scatterChartInstructions') }}
            <template v-if="winRateReferenceY !== null">
              {{ uiText('scatterWinRateReference') }}
            </template>
            <template v-if="zeroReferenceX !== null || zeroReferenceY !== null">
              {{ uiText('scatterZeroReference') }}
            </template>
            <template v-if="yAxisDisplay.status === 'compact'">
              {{ uiText('scatterScaledYAxisHelp') }}
            </template>
          </desc>
          <g class="grid">
            <line
              v-for="tick in xGridTicks"
              :key="`x${tick.value}`"
              :x1="tick.pos"
              y1="35"
              :x2="tick.pos"
              :y2="35 + plotHeight"
            />
            <line
              v-for="tick in yGridTicks"
              :key="`y${tick.value}`"
              x1="82"
              :y1="tick.pos"
              :x2="82 + plotWidth"
              :y2="tick.pos"
            />
          </g>
          <g
            v-if="winRateReferenceY !== null"
            class="win-rate-reference"
            clip-path="url(#scatter-plot-clip)"
            aria-hidden="true"
            data-reference-value="0.5"
          >
            <line x1="82" :y1="winRateReferenceY" :x2="82 + plotWidth" :y2="winRateReferenceY" />
            <text
              :x="82 + plotWidth - 4"
              :y="Math.max(47, winRateReferenceY - 5)"
              text-anchor="end"
            >
              50%
            </text>
          </g>
          <g
            v-if="zeroReferenceX !== null || zeroReferenceY !== null"
            class="win-rate-reference"
            clip-path="url(#scatter-plot-clip)"
            aria-hidden="true"
          >
            <line
              v-if="zeroReferenceX !== null"
              data-reference-axis="x"
              data-reference-value="0"
              :x1="zeroReferenceX"
              y1="35"
              :x2="zeroReferenceX"
              :y2="35 + plotHeight"
            />
            <line
              v-if="zeroReferenceY !== null"
              data-reference-axis="y"
              data-reference-value="0"
              x1="82"
              :y1="zeroReferenceY"
              :x2="82 + plotWidth"
              :y2="zeroReferenceY"
            />
            <text
              v-for="item in zeroLabels"
              :key="item.axis"
              :x="item.x"
              :y="item.y"
              :text-anchor="item.anchor"
            >
              0
            </text>
          </g>
          <g class="axes">
            <text
              v-for="(tick, index) in xTicks"
              :key="`xt${tick.value}`"
              :x="tick.pos"
              :y="60 + plotHeight"
              :text-anchor="index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle'"
              class="axis-tick axis-tick-x"
            >
              <title>{{ axisTickTitle(tick.value, xMetric) }}</title>
              {{ axisFormat(tick.value, xMetric, 'x') }}
            </text>
            <text
              v-for="tick in yTicks"
              :key="`yt${tick.value}`"
              x="66"
              :y="tick.pos + 4"
              text-anchor="end"
              class="axis-tick axis-tick-y"
            >
              <title>{{ axisTickTitle(tick.value, yMetric) }}</title>
              {{ axisFormat(tick.value, yMetric, 'y') }}
            </text>
            <text
              :x="82 + plotWidth / 2"
              :y="90 + plotHeight"
              text-anchor="middle"
              class="axis-title"
            >
              {{ axisLabel(xMetric) }}
            </text>
            <text
              x="18"
              :y="35 + plotHeight / 2"
              :transform="`rotate(-90 18 ${35 + plotHeight / 2})`"
              text-anchor="middle"
              class="axis-title"
            >
              {{ yAxisDisplay.status === 'compact' ? yAxisDisplay.title : yAxisTitle }}
            </text>
          </g>
          <path
            v-for="model in modelPaths"
            :key="model.player ?? 'aggregate'"
            :d="model.path"
            :class="binaryOutcome ? 'logistic-curve' : 'fit-line'"
            :style="{
              stroke: model.color,
              strokeDasharray: model.dash || (binaryOutcome ? 'none' : '8 5')
            }"
            clip-path="url(#scatter-plot-clip)"
          />
          <defs>
            <clipPath id="scatter-plot-clip">
              <rect x="82" y="35" :width="plotWidth" :height="plotHeight" />
            </clipPath>
          </defs>
          <component
            :is="singleMatchPoint(group) ? 'circle' : 'g'"
            v-for="(group, index) in pointGroups"
            :key="pointKeys[index]"
            v-memo="[
              group,
              pointCopies,
              selectedIndex === index,
              matchMode,
              patchMode,
              xMetric,
              yMetric,
              allMembers,
              matchMode || groupVisible(group),
              matchMode ? null : pointLabels
            ]"
            :cx="singleMatchPoint(group) ? group.x : undefined"
            :cy="singleMatchPoint(group) ? group.y : undefined"
            :r="singleMatchPoint(group) ? 8 : undefined"
            :style="
              singleMatchPoint(group) ? { stroke: memberColor(group.rows[0].player) } : undefined
            "
            :data-scatter-point="index"
            :class="[
              'point',
              {
                labelled: !matchMode,
                'match-point': matchMode
              }
            ]"
            :display="matchMode || groupVisible(group) ? undefined : 'none'"
            :tabindex="matchMode || groupVisible(group) ? 0 : -1"
            :aria-hidden="matchMode || groupVisible(group) ? undefined : true"
            role="button"
            :aria-label="
              uiText('scatterPointAction', {
                count: group.rows.length,
                point: pointCopies[group.rows[0].copyIndex].aria
              })
            "
            :aria-pressed="selectedIndex === index"
            @click="selectPoint(index)"
            @keydown.enter.prevent="selectPoint(index)"
            @keydown.space.prevent="selectPoint(index)"
          >
            <title>{{ pointDescription(group.rows) }}</title>
            <circle
              v-for="(player, colorIndex) in pointMembers(group.rows)"
              v-if="matchMode && !singleMatchPoint(group)"
              :key="player"
              :cx="group.x"
              :cy="group.y"
              r="8"
              :style="{ stroke: memberColor(player) }"
              :stroke-dasharray="`${50.265 / pointMembers(group.rows).length} ${50.265 - 50.265 / pointMembers(group.rows).length}`"
              :stroke-dashoffset="(-50.265 * colorIndex) / pointMembers(group.rows).length"
            />
            <circle
              v-else-if="!matchMode"
              :cx="group.x"
              :cy="group.y"
              :r="matchMode ? 6 : 10"
              :class="`role-${group.rows[0].role}`"
              :style="patchMode ? { stroke: memberColor(group.rows[0].player) } : undefined"
            />
            <text
              v-if="group.rows.length > 1"
              class="point-symbol"
              :x="group.x"
              :y="group.y + 4"
              text-anchor="middle"
            >
              {{ group.rows.length }}
            </text>
            <svg
              v-else-if="!matchMode"
              class="point-role-icon"
              :x="group.x - 7"
              :y="group.y - 7"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              overflow="hidden"
              :style="{ width: '14px', height: '14px' }"
              aria-hidden="true"
              focusable="false"
            >
              <component
                :is="roleIcon[group.rows[0].role]"
                x="0"
                y="0"
                width="24"
                height="24"
                :style="{ width: '24px', height: '24px' }"
              />
            </svg>
            <line
              v-if="!matchMode && pointLabels[index].leader"
              class="point-label-leader"
              :x1="pointLabels[index].leader!.x1"
              :y1="pointLabels[index].leader!.y1"
              :x2="pointLabels[index].leader!.x2"
              :y2="pointLabels[index].leader!.y2"
              clip-path="url(#scatter-plot-clip)"
              aria-hidden="true"
            />
            <text
              v-if="!matchMode"
              clip-path="url(#scatter-plot-clip)"
              class="point-label"
              :class="{ 'point-label-count': group.rows.length > 1 }"
              :x="pointLabels[index].x"
              :y="pointLabels[index].y"
              :text-anchor="pointLabels[index].anchor"
            >
              {{ pointLabels[index].text }}
            </text>
          </component>
          <text
            v-if="activeMatchLabel"
            class="point-label match-hover-label"
            :x="activeMatchLabel.x"
            :y="activeMatchLabel.y"
            :text-anchor="activeMatchLabel.anchor"
            aria-hidden="true"
          >
            {{ activeMatchLabel.text }}
          </text>
          <rect
            v-if="!matchMode && zoomDrag"
            class="scatter-zoom-rectangle"
            :x="82 + Math.min(zoomDrag.start.x, zoomDrag.end.x) * plotWidth"
            :y="35 + Math.min(zoomDrag.start.y, zoomDrag.end.y) * plotHeight"
            :width="Math.abs(zoomDrag.end.x - zoomDrag.start.x) * plotWidth"
            :height="Math.abs(zoomDrag.end.y - zoomDrag.start.y) * plotHeight"
            aria-hidden="true"
          />
        </svg>
      </section>
      <aside
        v-if="matchMode && models.length"
        ref="fitSidebar"
        class="scatter-fit-sidebar"
        :aria-label="uiText('statFitSummary')"
      >
        <h3 class="scatter-fit-heading">{{ uiText('statFitSummary') }}</h3>
        <div class="scatter-fit-body" :style="{ height: `${fitBodyHeight}px` }">
          <ScatterFitSummary :models="models" :win-outcome="yMetric === 'winRate'" />
        </div>
      </aside>
    </div>
    <div ref="bottomRegion" class="scatter-bottom">
      <section class="scatter-values" :aria-label="uiText('allValues')">
        <header class="scatter-values-heading">
          <h3>{{ uiText('scatterExactCount', { count: tableRows.length }) }}</h3>
        </header>
        <ScatterExactTable
          :columns="columns"
          :rows="tableRows"
          :row-key="tableRowKey"
          :row-class-name="tableRowClassName"
          :active="props.active"
          :selected-row-key="selectedGroup ? tableRowKey(selectedGroup.rows[0]) : null"
          :scroll-x="tableScrollWidth"
          :viewport-height="exactHeight"
          :loading="filterLoading"
          :context-key="`${scatterMode}|${roleFilter}|${xMetric}|${yMetric}|${summaryMinimumGames}`"
        />
      </section>
    </div>
  </div>
</template>
<script setup lang="ts">
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import PositionTop from '@renderer-shared/components/icons/position-icons/PositionTop.vue'
import PositionJungle from '@renderer-shared/components/icons/position-icons/PositionJungle.vue'
import PositionMiddle from '@renderer-shared/components/icons/position-icons/PositionMiddle.vue'
import PositionBottom from '@renderer-shared/components/icons/position-icons/PositionBottom.vue'
import PositionSupport from '@renderer-shared/components/icons/position-icons/PositionSupport.vue'
import {
  isAddedScatterMetric,
  regressScatterGroups,
  matchScatterRow,
  matchScatterRows,
  scatterAxisMetric,
  scatterBinaryMetrics,
  scatterMetricFormat,
  scatterMetricKeys,
  type ScatterMetric
} from './scatter-analysis'
import { binaryPerformanceMetrics } from '@shared/shards/member-analysis/performance-metrics'
import {
  aggregateNativeMetric,
  nativeMetricKeys,
  type NativeMetric
} from '@shared/shards/member-analysis/native-metrics'
import MetricSelect from './components/MetricSelect.vue'
import { memberMetricValue } from './member-metric-values'
import { formatMetricValue, metricById, metricLaneDisabled, metricName } from './metrics'
import { aggregateRoles, type RoleAggregate } from './analytics'
import ScatterFilterPanel from './ScatterFilterPanel.vue'
import { defaultScatterFilters } from './scatter-filters'
import { useScatterPopulation } from './useScatterPopulation'
import { scatterMemberStyle } from './scatter-member-style'
import { themeMemberColor, themeMemberNeutral } from './theme-member-color'
import { modernChampionEntries } from './modern-champion-resources'
import { sameTeamScopeLabel, uiLocale, uiText } from './ui-text'
import { groupScatterPoints } from './visualization'
import type { DataTableColumns } from 'naive-ui'
import { NButton, NCheckbox, NInputNumber } from 'naive-ui'
import { onClickOutside, useMediaQuery } from '@vueuse/core'
import { computed, h, nextTick, onMounted, onBeforeUnmount, ref, toRefs, useId, watch } from 'vue'
import { formatAxisTick, formatDecimal, formatMetric } from './metric-defs'
import { analysisRoleName } from './role-metric-copy'
import {
  groupSignalPlayers,
  isSignalMetric,
  memberRoleSignalKey,
  signalMeans,
  summarizeSignals,
  type SignalMetric
} from './signal-metrics'
import ScatterExactTable from './ScatterExactTable.vue'
import { scatterLayoutBudget } from './scatter-layout'
import ScatterFitSummary from './ScatterFitSummary.vue'
import { useMemberAnalysisData } from './useMemberAnalysisData'
import { renderRoleSegmentLabel } from './role-select-label'
import MemberAnalysisSegments from './components/MemberAnalysisSegments.vue'
import MemberAnalysisAlert from './components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from './components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from './components/MemberAnalysisLoading.vue'
import {
  finiteOrNull,
  scatterDomain,
  scatterPosition,
  scatterWinRateDomain,
  winRateClass
} from './visualization'
import {
  boundedScatterRange,
  formatScatterViewportTick,
  groupExactScatterValues,
  panScatterViewport,
  scaleScatterViewport,
  selectedScatterViewport,
  type ScatterViewport
} from './scatter-viewport'
import {
  filterMatchByMinimumGames,
  filterSummaryByMinimumGames,
  normalizeSummaryMinimumGames
} from './scatter-summary-filter'
import { scatterZeroLabels, scatterZeroReferenceAxes } from './scatter-reference-lines'
import { layoutNearbyScatterLabels } from './scatter-label-layout'
import { scatterAxisTickPolicy, scatterAutomaticTickText } from './scatter-axis-ticks'
import { compactScatterYAxis } from './scatter-y-axis-display'
import { patchScatterRows } from './scatter-patch'
import { downloadScatterPng } from './scatter-image-export'
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
// Native mounting waits for the real plot box; SSR retains its static chart evidence.
const geometryReady = ref(typeof window === 'undefined')
const canvasHeight = ref(340)
const canvasWidth = ref(900)
const drawingHeight = ref(340)
const fitSidebar = ref<HTMLElement | null>(null)
const fitBodyHeight = ref(200)
const plotHeight = computed(() => Math.max(80, drawingHeight.value - 100))
const plotWidth = computed(() => Math.max(248, canvasWidth.value - 112))
const workspaceHeight = ref<number | null>(null)
const chartRegion = ref<HTMLElement | null>(null)
const chartSvg = ref<SVGSVGElement | null>(null)
const exportingImage = ref(false)
const exportImageFailed = ref(false)
const bottomRegion = ref<HTMLElement | null>(null)
const exactHeight = ref(160)
const shortFallback = ref(false)
let layoutObserver: ResizeObserver | undefined
let layoutMutations: MutationObserver | undefined
let layoutFrame = 0
let collapsedBudget: { key: string; available: number } | undefined
function measureLayout() {
  const root = scatterRoot.value
  if (!props.active || !root?.clientHeight) return
  // The active tab's flex chain supplies this height in the same layout pass
  // as the animated header. No JS height chasing or transient outer overflow.
  workspaceHeight.value = root.clientHeight
  const style = getComputedStyle(root)
  const gap = parseFloat(style.rowGap) || 12
  const toolbar = root.querySelector<HTMLElement>('.controls')
  const members = root.querySelector<HTMLElement>('.member-controls')
  const filters = root.querySelector<HTMLElement>('.scatter-filter-panel')
  const filterHeight = filters?.offsetHeight || 0
  const filterStatuses = [...root.querySelectorAll<HTMLElement>('.scatter-filter-status')]
  const available =
    workspaceHeight.value -
    (parseFloat(style.paddingTop) || 0) -
    (parseFloat(style.paddingBottom) || 0) -
    (toolbar?.offsetHeight || 0) -
    (members?.offsetHeight || 0) -
    filterHeight -
    filterStatuses.reduce((sum, status) => sum + status.offsetHeight, 0) -
    gap * (2 + Number(Boolean(members)) + Number(filterHeight > 0) + filterStatuses.length)
  const heading = bottomRegion.value?.querySelector<HTMLElement>('.scatter-values-heading')
  const header = bottomRegion.value?.querySelector<HTMLElement>('.n-data-table-thead')
  const row = bottomRegion.value?.querySelector<HTMLElement>('.n-data-table-tbody > tr')
  const pager = bottomRegion.value?.querySelector<HTMLElement>('.n-data-table__pagination')
  const headerHeight = header?.offsetHeight || 0
  const rowHeight = row?.offsetHeight || 0
  const pagerHeight = pager?.offsetHeight || 0
  const hasMeasuredRows = headerHeight > 0 && rowHeight > 0
  const tableReady = hasMeasuredRows && (tableRows.value.length <= 25 || pagerHeight > 0)
  const minimum = hasMeasuredRows
    ? Math.ceil(
        headerHeight +
          rowHeight +
          (pager ? pager.offsetHeight + (parseFloat(getComputedStyle(pager).marginTop) || 0) : 0) +
          4
      )
    : 140
  const headingHeight = heading?.offsetHeight || 32
  const minimumVisual = window.innerWidth <= 760 ? 320 : 180
  const key = [
    window.innerWidth,
    window.innerHeight,
    toolbar?.offsetHeight,
    members?.offsetHeight,
    filterHeight,
    filterStatuses.map((status) => status.offsetHeight).join(',')
  ].join('|')
  const advanced = root
    .closest('.member-analysis-page')
    ?.querySelector<HTMLElement>('#member-analysis-advanced-filters')
  const advancedStyle = advanced ? getComputedStyle(advanced) : null
  const advancedVisible = advancedStyle && advancedStyle.display !== 'none'
  if (!collapsedBudget || collapsedBudget.key !== key) {
    // Also support entering this tab while the shared header is already open.
    const filter = advanced?.closest<HTMLElement>('.member-analysis-filters')
    const expansion = advancedVisible
      ? advanced!.getBoundingClientRect().height +
        (parseFloat(advancedStyle.marginTop) || 0) +
        (filter ? parseFloat(getComputedStyle(filter).rowGap) || 0 : 0)
      : 0
    collapsedBudget = { key, available: available + expansion }
  }
  if (!advancedVisible) collapsedBudget.available = available
  const budget = scatterLayoutBudget(
    available,
    collapsedBudget.available,
    minimum,
    headingHeight,
    minimumVisual
  )
  canvasHeight.value = budget.visual
  exactHeight.value = budget.table
  shortFallback.value = budget.fallback
  drawingHeight.value = chartRegion.value?.clientHeight || canvasHeight.value
  const sidebar = fitSidebar.value
  fitBodyHeight.value = Math.max(
    48,
    (sidebar?.clientHeight || canvasHeight.value) -
      (sidebar?.querySelector<HTMLElement>('.scatter-fit-heading')?.offsetHeight || 32)
  )
  canvasWidth.value = Math.max(360, Math.round(chartRegion.value?.clientWidth || root.clientWidth))
  if (!geometryReady.value && (!tableRows.value.length || tableReady)) {
    // Nonempty tables must supply their real header/row budget before the dense
    // SVG is first created. Observers retry when virtual rows mount; empty tables
    // cannot supply a row and must not wait for one. Warm plots stay mounted.
    void nextTick(() => {
      if (!props.active || !chartRegion.value?.clientHeight) return
      if (
        tableRows.value.length &&
        (!header?.isConnected ||
          !row?.isConnected ||
          header.offsetHeight !== headerHeight ||
          row.offsetHeight !== rowHeight ||
          (tableRows.value.length > 25 &&
            (!pager?.isConnected || pager.offsetHeight !== pagerHeight)))
      ) {
        queueLayout()
        return
      }
      drawingHeight.value = chartRegion.value.clientHeight
      canvasWidth.value = Math.max(360, Math.round(chartRegion.value.clientWidth))
      geometryReady.value = true
    })
  }
}
function queueLayout() {
  if (!props.active || typeof requestAnimationFrame === 'undefined' || layoutFrame) return
  layoutFrame = requestAnimationFrame(() => {
    layoutFrame = 0
    measureLayout()
  })
}
function connectLayout() {
  if (!props.active) return
  const root = scatterRoot.value
  const scroller = root?.closest<HTMLElement>('.member-analysis-scroll')
  if (!root || !scroller) return
  if (typeof ResizeObserver !== 'undefined') {
    layoutObserver = new ResizeObserver(queueLayout)
    if (chartRegion.value) layoutObserver.observe(chartRegion.value)
    for (let current: HTMLElement | null = root; current; current = current.parentElement) {
      layoutObserver.observe(current)
      if (current === scroller) break
    }
  }
  if (typeof MutationObserver !== 'undefined') {
    layoutMutations = new MutationObserver(queueLayout)
    layoutMutations.observe(root, { childList: true, subtree: true, characterData: true })
  }
  queueLayout()
}
function disconnectLayout() {
  layoutObserver?.disconnect()
  layoutMutations?.disconnect()
  if (layoutFrame) cancelAnimationFrame(layoutFrame)
  layoutFrame = 0
}
onMounted(connectLayout)
watch(
  () => props.active,
  (active) => {
    disconnectLayout()
    if (active) connectLayout()
  },
  { flush: 'post' }
)
onBeforeUnmount(disconnectLayout)
const { roles, games } = useMemberAnalysisData()
const store = useMemberAnalysisStore()
const filterExpanded = ref(false)
const filterFieldsId = useId()
const filterToggle = ref<InstanceType<typeof NButton> | null>(null)
// Prototype (2026-12-17): short windows keep the plot on the first screen at 840×600.
const shortWindow = useMediaQuery('(max-height: 720px)')
const axisInline = useMediaQuery('(min-width: 1180px)')
const axisInPanel = computed(() => shortWindow.value && !axisInline.value)
const settingsOpen = ref(false)
const settingsId = useId()
const axisSlotId = useId()
const settingsPanel = ref<HTMLElement | null>(null)
const settingsButton = ref<InstanceType<typeof NButton> | null>(null)
function openSettings() {
  settingsOpen.value = true
  void nextTick(() =>
    settingsPanel.value
      ?.querySelector<HTMLElement>('[role="tab"][tabindex="0"], input, button')
      ?.focus({ preventScroll: true })
  )
}
function closeSettings() {
  if (!settingsOpen.value) return
  const hadFocus = settingsPanel.value?.contains(document.activeElement)
  settingsOpen.value = false
  if (hadFocus)
    (settingsButton.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })
}
function onSettingsEscape(event: KeyboardEvent) {
  if (!shortWindow.value || !settingsOpen.value) return
  // A dropdown open inside the panel closes first.
  if (document.querySelector('.v-binder-follower-content .n-base-select-menu')) return
  event.stopPropagation()
  closeSettings()
}
onClickOutside(settingsPanel, () => shortWindow.value && closeSettings(), {
  ignore: [settingsButton, '.v-binder-follower-container', '.n-popover']
})
watch(shortWindow, () => (settingsOpen.value = false))
// The match filter fields open under the toolbar; the panel steps aside for them.
watch(filterExpanded, (open) => {
  if (open && shortWindow.value) settingsOpen.value = false
})
const clearScatterFilters = () => {
  store.scatterViewState.filters = defaultScatterFilters()
  filterToggle.value?.$el.focus()
}
const {
  enabled: additionalFilters,
  selection: scatterSelection,
  loading: filterLoading,
  failed: filterFailed,
  retry: retryScatterFilters
} = useScatterPopulation(
  games,
  computed(() => props.active)
)
const league = useLeagueClientStore()
const championKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9\p{L}]/gu, '')
const championIds = computed(() => {
  const ids = new Map(
    Object.values(league.gameData.champions).map(({ id }) => [String(id), id] as const)
  )
  for (const [, champion] of modernChampionEntries(league.gameData.champions)) {
    ids.set(championKey(champion.alias), champion.id)
    ids.set(championKey(champion.name), champion.id)
  }
  return ids
})
const championLabel = (value: string) => {
  const id = championIds.value.get(championKey(value))
  return id === undefined ? value : league.gameData.championName(id)
}
const { matchMode, perMember, xMetric, yMetric, roleFilter } = toRefs(store.scatterViewState)
const patchMode = computed(() => !matchMode.value && store.scatterViewState.patchMode)
const scatterMode = computed({
  get: () => (matchMode.value ? 'match' : patchMode.value ? 'patch' : 'member'),
  set: (mode: string) => {
    store.scatterViewState.patchMode = mode === 'patch'
    matchMode.value = mode === 'match'
  }
})
const modeOptions = computed(() => [
  { label: uiText('scatterMemberMode'), value: 'member' },
  { label: uiText('scatterMatchMode'), value: 'match' },
  { label: uiText('scatterPatchMode'), value: 'patch' }
])
function selectScatterMode(value: string | number) {
  if (modeOptions.value.some((option) => option.value === value)) scatterMode.value = String(value)
}
function selectRoleFilter(value: string | number) {
  if (roleOptions.value.some((option) => option.value === value)) roleFilter.value = String(value)
}
const minimumLabel = computed(() =>
  uiText(patchMode.value ? 'scatterPatchMinimum' : 'scatterMinimum')
)
const patchLabel = (patch: string) => patch || uiText('scatterUnknownPatch')
// Every metric about a member (design-spec §5 指标下拉); the chosen lane greys out the
// lane-dependent ones.
const metricKeys = scatterMetricKeys
type Metric = ScatterMetric
const scatterLane = computed(() =>
  roleFilter.value !== 'ALL' ? roleFilter.value : store.filters.matchRole
)
const laneDisabledMetrics = computed(() =>
  metricKeys.filter((id) => metricLaneDisabled(metricById(id)!, scatterLane.value, 'member'))
)
/** Yes/no in one match: 每场散点 fits these as outcomes. */
const isBinary = (key: Metric) => scatterBinaryMetrics.has(key)
/** Per match, these read as a count or a 1/0 outcome under their own per-match names. */
const readsAsCount = (key: Metric) =>
  isSignalMetric(key) || (binaryPerformanceMetrics as readonly string[]).includes(key)
const binaryEventLabel = (key: 'fbRate' | 'ftRate') =>
  uiText(key === 'fbRate' ? 'scatterFirstBloodParticipation' : 'scatterFirstTurretParticipation')
/** Per match a ping metric is a count, named without 场均. */
const signalCountLabel = (key: SignalMetric) =>
  key === 'pingsPG' ? uiText('scatterMatchPings') : uiText(`signalType_${key}`)
const label = (key: Metric) => {
  if (matchMode.value && isSignalMetric(key)) return signalCountLabel(key)
  if (matchMode.value && key === 'winRate') return uiText('scatterMatchWinBinary')
  if (matchMode.value && (key === 'fbRate' || key === 'ftRate'))
    return uiText('scatterMatchEventBinary', { event: binaryEventLabel(key) })
  return metricName(key)
}
// The axis title is the metric's name without a unit: the unit is in the metric's i (§4.7).
const axisLabel = label
watch(matchMode, (enabled) => {
  if (enabled && isBinary(xMetric.value) && !isBinary(yMetric.value)) {
    const binary = xMetric.value
    xMetric.value = yMetric.value
    yMetric.value = binary
  }
})
watch(xMetric, (value) => {
  if (matchMode.value && isBinary(value) && !isBinary(yMetric.value)) {
    xMetric.value = yMetric.value
    yMetric.value = value
    return
  }
  if (yMetric.value === value)
    yMetric.value = metricKeys.find((candidate) => candidate !== value) ?? 'winRate'
})
watch(yMetric, (value) => {
  if (xMetric.value === value)
    xMetric.value = metricKeys.find((candidate) => candidate !== value) ?? 'damageConversion'
})
// An axis chosen before the metric catalog keeps its metric under the catalog's id.
watch(
  [xMetric, yMetric],
  ([x, y]) => {
    const nextX = scatterAxisMetric(x, 'damageConversion')
    const nextY = scatterAxisMetric(y, 'winRate')
    if (nextX !== x) xMetric.value = nextX
    if (nextY !== y) yMetric.value = nextY
  },
  { immediate: true, flush: 'sync' }
)
const roleOptions = computed(() => [
  { label: uiText('versionTrendAllRoles'), value: 'ALL' },
  ...(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const).map((value) => ({
    label: analysisRoleName(value),
    value
  }))
])
const filterMembers = computed(() =>
  (store.settings?.members ?? []).map((member, index) => ({
    value: `member-slot-${index + 1}`,
    label: `${member.gameName}#${member.tagLine}`
  }))
)
const filterChampions = computed(() =>
  [
    ...new Set(
      games.value.flatMap((game) =>
        game.players
          .filter(
            (row) =>
              (roleFilter.value === 'ALL' || row.role === roleFilter.value) &&
              (store.filters.participant === 'all' || row.player === store.filters.participant)
          )
          .map((row) => row.champion)
      )
    )
  ]
    .sort()
    .map((value) => ({ value, label: championLabel(value) }))
)
const selectedGames = computed(() => {
  const input = scatterSelection.value.games
  if (store.scatterViewState.filters.completeness !== 'metric-known') return input
  return input
    .map((game) => ({
      ...game,
      players: game.players.filter((row) => {
        const values = matchScatterRow(game, row, [xMetric.value, yMetric.value])
        return (
          finiteOrNull(values[xMetric.value]) !== null &&
          finiteOrNull(values[yMetric.value]) !== null
        )
      })
    }))
    .filter((game) => game.players.length)
})
const selectedRoles = computed(() =>
  additionalFilters.value
    ? aggregateRoles(selectedGames.value, store.filters.matchRole, store.filters.participant)
    : roles.value
)
const filteredRoles = computed(() =>
  roleFilter.value === 'ALL'
    ? selectedRoles.value
    : selectedRoles.value.filter((row) => row.role === roleFilter.value)
)
const nativeSummaryMetrics = (
  player: string,
  role: string
): Record<NativeMetric, number | null> => {
  const input = selectedGames.value.filter((game) =>
    game.players.some((row) => row.player === player && row.role === role)
  )
  return Object.fromEntries(
    nativeMetricKeys.map((key) => [key, aggregateNativeMetric(input, key, player, role).value])
  ) as Record<NativeMetric, number | null>
}
// Jungle, whole-team and event values over the member's matches in that role.
const addedSummaryMetrics = (player: string, role: string, row: object) =>
  Object.fromEntries(
    [xMetric.value, yMetric.value]
      .filter((key) => isAddedScatterMetric(key) && !(key in row))
      .map((key) => [
        key,
        memberMetricValue(selectedGames.value, player, role as RoleAggregate['role'], key)
      ])
  ) as Record<string, number | null>
const signalSummaryGroups = computed(() =>
  groupSignalPlayers(selectedGames.value, (row) => memberRoleSignalKey(row.player, row.role))
)
const liveRoleObservations = computed(() =>
  matchMode.value
    ? matchScatterRows(
        selectedGames.value,
        roleFilter.value,
        store.filters.participant,
        store.filters.champion,
        [xMetric.value, yMetric.value]
      ).filter((row) => store.filters.matchRole === 'all' || row.role === store.filters.matchRole)
    : patchMode.value
      ? patchScatterRows(
          selectedGames.value,
          roleFilter.value === 'ALL'
            ? store.filters.matchRole === 'all'
              ? 'ALL'
              : store.filters.matchRole
            : roleFilter.value,
          store.filters.participant,
          xMetric.value,
          yMetric.value
        ).filter((row) => store.filters.matchRole === 'all' || row.role === store.filters.matchRole)
      : filteredRoles.value.map((row) => ({
          ...addedSummaryMetrics(row.player, row.role, row),
          ...row,
          ...nativeSummaryMetrics(row.player, row.role),
          ...signalMeans(
            summarizeSignals(
              signalSummaryGroups.value.get(memberRoleSignalKey(row.player, row.role)) ?? []
            )
          ),
          deaths: null,
          gameId: null,
          date: '',
          champion: '',
          result: ''
        }))
)
// A hidden, lazily retained pane keeps its last render, but does not evaluate new
// publications. Reactivation reads the latest live result in the same update.
const isPatchObservation = (
  row: (typeof liveRoleObservations.value)[number]
): row is ReturnType<typeof patchScatterRows>[number] => 'patch' in row
let displayedObservations: typeof liveRoleObservations.value = []
const roleObservations = computed(() => {
  if (props.active) displayedObservations = liveRoleObservations.value
  return displayedObservations
})
const summaryMinimumGames = computed({
  get: () => store.scatterViewState.minimumGames,
  set: (value: number) => {
    store.scatterViewState.minimumGames = value
  }
})
const matchMinimumSample = computed(() =>
  filterMatchByMinimumGames<(typeof roleObservations.value)[number]>(
    roleObservations.value,
    summaryMinimumGames.value
  )
)
const summarySample = computed(() =>
  matchMode.value
    ? matchMinimumSample.value
    : filterSummaryByMinimumGames<(typeof roleObservations.value)[number]>(
        roleObservations.value,
        summaryMinimumGames.value
      )
)
const hiddenMembers = computed(
  () => store.scatterViewState.hiddenMembersByRole[roleFilter.value] ?? []
)
const liveMembers = computed(() => {
  const configured = store.settings?.members.map((m) => `${m.gameName}#${m.tagLine}`) ?? []
  const other = [
    ...new Set((store.overview?.games ?? []).flatMap((g) => g.players.map((p) => p.player)))
  ]
    .filter((p) => !configured.includes(p))
    .sort()
  return [...configured, ...other]
})
let displayedMembers: string[] = []
const allMembers = computed(() => {
  if (props.active) displayedMembers = liveMembers.value
  return displayedMembers
})
const roleMembers = computed(() =>
  allMembers.value.filter((player) => roleObservations.value.some((row) => row.player === player))
)
const matchColor = (color: string) => themeMemberColor(color, 'var(--scatter-match-neutral)')
const memberStyle = (player: string) => {
  const style = scatterMemberStyle(allMembers.value.indexOf(player))
  return matchMode.value || patchMode.value ? { ...style, color: matchColor(style.color) } : style
}
const memberColor = (player: string) => memberStyle(player).color
const pointMembers = (rows: { player: string }[]) =>
  [...new Set(rows.map((row) => row.player))].sort(
    (a, b) => allMembers.value.indexOf(a) - allMembers.value.indexOf(b)
  )
function setMemberVisible(player: string, visible: boolean) {
  store.scatterViewState.hiddenMembersByRole[roleFilter.value] = visible
    ? hiddenMembers.value.filter((p) => p !== player)
    : [...new Set([...hiddenMembers.value, player])]
}
const observations = computed(() =>
  matchMode.value
    ? summarySample.value.visible.filter((row) => !hiddenMembers.value.includes(row.player))
    : summarySample.value.visible
)
const comparableRoles = computed(() =>
  observations.value.filter(
    (row) => finiteOrNull(row[xMetric.value]) !== null && finiteOrNull(row[yMetric.value]) !== null
  )
)
const xDomain = computed(() =>
  xMetric.value === 'winRate'
    ? scatterWinRateDomain(comparableRoles.value.map((x) => x.winRate))
    : scatterDomain(comparableRoles.value.map((x) => x[xMetric.value]))
)
const binaryOutcome = computed(() => matchMode.value && isBinary(yMetric.value))
const yDomain = computed(() =>
  binaryOutcome.value
    ? { min: 0, max: 1 }
    : yMetric.value === 'winRate'
      ? scatterWinRateDomain(comparableRoles.value.map((x) => x.winRate))
      : scatterDomain(comparableRoles.value.map((x) => x[yMetric.value]))
)
const viewport = ref<ScatterViewport | null>(null)
const zoomSelecting = ref(false)
const zoomDrag = ref<{
  pointer: number
  start: { x: number; y: number }
  end: { x: number; y: number }
  clientX: number
  clientY: number
} | null>(null)
let zoomCapture: { svg: SVGSVGElement; pointer: number } | null = null
const fullViewport = computed(() => ({ x: xDomain.value, y: yDomain.value }))
const visibleViewport = computed(() =>
  !matchMode.value && viewport.value ? viewport.value : fullViewport.value
)
const zoomed = computed(() => !matchMode.value && viewport.value !== null)
const winRateReferenceY = computed(() => {
  if (matchMode.value || yMetric.value !== 'winRate') return null
  const domain = visibleViewport.value.y
  return domain.min <= 0.5 && domain.max >= 0.5
    ? scatterPosition(0.5, domain, 35, plotHeight.value, true)
    : null
})
const zeroReferenceAxes = computed(() =>
  scatterZeroReferenceAxes(xMetric.value, yMetric.value, visibleViewport.value)
)
const zeroReferenceX = computed(() =>
  zeroReferenceAxes.value.x
    ? scatterPosition(0, visibleViewport.value.x, 82, plotWidth.value)
    : null
)
const zeroReferenceY = computed(() =>
  zeroReferenceAxes.value.y
    ? scatterPosition(0, visibleViewport.value.y, 35, plotHeight.value, true)
    : null
)
const zeroLabels = computed(() =>
  scatterZeroLabels(zeroReferenceX.value, zeroReferenceY.value, winRateReferenceY.value, {
    left: 82,
    top: 35,
    width: plotWidth.value,
    height: plotHeight.value
  })
)
function cancelZoomDrag() {
  const capture = zoomCapture
  zoomCapture = null
  zoomDrag.value = null
  if (capture?.svg.hasPointerCapture(capture.pointer))
    capture.svg.releasePointerCapture(capture.pointer)
}
function resetZoom() {
  viewport.value = null
  zoomSelecting.value = false
  cancelZoomDrag()
}
function applyViewport(next: ScatterViewport) {
  if (matchMode.value) return
  if (!(next.x.max > next.x.min) || !(next.y.max > next.y.min)) return
  const full = fullViewport.value
  const bounded = { x: boundedScatterRange(next.x, full.x), y: boundedScatterRange(next.y, full.y) }
  viewport.value =
    bounded.x.min === full.x.min &&
    bounded.x.max === full.x.max &&
    bounded.y.min === full.y.min &&
    bounded.y.max === full.y.max
      ? null
      : bounded
}
function changeZoom(factor: number) {
  applyViewport(scaleScatterViewport(visibleViewport.value, fullViewport.value, factor))
}
function zoomKeydown(event: KeyboardEvent) {
  if (matchMode.value || event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === 'Escape') {
    zoomSelecting.value = false
    cancelZoomDrag()
  } else if (event.key === '+' || event.key === '=') changeZoom(0.5)
  else if (event.key === '-') changeZoom(2)
  else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
    applyViewport(
      panScatterViewport(
        visibleViewport.value,
        fullViewport.value,
        event.key === 'ArrowLeft' ? -0.2 : event.key === 'ArrowRight' ? 0.2 : 0,
        event.key === 'ArrowDown' ? -0.2 : event.key === 'ArrowUp' ? 0.2 : 0
      )
    )
  } else return
  event.preventDefault()
}
function zoomPosition(event: PointerEvent) {
  const svg = event.currentTarget as SVGSVGElement
  const matrix = svg.getScreenCTM()
  if (!matrix) return null
  const point = svg.createSVGPoint()
  point.x = event.clientX
  point.y = event.clientY
  const local = point.matrixTransform(matrix.inverse())
  return { x: (local.x - 82) / plotWidth.value, y: (local.y - 35) / plotHeight.value }
}
const boundZoomPoint = (point: { x: number; y: number }) => ({
  x: Math.max(0, Math.min(1, point.x)),
  y: Math.max(0, Math.min(1, point.y))
})
function startZoomDrag(event: PointerEvent) {
  if (
    matchMode.value ||
    !zoomSelecting.value ||
    !event.isPrimary ||
    event.button !== 0 ||
    (event.target as Element).closest('.point')
  )
    return
  const point = zoomPosition(event)
  if (!point || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1) return
  chartRegion.value
    ?.querySelector<HTMLButtonElement>('.scatter-zoom-controls button')
    ?.focus({ preventScroll: true })
  cancelZoomDrag()
  zoomDrag.value = {
    pointer: event.pointerId,
    start: point,
    end: point,
    clientX: event.clientX,
    clientY: event.clientY
  }
  const svg = event.currentTarget as SVGSVGElement
  zoomCapture = { svg, pointer: event.pointerId }
  svg.setPointerCapture(event.pointerId)
  event.preventDefault()
}
function moveZoomDrag(event: PointerEvent) {
  if (!zoomDrag.value || zoomDrag.value.pointer !== event.pointerId) return
  const point = zoomPosition(event)
  if (point) zoomDrag.value = { ...zoomDrag.value, end: boundZoomPoint(point) }
}
function finishZoomDrag(event: PointerEvent) {
  const drag = zoomDrag.value
  if (!drag || drag.pointer !== event.pointerId) return
  const point = zoomPosition(event)
  if (
    point &&
    Math.abs(event.clientX - drag.clientX) >= 8 &&
    Math.abs(event.clientY - drag.clientY) >= 8
  ) {
    applyViewport(selectedScatterViewport(visibleViewport.value, drag.start, boundZoomPoint(point)))
    zoomSelecting.value = false
  }
  cancelZoomDrag()
}
watch([observations, xMetric, yMetric, roleFilter, scatterMode, summaryMinimumGames], resetZoom)
watch(zoomSelecting, (active) => {
  if (!active) cancelZoomDrag()
})
watch(
  () => props.active,
  (active) => {
    if (!active) {
      zoomSelecting.value = false
      cancelZoomDrag()
    }
  }
)
onMounted(() => window.addEventListener('blur', cancelZoomDrag))
onBeforeUnmount(() => {
  window.removeEventListener('blur', cancelZoomDrag)
  cancelZoomDrag()
})
const points = computed(() => {
  const positioned = comparableRoles.value.map((row, copyIndex) => ({
    ...row,
    copyIndex,
    x: scatterPosition(row[xMetric.value], xDomain.value, 82, plotWidth.value),
    y: scatterPosition(row[yMetric.value], yDomain.value, 35, plotHeight.value, true)
  }))
  return positioned
})
const matchCount = computed(() => new Set(comparableRoles.value.map((row) => row.gameId)).size)
const models = computed(() =>
  matchMode.value
    ? regressScatterGroups(
        observations.value.map((row) => ({
          player: row.player,
          x: finiteOrNull(row[xMetric.value]) ?? NaN,
          y: finiteOrNull(row[yMetric.value]) ?? NaN
        })),
        perMember.value,
        binaryOutcome.value
      ).map((model) => ({
        ...model,
        color:
          model.player === null ? matchColor('var(--la-color-link)') : memberColor(model.player),
        dash: model.player === null ? '' : memberStyle(model.player).dash
      }))
    : []
)
const modelPaths = computed(() =>
  models.value.flatMap((model) => {
    const f = model.logistic?.status === 'available' ? model.logistic : model.linear
    if (!f) return []
    const path = Array.from({ length: 81 }, (_, i) => {
      const x = f.minX + ((f.maxX - f.minX) * i) / 80
      const y = 'predict' in f ? f.predict(x) : f.intercept + f.slope * x
      return `${i === 0 ? 'M' : 'L'} ${scatterPosition(x, xDomain.value, 82, plotWidth.value)} ${scatterPosition(y, yDomain.value, 35, plotHeight.value, true)}`
    }).join(' ')
    return [{ player: model.player, color: model.color, dash: model.dash, path }]
  })
)
const pointGroups = computed(() =>
  matchMode.value
    ? groupScatterPoints(points.value)
    : groupExactScatterValues(
        points.value,
        (row) => Number(row[xMetric.value]),
        (row) => Number(row[yMetric.value])
      ).map((group) => ({
        x: scatterPosition(group.valueX, visibleViewport.value.x, 82, plotWidth.value),
        y: scatterPosition(group.valueY, visibleViewport.value.y, 35, plotHeight.value, true),
        rows: group.rows
      }))
)
const groupVisible = (group: { x: number; y: number }) =>
  matchMode.value ||
  (group.x >= 82 - 1e-6 &&
    group.x <= 82 + plotWidth.value + 1e-6 &&
    group.y >= 35 - 1e-6 &&
    group.y <= 35 + plotHeight.value + 1e-6)
const singleMatchPoint = (group: { rows: unknown[] }) => matchMode.value && group.rows.length === 1
const selectedIndex = ref<number | null>(null)
const hoveredPoint = ref<number | null>(null)
const focusedPoint = ref<number | null>(null)
function eventPoint(event: Event) {
  const target = event.target as Element | null
  const value = target?.closest?.('[data-scatter-point]')?.getAttribute('data-scatter-point')
  return value === null || value === undefined ? null : Number(value)
}
function showPointerLabel(event: Event) {
  if (matchMode.value) hoveredPoint.value = eventPoint(event)
}
function showFocusLabel(event: Event) {
  if (matchMode.value) focusedPoint.value = eventPoint(event)
}
const scatterRoot = ref<HTMLElement | null>(null)
function selectPoint(index: number) {
  selectedIndex.value = selectedIndex.value === index ? null : index
}
const selectedGroup = computed(() =>
  selectedIndex.value === null ? null : pointGroups.value[selectedIndex.value]
)
const readyPointGroups = computed(() => (geometryReady.value ? pointGroups.value : null))
const pointKeys = computed(() => {
  const groups = readyPointGroups.value ?? []
  const identities = groups.map((group) => {
    const row = group.rows[0]
    if (patchMode.value && group.rows.length === 1 && isPatchObservation(row))
      return `patch:${JSON.stringify([row.player, row.role, row.patch])}`
    return matchMode.value &&
      group.rows.length === 1 &&
      Number.isSafeInteger(row.gameId) &&
      row.gameId! > 0 &&
      row.player &&
      row.role
      ? `match:${JSON.stringify([row.gameId, row.player, row.role])}`
      : null
  })
  const counts = new Map<string, number>()
  for (const identity of identities)
    if (identity !== null) counts.set(identity, (counts.get(identity) ?? 0) + 1)
  // Ambiguous/invalid identities and aggregate points retain their original
  // positional keys. A real match identity is never shared by two VNodes.
  return identities.map((identity, index) =>
    identity !== null && counts.get(identity) === 1 ? identity : index
  )
})
watch(readyPointGroups, (groups, previous) => {
  if (!groups || selectedIndex.value === null) return
  const oldGroup = previous?.[selectedIndex.value]
  const identity = (row: (typeof points.value)[number]) =>
    JSON.stringify([row.player, row.role, row.gameId, isPatchObservation(row) ? row.patch : null])
  const keys = oldGroup?.rows.map(identity) ?? []
  const counts = new Map<string, number>()
  for (const group of groups)
    for (const row of group.rows) {
      const key = identity(row)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  const candidates = groups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => {
      const current = new Set(group.rows.map(identity))
      return keys.length > 0 && keys.every((key) => counts.get(key) === 1 && current.has(key))
    })
  if (candidates.length === 1) {
    selectedIndex.value = candidates[0].index
    return
  }
  selectedIndex.value = null
})
const labelAnchor = (x: number, index: number) =>
  x > canvasWidth.value * 0.77
    ? 'end'
    : x < canvasWidth.value * 0.28
      ? 'start'
      : index % 2
        ? 'start'
        : 'end'
const labelX = (x: number, index: number) => x + (labelAnchor(x, index) === 'start' ? 12 : -12)
// Copy depends on records/metrics, not pixel positions. Its value cache is rebuilt
// per publication/filter/metric evaluation, never retained across datasets.
const pointCopies = computed(() => {
  const values = new Map<string, Map<unknown, string>>()
  const negativeZero = Symbol()
  // The metric's own format (signed differences included); per-match counts read whole.
  const formatted = (value: unknown, format: { metric: Metric; count: boolean }) => {
    const id = `${format.metric}|${format.count}`
    let cache = values.get(id)
    if (!cache) values.set(id, (cache = new Map()))
    const key = Object.is(value, -0) ? negativeZero : value
    if (!cache.has(key))
      cache.set(
        key,
        format.count ? formatMetric(value, 'int') : formatMetricValue(format.metric, value)
      )
    return cache.get(key)!
  }
  const x = xMetric.value
  const y = yMetric.value
  const xLabel = label(x)
  const yLabel = label(y)
  const xFormat = { metric: x, count: matchMode.value && isSignalMetric(x) }
  const yFormat = { metric: y, count: matchMode.value && isSignalMetric(y) }
  const titleXFormat = { metric: x, count: matchMode.value && readsAsCount(x) }
  const titleYFormat = { metric: y, count: matchMode.value && readsAsCount(y) }
  return comparableRoles.value.map((row) => {
    const role = analysisRoleName(row.role)
    const patch = isPatchObservation(row) ? patchLabel(row.patch) : null
    const coverage =
      isPatchObservation(row) && !isSignalMetric(x) && !isSignalMetric(y)
        ? uiText('scatterPatchSupport', { total: row.games, x: row.validX, y: row.validY })
        : null
    const pointX = `${xLabel} ${formatted(row[x], titleXFormat)}`
    const pointY = `${yLabel} ${formatted(row[y], titleYFormat)}`
    const values = {
      player: row.player,
      x: `${xLabel} ${formatted(row[x], xFormat)}`,
      y: `${yLabel} ${formatted(row[y], yFormat)}`
    }
    return {
      title: [row.player, role, patch, coverage, pointX, pointY].filter(Boolean).join(' · '),
      aria:
        patch === null
          ? uiText('scatterPointDescription', values)
          : coverage
            ? uiText('scatterPatchPointDescription', { ...values, patch, coverage })
            : uiText('scatterPatchPointWithoutCoverage', { ...values, patch })
    }
  })
})
const pointDescription = (rows: typeof points.value) =>
  rows.map((row) => pointCopies.value[row.copyIndex].title).join('\n')
const pointLabels = computed(() => {
  const identitiesByName = new Map<string, Set<string>>()
  for (const row of observations.value) {
    const name = short(row.player)
    if (!identitiesByName.has(name)) identitiesByName.set(name, new Set())
    identitiesByName.get(name)!.add(row.player)
  }
  if (!matchMode.value) {
    return layoutNearbyScatterLabels(
      pointGroups.value.map((group) => {
        const name = group.rows[0].player
        const duplicate = (identitiesByName.get(short(name))?.size ?? 0) > 1
        return {
          x: group.x,
          y: group.y,
          visible: groupVisible(group),
          text:
            group.rows.length > 1
              ? patchMode.value
                ? uiText('scatterPatchOverlap', { count: group.rows.length })
                : uiText('overlap', { count: group.rows.length })
              : patchMode.value && isPatchObservation(group.rows[0])
                ? `${duplicate ? name : short(name)} · ${patchLabel(group.rows[0].patch)}`
                : duplicate
                  ? name
                  : short(name),
          suffix:
            patchMode.value && group.rows.length === 1 && isPatchObservation(group.rows[0])
              ? ` · ${patchLabel(group.rows[0].patch)}`
              : duplicate && group.rows.length === 1 && name.includes('#')
                ? name.slice(name.indexOf('#'))
                : undefined
        }
      }),
      { left: 82, top: 35, width: plotWidth.value, height: plotHeight.value }
    )
  }
  const placed: {
    x: number
    y: number
    anchor: string
    text: string
    left: number
    right: number
    leader: null
  }[] = []
  for (const [index, group] of pointGroups.value.entries()) {
    if (!groupVisible(group)) {
      placed.push({
        x: group.x,
        y: group.y,
        anchor: 'start',
        text: '',
        left: Infinity,
        right: Infinity,
        leader: null
      })
      continue
    }
    const anchor = labelAnchor(group.x, index)
    const x = labelX(group.x, index)
    const name = group.rows[0].player
    const duplicateName = (identitiesByName.get(short(name))?.size ?? 0) > 1
    const full =
      group.rows.length > 1
        ? matchMode.value
          ? uiText('scatterRecordsOverlap', { count: group.rows.length })
          : uiText('overlap', { count: group.rows.length })
        : duplicateName
          ? name
          : short(name)
    const limit = Math.max(
      4,
      Math.floor(Math.min(220, anchor === 'start' ? canvasWidth.value - 16 - x : x - 30) / 15) - 4
    )
    const characters = Array.from(full)
    const tag =
      duplicateName && group.rows.length === 1 ? Array.from(name.slice(name.indexOf('#'))) : []
    const suffix = tag.slice(0, Math.min(6, Math.floor(limit / 2))).join('')
    const text =
      characters.length > limit
        ? `${characters.slice(0, limit - Array.from(suffix).length - 1).join('')}…${suffix}`
        : full
    const width = Array.from(text).length * 15
    const left = anchor === 'start' ? x : x - width
    const right = anchor === 'start' ? x + width : x
    const baseline = Math.max(20, Math.min(35 + plotHeight.value - 5, group.y - 15))
    let y = baseline
    // Match labels are hidden except on hover/focus; avoid solving collisions
    // for hundreds of invisible labels on every geometry change.
    for (const offset of matchMode.value ? [] : [0, -20, 20, -40, 40, -60, 60, -80, 80]) {
      const candidate = Math.max(20, Math.min(35 + plotHeight.value - 5, baseline + offset))
      if (
        !placed.some(
          (other) => left < other.right && right > other.left && Math.abs(candidate - other.y) < 18
        )
      ) {
        y = candidate
        break
      }
    }
    placed.push({ x, y, anchor, text, left, right, leader: null })
  }
  return placed
})
const activeMatchLabel = computed(() => {
  if (!matchMode.value) return null
  const index = hoveredPoint.value ?? focusedPoint.value
  return index === null ? null : (pointLabels.value[index] ?? null)
})
watch(pointKeys, (keys, previous) => {
  hoveredPoint.value = null
  if (focusedPoint.value === null) return
  const oldKey = previous?.[focusedPoint.value]
  const index = typeof oldKey === 'string' ? keys.indexOf(oldKey) : focusedPoint.value
  // Stable keyed circles keep native focus when records are filtered/reordered;
  // move the shared keyboard label with that same record, not its old index.
  focusedPoint.value = index >= 0 && index < keys.length ? index : null
})
const axisTickPolicy = (axis: 'x' | 'y') => {
  const metric = axis === 'x' ? xMetric.value : yMetric.value
  return scatterAxisTickPolicy(
    metric,
    visibleViewport.value[axis],
    comparableRoles.value.map((row) => row[metric]),
    axis === 'x' ? plotWidth.value : plotHeight.value,
    axis === 'x' ? 40 : 20,
    zoomed.value
  )
}
const xTickPolicy = computed(() => axisTickPolicy('x'))
const yTickPolicy = computed(() => axisTickPolicy('y'))
const xTicks = computed(() =>
  xTickPolicy.value.values.map((value) => ({
    value,
    pos: scatterPosition(value, visibleViewport.value.x, 82, plotWidth.value)
  }))
)
const yTicks = computed(() =>
  yTickPolicy.value.values.map((value) => ({
    value,
    pos: scatterPosition(value, visibleViewport.value.y, 35, plotHeight.value, true)
  }))
)
// Retain the original padded grid, including the breathing room below zero;
// only numeric labels are suppressed. The inserted zero gets its own grid line.
const xGridTicks = computed(() =>
  xTickPolicy.value.gridValues.map((value) => ({
    value,
    pos: scatterPosition(value, visibleViewport.value.x, 82, plotWidth.value)
  }))
)
const yGridTicks = computed(() =>
  yTickPolicy.value.gridValues.map((value) => ({
    value,
    pos: scatterPosition(value, visibleViewport.value.y, 35, plotHeight.value, true)
  }))
)
const unscaledAxisFormat = (v: number, key: Metric, axis: 'x' | 'y') => {
  const fmt = scatterMetricFormat(key)
  const percent = fmt === 'pct'
  // Percentage points are kept as fractions and read ×100 without a % sign.
  const scale = fmt === 'pp' ? 100 : 1
  const range = {
    min: visibleViewport.value[axis].min * scale,
    max: visibleViewport.value[axis].max * scale
  }
  if (zoomed.value) return formatScatterViewportTick(v * scale, range, percent)
  // Both axes share one percentage precision (1 decimal); durations read 分:秒, gold groups digits.
  const original = (value: number) =>
    (matchMode.value && isBinary(key)) || percent
      ? formatDecimal(value * 100, 1, '%')
      : fmt === 'goldDiff' || fmt === 'time' || fmt === 'minutes'
        ? formatAxisTick(value, '', fmt)
        : formatDecimal(value, Math.abs(value) >= 100 ? 0 : fmt === 'pp' ? 1 : 2)
  const policy = axis === 'x' ? xTickPolicy.value : yTickPolicy.value
  return policy.automaticNonnegative
    ? scatterAutomaticTickText(
        v * scale,
        policy.values.map((tick) => tick * scale),
        range,
        percent,
        original
      )
    : original(v * scale)
}
const yAxisTitle = computed(() =>
  binaryOutcome.value
    ? yMetric.value === 'winRate'
      ? uiText('scatterWinProbability')
      : yMetric.value === 'fbRate' || yMetric.value === 'ftRate'
        ? uiText('scatterEventProbability', { event: binaryEventLabel(yMetric.value) })
        : axisLabel(yMetric.value)
    : axisLabel(yMetric.value)
)
const yAxisDisplay = computed(() =>
  compactScatterYAxis({
    metric: yMetric.value,
    binary: isBinary(yMetric.value),
    values: yTicks.value.map((tick) => tick.value),
    original: (value) => unscaledAxisFormat(value, yMetric.value, 'y'),
    percent: scatterMetricFormat(yMetric.value) === 'pct',
    title: yAxisTitle.value,
    height: plotHeight.value
  })
)
// Negative ticks use U+2212 like every displayed value.
const axisFormat = (value: number, metric: Metric, axis: 'x' | 'y') =>
  formatAxisTick(
    value,
    axis === 'y' && yAxisDisplay.value.status === 'compact'
      ? (yAxisDisplay.value.labels.get(value) ?? unscaledAxisFormat(value, metric, axis))
      : unscaledAxisFormat(value, metric, axis)
  )
// Native tick titles keep the tick's real precision, without floating-point noise
// such as 110.00000000000001%.
const exactTick = (value: number) => Number(value.toPrecision(12))
const axisTickTitle = (value: number, metric: Metric) => {
  const fmt = scatterMetricFormat(metric)
  if (fmt === 'pct') return `${exactTick(value * 100)}%`
  if (fmt === 'pp') return String(exactTick(value * 100))
  return String(exactTick(value))
}
const displayValue = (value: unknown, key: Metric) =>
  matchMode.value && readsAsCount(key) ? formatMetric(value, 'int') : formatMetricValue(key, value)
// A win rate in the exact-value table takes the neutral-band colour (design-spec §3.2);
// per-match rows show a single result (1 / 0), not a rate.
const exactValue = (value: unknown, key: Metric) =>
  key === 'winRate' && !matchMode.value
    ? h('span', { class: winRateClass(value) }, displayValue(value, key))
    : displayValue(value, key)
const short = (s: string) => s.split('#')[0]
const roleIcon = {
  TOP: PositionTop,
  JUNGLE: PositionJungle,
  MIDDLE: PositionMiddle,
  BOTTOM: PositionBottom,
  UTILITY: PositionSupport
} as const
const tableRows = computed(() =>
  observations.value.map((row) => ({
    roleKey: row.role,
    gameId: row.gameId,
    date: row.date,
    champion: row.champion,
    result: row.result,
    gameDuration: row.gameDuration,
    player: row.player,
    role: analysisRoleName(row.role),
    games: row.games,
    patch: isPatchObservation(row) ? row.patch : null,
    validX: isPatchObservation(row) && !isSignalMetric(xMetric.value) ? row.validX : null,
    validY: isPatchObservation(row) && !isSignalMetric(yMetric.value) ? row.validY : null,
    x: row[xMetric.value],
    y: row[yMetric.value]
  }))
)
const tableRowKey = (row: Record<string, unknown>) =>
  JSON.stringify([row.player, row.roleKey ?? row.role, row.gameId, row.patch ?? null])
const isSelectedRow = (row: Record<string, unknown>) =>
  selectedGroup.value?.rows.some((point) => tableRowKey(point) === tableRowKey(row)) ?? false
const tableRowClassName = (row: Record<string, unknown>) =>
  isSelectedRow(row) ? 'scatter-selected-row' : ''
const columns = computed<DataTableColumns<Record<string, unknown>>>(() => [
  {
    title: uiText('synergyMember'),
    key: 'player',
    // Member column 168 in every table (design-spec §3.4); x and y take the spare width.
    width: 168,
    render: (row) => String(row.player)
  },
  { title: uiText('tierRole'), key: 'role', width: uiLocale().startsWith('zh') ? 70 : 100 },
  ...(patchMode.value
    ? [
        {
          title: uiText('scatterPatchColumn'),
          key: 'patch',
          width: 110,
          render: (row: Record<string, unknown>) => patchLabel(String(row.patch ?? ''))
        }
      ]
    : []),
  ...(matchMode.value
    ? [
        { title: uiText('synergyDate'), key: 'date', width: 120 },
        {
          title: uiText('tierChampion'),
          key: 'champion',
          width: 120,
          render: (row: Record<string, unknown>) => championLabel(String(row.champion ?? ''))
        },
        { title: uiText('synergyResult'), key: 'result', width: 70 },
        {
          title: label('gameDuration'),
          key: 'gameDuration',
          width: 110,
          align: 'right' as const,
          render: (row: Record<string, unknown>) => formatMetric(row.gameDuration, 'minutes')
        }
      ]
    : [{ title: uiText('scatterExactSample'), key: 'games', width: 80, align: 'right' as const }]),
  {
    title: label(xMetric.value),
    key: 'x',
    minWidth: 180,
    align: 'right',
    render: (r) => exactValue(r.x, xMetric.value)
  },
  {
    title: label(yMetric.value),
    key: 'y',
    minWidth: 230,
    align: 'right',
    render: (r) => exactValue(r.y, yMetric.value)
  }
])
const tableScrollWidth = computed(() =>
  columns.value.reduce((sum, column) => {
    const width = 'width' in column ? column.width : undefined
    const minWidth = 'minWidth' in column ? column.minWidth : undefined
    return sum + (typeof width === 'number' ? width : typeof minWidth === 'number' ? minWidth : 0)
  }, 0)
)

async function exportImage() {
  if (exportingImage.value || filterLoading.value || !props.active || !chartSvg.value) return
  exportingImage.value = true
  exportImageFailed.value = false
  try {
    const metadata = [
      uiText('scatterExportScope', {
        scope: sameTeamScopeLabel(store.effectiveFilters.minimumSameTeam),
        sample:
          store.sampleSize === 'all'
            ? uiText('scatterExportAllGames')
            : uiText('filterRecentGames', { count: store.sampleSize })
      }),
      modeOptions.value.find(({ value }) => value === scatterMode.value)?.label,
      roleOptions.value.find(({ value }) => value === roleFilter.value)?.label,
      chartRegion.value?.querySelector('.scatter-chart-meta')?.textContent?.trim(),
      summaryMinimumGames.value > 0 ? `${minimumLabel.value}: ${summaryMinimumGames.value}` : '',
      zoomed.value ? uiText('scatterZoomed') : '',
      scatterRoot.value?.querySelector('.scatter-filter-summary')?.textContent?.trim()
    ].filter((part): part is string => !!part)
    const plottedMembers = new Set(comparableRoles.value.map(({ player }) => player))
    const legend = Array.from(
      scatterRoot.value?.querySelectorAll<HTMLElement>('[data-scatter-member]') ?? []
    ).flatMap((swatch) => {
      const player = swatch.dataset.scatterMember
      return player && plottedMembers.has(player)
        ? [
            {
              label: `${memberStyle(player).number}. ${player}`,
              color: getComputedStyle(swatch).backgroundColor
            }
          ]
        : []
    })
    await downloadScatterPng(chartSvg.value, {
      title: uiText('shellMetricComparison'),
      metadata,
      legend
    })
  } catch {
    exportImageFailed.value = true
  } finally {
    exportingImage.value = false
  }
}
</script>
<style scoped>
.scatter-filter-status {
  margin: 0;
}
.win-rate-reference {
  pointer-events: none;
}
.win-rate-reference line {
  stroke: var(--ma-muted);
  stroke-width: 1;
  stroke-dasharray: 5 4;
  opacity: 0.75;
}
.win-rate-reference text {
  fill: var(--ma-muted);
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.summary-minimum-control {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.summary-minimum-control label {
  white-space: nowrap;
}
.summary-minimum-control :deep(.n-input-number) {
  width: 104px;
}
.scatter-zoom-controls {
  position: absolute;
  z-index: 1;
  top: 0;
  left: 82px;
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: calc(100% - 190px);
  height: 30px;
  overflow-x: auto;
  white-space: nowrap;
}
.scatter-zoom-controls > * {
  flex-shrink: 0;
}
.scatter-zoom-status {
  color: var(--ma-muted);
  font-size: 12px;
}
.scatter-zoom-help {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.zoom-selecting {
  cursor: crosshair;
  touch-action: none;
}
.scatter-zoom-rectangle {
  fill: color-mix(in srgb, var(--la-color-text-primary) 8%, transparent);
  stroke: var(--la-color-text-primary);
  stroke-width: 1;
  stroke-dasharray: 4 3;
  pointer-events: none;
}
.ma-workspace {
  color-scheme: light;
}
.member-analysis-page .scatter-workspace {
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
.scatter-workspace > .controls,
.scatter-workspace > .member-controls {
  flex: none;
}
/* Only the short-window fallback scrolls; reserve its scrollbar there so the
   usual layout keeps equal left and right margins. */
.scatter-workspace.short-fallback {
  overflow-y: auto;
  scrollbar-gutter: stable;
}
.scatter-bottom {
  flex: none;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.scatter-values-heading {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 32px;
}
.scatter-values-heading h3 {
  flex: none;
  margin: 0;
}
.scatter-visual-region {
  display: flex;
  flex: none;
  min-height: 0;
  min-width: 0;
  gap: 12px;
}
/* Wide enough for the plain-word fit columns (相关系数／解释程度 with their i). */
.scatter-fit-sidebar {
  flex: 0 0 328px;
  max-width: 34%;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-left: 1px solid var(--ma-grid);
  padding-left: 8px;
  box-sizing: border-box;
}
.scatter-fit-heading {
  box-sizing: border-box;
  flex: none;
  min-height: 32px;
  margin: 0;
  padding: 6px 0;
  line-height: 20px;
  color: var(--la-color-text-primary);
}
@media (min-width: 1361px) {
  .scatter-fit-sidebar {
    flex-basis: 348px;
    max-width: 36%;
  }
}
.scatter-fit-body {
  min-height: 0;
  overflow: auto;
  padding-right: 8px;
  overscroll-behavior: contain;
}
@media (max-width: 760px) {
  .scatter-visual-region {
    flex-direction: column;
  }
  .scatter-fit-sidebar {
    flex: 0 0 40%;
    max-width: none;
  }
  .scatter-fit-sidebar {
    border-left: 0;
    border-top: 1px solid var(--ma-grid);
    padding-left: 0;
  }
}
/* Outranks Naive's row hover, so a hovered selected row stays selected. */
.scatter-values :deep(.n-data-table .n-data-table-tr.scatter-selected-row > .n-data-table-td) {
  background: var(--ma-selected);
}
:global([data-theme='dark'] .scatter-workspace) {
  color-scheme: dark;
}
.member-controls,
.member-visibility {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: 14px;
}
.member-controls {
  box-sizing: border-box;
  transform: translateY(7px);
  max-height: 64px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.member-visibility {
  flex: 1 1 0;
  min-width: 0;
  gap: 8px;
  line-height: 1.6;
}
.member-visibility > span {
  display: inline-flex;
  align-items: center;
  line-height: 1.6;
}
.member-visibility :deep(.n-checkbox) {
  display: inline-flex;
  align-items: center;
}
.member-visibility :deep(.n-checkbox__label) {
  display: inline-flex;
  align-items: center;
  line-height: 1.6;
}
.member-visible-name {
  display: inline-block;
  max-width: 80px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.6;
}
.member-swatch {
  display: inline-block;
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  margin-right: 6px;
  border: 1px solid currentColor;
}
.model-summary {
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
}
.model-summary strong {
  font-weight: 500;
}
.match-point circle,
circle.match-point {
  fill: none;
}
.logistic-curve {
  fill: none;
  stroke: var(--la-color-link);
  stroke-width: 2.5;
}
.fit-line {
  fill: none;
  stroke: var(--la-color-link);
  stroke-width: 2;
  stroke-dasharray: 8 5;
}

.controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.controls :deep(.n-select) {
  width: var(--ma-select-metric);
  flex: none;
}
/* Ordinary windows: the wrappers vanish and the row keeps its order (mode, lanes, axes, the rest). */
.scatter-settings,
.scatter-settings__axis-slot,
.scatter-axis {
  display: contents;
}
.scatter-settings__role {
  order: 1;
}
.scatter-axis > * {
  order: 2;
}
.summary-minimum-control {
  order: 3;
}
.scatter-settings-button {
  order: 4;
}
/* Short windows: 「设置」 opens the other controls as a panel over the plot. */
.controls--short {
  position: relative;
}
.scatter-settings--panel {
  position: absolute;
  z-index: 20;
  top: calc(100% + 8px);
  left: 0;
  display: flex;
  box-sizing: border-box;
  width: min(760px, 100%);
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--ma-grid-strong);
  border-radius: var(--ma-radius-control);
  background: var(--la-color-bg-primary);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.28);
}
.scatter-settings--closed {
  display: none;
}
.scatter-settings--panel .scatter-settings__axis-slot:not(:empty),
.scatter-settings--panel .scatter-axis {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.scatter-wrap {
  position: relative;
  /* The header moves this unchanged dense plot without changing its data.
     Cache its paint separately rather than replaying SVG strokes each frame. */
  contain: paint;
  will-change: transform;
  overflow: hidden;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  padding: 0;
}
.scatter-chart-meta {
  position: absolute;
  right: 0;
  top: 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 20px;
  color: var(--ma-muted);
}
.scatter-meta-value {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.scatter-wrap > svg {
  min-width: 360px;
  width: 100%;
  height: 100%;
  display: block;
  margin: 0 auto;
}
/* Chromium can focus the SVG image after a pointer click and draw a native
   full-chart outline. Keyboard indicators remain on individual data points. */
.scatter-wrap > svg:focus {
  outline: none;
}
.grid line {
  stroke: var(--ma-grid);
}
.axes text,
.point text,
.match-hover-label {
  fill: var(--la-color-text-primary);
  font-family: inherit;
  font-variant-numeric: tabular-nums;
}
/* Axis titles, ticks and point labels are secondary chart text (design-spec §3.3): 12. */
.axes .axis-title {
  fill: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
}
.axes .axis-tick {
  fill: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
}
/* A single point's label is a member name: player IDs are 600; an overlap count keeps 500. */
.point .point-label {
  font-size: 12px;
  font-weight: 600;
}
.point .point-label-count {
  font-weight: 500;
}
.match-hover-label {
  font-size: 14px;
  font-weight: 600;
}
.point circle,
circle.point {
  fill: var(--la-card-surface-95);
  stroke: var(--ma-series-2);
  stroke-width: 2;
}
.point .point-symbol {
  fill: var(--la-color-text-primary);
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
}
.point-role-icon {
  color: var(--la-color-text-primary);
  pointer-events: none;
}
.point-label-leader {
  pointer-events: none;
  stroke: var(--ma-muted);
  stroke-width: 1;
  opacity: 0.7;
}
.point-label {
  opacity: 0;
  pointer-events: none;
  paint-order: stroke;
  stroke: var(--la-card-surface-95);
  stroke-width: 3px;
  stroke-linejoin: round;
  transition: opacity 120ms ease;
}
.match-hover-label,
.point.labelled .point-label,
.point:hover .point-label,
.point:focus .point-label {
  opacity: 1;
}
.point:focus {
  outline: none;
}
.point circle.role-JUNGLE {
  stroke: var(--ma-series-1);
  color: var(--ma-series-1);
}
.point circle.role-MIDDLE {
  stroke: var(--ma-series-3);
  color: var(--ma-series-3);
}
.point circle.role-BOTTOM {
  stroke: var(--ma-series-4);
  color: var(--ma-series-4);
}
.point circle.role-UTILITY {
  stroke: var(--ma-series-6);
  color: var(--ma-series-6);
}
.point:focus-visible circle,
.point:hover circle,
circle.point:focus-visible,
circle.point:hover {
  stroke: var(--la-color-link);
  stroke-width: 4;
}
@media (max-width: 940px) {
  .controls {
    display: grid;
    grid-template-columns: 1fr 1fr;
    overflow: visible;
  }
  .controls :deep(.n-select) {
    width: 100%;
  }
  .controls > span {
    display: flex;
  }
  .scatter-wrap > svg {
    min-width: 360px;
  }
}
.controls {
  flex-wrap: wrap;
  gap: 12px;
}
.scatter-wrap {
  padding: 0;
}
@media (max-width: 940px) {
  .controls {
    display: flex;
  }
  /* Same width as every other metric picker; only shrinks when the row is narrower. */
  .controls :deep(.n-select) {
    flex: 0 1 var(--ma-select-metric);
    width: var(--ma-select-metric);
    min-width: 0;
  }
}
@media (max-height: 680px) {
  .scatter-wrap {
    padding: 0;
  }
}
</style>
