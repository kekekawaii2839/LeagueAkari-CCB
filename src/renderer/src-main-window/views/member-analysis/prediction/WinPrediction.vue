<template>
  <section class="ma-panel ma-workspace win-prediction" :aria-label="uiText('predictionPageLabel')">
    <div class="prediction-workbench">
      <section class="prediction-configuration">
        <header class="prediction-section-heading">
          <h3>{{ uiText('predictionConfiguration') }}</h3>
        </header>
        <div class="lineup-inputs" role="group" :aria-label="uiText('predictionLineupLabel')">
          <label v-for="option in roleOptions" :key="option.value">
            <span class="prediction-role-label"
              ><PositionIcon
                class="prediction-role-icon"
                :position="option.value"
                aria-hidden="true"
              />
              <span>{{ option.label }}</span></span
            >
            <NSelect
              :value="lineup[option.value] || null"
              @update:value="setLineupMember(option.value, $event)"
              :options="memberOptions"
              filterable
              clearable
              :placeholder="uiText('chooseMember')"
              :aria-label="uiText('predictionMemberId', { role: option.label })"
            />
          </label>
        </div>
        <div class="prediction-controls">
          <div class="side-input">
            <span aria-hidden="true">{{ uiText('predictionSide') }}</span>
            <MemberAnalysisSegments
              :model-value="side"
              :options="sideOptions"
              :slot-width="uiLocale().startsWith('zh') ? 72 : 88"
              :ariaLabel="uiText('predictionSide')"
              @update:model-value="selectSide"
            />
          </div>
          <NButton
            :disabled="!completeLineup || running"
            :aria-describedby="
              !completeLineup && (message || result) ? 'prediction-input-reason' : undefined
            "
            type="primary"
            @click="start"
            >{{ uiText('predictionCalculate') }}</NButton
          >
          <NButton v-if="running" @click="cancel">{{ uiText('predictionCancel') }}</NButton>
          <span
            v-if="!completeLineup && (message || result)"
            id="prediction-input-reason"
            class="prediction-note"
            >{{ uiText('predictionDistinctMembers') }}</span
          >
        </div>
      </section>
      <div class="prediction-outcome">
        <header class="prediction-section-heading">
          <h3>{{ uiText('predictionEntertainmentTitle') }}</h3>
          <MetricHelp
            :label="uiText('predictionEntertainmentTitle')"
            :definition="uiText('predictionEntertainmentMethod')"
            icon-only
          />
        </header>
        <NProgress
          v-if="running"
          type="line"
          :percentage="progress"
          :show-indicator="false"
          :aria-label="uiText('predictionProgress')"
        />
        <MemberAnalysisEmpty
          v-if="!result && !running && !message"
          :text="uiText('predictionPending')"
        />
        <MemberAnalysisAlert
          v-if="result?.status === 'unavailable' && result.reason === 'calculation-failed'"
          :title="unavailableText"
          :retry-disabled="!completeLineup || running"
          @retry="start"
        />
        <MemberAnalysisEmpty
          v-else-if="result?.status === 'unavailable'"
          :text="unavailableText"
          :action="uiText('openSettings')"
          @action="openCollectionSettings"
        />
        <section
          v-if="result?.status === 'available'"
          class="prediction-result"
          :aria-label="uiText('predictionEntertainmentValue')"
          aria-live="polite"
          tabindex="-1"
        >
          <div class="prediction-estimate">
            <div>
              <span class="prediction-value-label">{{
                uiText('predictionEntertainmentValue')
              }}</span
              ><strong class="prediction-probability" :class="winRateClass(result.score)">{{
                percent(result.score)
              }}</strong>
            </div>
          </div>
          <dl class="prediction-summary">
            <div>
              <dt>{{ uiText('predictionReferenceGames') }}</dt>
              <dd>{{ result.referenceGames }}</dd>
            </div>
          </dl>
        </section>
        <MemberAnalysisAlert
          v-if="messageFailed"
          :title="message"
          :retry-disabled="!completeLineup || running"
          @retry="start"
        />
        <div class="prediction-task-state">
          <span v-if="message && !messageFailed" role="status">{{ message }}</span>
        </div>
      </div>
    </div>
    <!-- Model profile and driver tables are a development view (design-spec §2); the toggle only
         appears once there is a result to show, so it never opens onto an empty panel. -->
    <div v-if="devMode && result?.status === 'available'" class="prediction-evidence">
      <NButton
        class="prediction-evidence-toggle"
        size="small"
        secondary
        :aria-expanded="details"
        aria-controls="prediction-method"
        @click="details = !details"
        ><NIcon :size="16" aria-hidden="true"
          ><ChevronDown20Regular v-if="details" /><ChevronRight20Regular v-else /></NIcon
        ><span>{{ uiText('predictionEvidence') }}</span></NButton
      >
      <div v-if="details" id="prediction-method">
        <template v-if="result?.status === 'available'">
          <section class="prediction-evidence-section">
            <h4>{{ uiText('predictionProfileSupportTitle') }}</h4>
            <div
              class="prediction-profiles-scroll"
              tabindex="0"
              role="region"
              :aria-label="uiText('predictionProfileSupportTitle')"
            >
              <table class="prediction-profiles">
                <thead>
                  <tr>
                    <th>{{ uiText('predictionProfileMember') }}</th>
                    <th>{{ uiText('predictionSameRoleGames') }}</th>
                    <th>{{ uiText('predictionOtherRoleGames') }}</th>
                    <th>{{ uiText('predictionBorrowedWeight') }}</th>
                    <th>{{ uiText('predictionMetricCoverage') }}</th>
                    <th>{{ uiText('predictionRoleValue') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="profile in result.profiles"
                    :key="profile.role"
                    class="prediction-profile-row"
                  >
                    <th scope="row">
                      <span class="prediction-profile-identity"
                        ><PositionIcon
                          v-if="hasRoleIcon(profile.role)"
                          class="prediction-role-icon"
                          :position="profile.role"
                          aria-hidden="true"
                        /><span
                          ><strong :title="profile.member">{{ profile.member }}</strong
                          ><small>{{ roleLabel(profile.role) }}</small></span
                        ></span
                      >
                    </th>
                    <td>{{ profile.sameRoleGames }}</td>
                    <td>{{ profile.otherRoleGames }}</td>
                    <td>{{ decimal(profile.borrowedEquivalentWeight) }}</td>
                    <td>
                      {{
                        uiText('predictionProfileCounts', {
                          used: profile.usedMetrics,
                          missing: profile.missingMetrics,
                          unsupported: profile.unsupportedMetrics,
                          excluded: profile.notApplicableMetrics
                        })
                      }}
                    </td>
                    <td>{{ profile.roleScore === null ? '—' : percent(profile.roleScore) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <section class="prediction-evidence-section">
            <h4>{{ uiText('predictionGroupSupportTitle') }}</h4>
            <MemberAnalysisMetricTable
              :columns="groupColumns"
              :rows="result.groups.map((row) => ({ ...row }))"
              :scroll-x="580"
            />
            <h4>{{ uiText('predictionTopDrivers') }}</h4>
            <MemberAnalysisMetricTable
              :columns="featureColumns"
              :rows="result.topDrivers.map((row) => ({ ...row }))"
              :scroll-x="1000"
            />
          </section>
          <div class="prediction-feature-evidence">
            <NButton
              class="prediction-evidence-toggle"
              size="small"
              secondary
              :aria-expanded="featureDetails"
              aria-controls="prediction-features"
              @click="featureDetails = !featureDetails"
              ><NIcon :size="16" aria-hidden="true"
                ><ChevronDown20Regular v-if="featureDetails" /><ChevronRight20Regular
                  v-else /></NIcon
              ><span>{{ uiText('predictionFeatureEvidence') }}</span></NButton
            >
            <div v-if="featureDetails" id="prediction-features">
              <MemberAnalysisMetricTable
                :columns="featureColumns"
                :rows="result.features.map((row) => ({ ...row }))"
                :scroll-x="1000"
              />
            </div>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import { ChevronDown20Regular, ChevronRight20Regular } from '@vicons/fluent'
import { computed, h, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import {
  NButton,
  NIcon,
  NProgress,
  NSelect,
  useMessage,
  type DataTableColumns,
  type MessageReactive
} from 'naive-ui'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { formatDecimal, formatMetric } from '../metric-defs'
import { formatMetricValue, metricName } from '../metrics'
import MemberAnalysisMetricTable from '../MemberAnalysisMetricTable.vue'
import MetricHelp from '../MetricHelp.vue'
import MemberAnalysisSegments from '../components/MemberAnalysisSegments.vue'
import MemberAnalysisAlert from '../components/MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import PredictionWorker from './prediction.worker?worker'
import {
  type EntertainmentPredictionResult,
  type EntertainmentFeatureStatus,
  type EntertainmentUnavailableReason
} from './adaptive'
import { predictionObservations } from './observations'
import { predictionFeatures, predictionRoles, type PredictionRole } from './model'
import { uiLocale, uiText } from '../ui-text'
import { winRateClass } from '../visualization'
const store = useMemberAnalysisStore()
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const nativeMessage = useMessage()
const routeActive = ref(true)
const predictionVisible = computed(() => props.active && routeActive.value)
onActivated(() => {
  routeActive.value = true
})
onDeactivated(() => {
  routeActive.value = false
})
const lineup = computed(() => store.predictionViewState.lineup)
function setLineupMember(role: PredictionRole, value: unknown) {
  const next = value === null ? '' : value
  if (typeof next !== 'string' || (next && !memberOptions.value.some((o) => o.value === next)))
    return
  const previous = lineup.value[role]
  if (next === previous) return
  const updated = { ...lineup.value, [role]: next }
  if (next) {
    const occupied = predictionRoles.find((other) => other !== role && lineup.value[other] === next)
    if (occupied)
      updated[occupied] = memberOptions.value.some((o) => o.value === previous) ? previous : ''
  }
  // Publish the exchange atomically: observers never see a duplicated member.
  store.predictionViewState.lineup = updated
}
const side = computed({
  get: () => store.predictionViewState.side,
  set: (value: 'all' | 'Blue' | 'Red') => {
    store.predictionViewState.side = value
  }
})
const sideOptions = computed(() => [
  { label: uiText('predictionBothSides'), value: 'all' },
  { label: uiText('predictionBlueSide'), value: 'Blue' },
  { label: uiText('predictionRedSide'), value: 'Red' }
])
function selectSide(value: string | number) {
  if (value === 'all' || value === 'Blue' || value === 'Red') side.value = value
}
const devMode = import.meta.env.DEV
const details = ref(false)
const featureDetails = ref(false)
const result = ref<EntertainmentPredictionResult | null>(null)
const unavailableReasonKeys = {
  'invalid-lineup': 'predictionReasonLineup',
  'invalid-request': 'predictionReasonRequest',
  'no-history': 'predictionReasonHistory',
  'no-comparable-metrics': 'predictionReasonMetrics',
  'calculation-failed': 'predictionCalculationFailed'
} as const satisfies Record<EntertainmentUnavailableReason, Parameters<typeof uiText>[0]>
const unavailableText = computed(() =>
  result.value?.status === 'unavailable' ? uiText(unavailableReasonKeys[result.value.reason]) : ''
)
function openCollectionSettings() {
  store.settingsFocus = 'collection'
  store.settingsDrawerVisible = true
}
const messageKey = ref<Parameters<typeof uiText>[0] | ''>('')
const message = computed(() => (messageKey.value ? uiText(messageKey.value) : ''))
// A failed calculation is a failure notice with retry, not a status line.
const messageFailed = computed(
  () =>
    messageKey.value === 'predictionWorkerFailed' || messageKey.value === 'predictionStartupFailed'
)
const running = ref(false)
const progress = ref(0)
let worker: Worker | null = null
let generation = 0
let backgroundAnnounced = false
let taskMessage: MessageReactive | null = null
function clearTaskMessage() {
  taskMessage?.destroy()
  taskMessage = null
}
function notifyBackground(type: 'info' | 'success' | 'warning' | 'error') {
  if (
    predictionVisible.value ||
    !store.settings?.enabled ||
    !store.settings.experimentalPredictionEnabled
  )
    return
  const keys = {
    info: 'predictionBackgroundRunning',
    success: 'predictionBackgroundCompleted',
    warning: 'predictionBackgroundUnavailable',
    error: 'predictionBackgroundFailed'
  } as const
  clearTaskMessage()
  taskMessage = nativeMessage[type](() => uiText(keys[type]), { closable: true, duration: 3500 })
}
watch(
  predictionVisible,
  (visible) => {
    if (visible) clearTaskMessage()
    else if (running.value && !backgroundAnnounced) {
      backgroundAnnounced = true
      notifyBackground('info')
    }
  },
  { flush: 'sync' }
)
const roleOptions = computed<{ label: string; value: PredictionRole }[]>(() => [
  { label: uiText('predictionRoleTop'), value: 'TOP' },
  { label: uiText('predictionRoleJungle'), value: 'JUNGLE' },
  { label: uiText('predictionRoleMiddle'), value: 'MIDDLE' },
  { label: uiText('predictionRoleBottom'), value: 'BOTTOM' },
  { label: uiText('predictionRoleSupport'), value: 'UTILITY' }
])
const memberOptions = computed(() =>
  (store.settings?.members ?? []).map((row) => ({
    label: `${row.gameName}#${row.tagLine}`,
    value: `${row.gameName}#${row.tagLine}`
  }))
)
const completeLineup = computed(
  () =>
    predictionRoles.every((role) => lineup.value[role]) &&
    new Set(Object.values(lineup.value)).size === 5
)
const roleLabel = (role: PredictionRole) =>
  roleOptions.value.find((option) => option.value === role)?.label ?? role
const hasRoleIcon = (role: string) => predictionRoles.includes(role as PredictionRole)
const featureLabel = (key: string) => {
  const feature = predictionFeatures.find((feature) => feature.key === key)
  return feature ? `${roleLabel(feature.role)} · ${metricName(feature.metric)}` : key
}
const percent = (value: number) => formatMetric(value, 'pct')
const decimal = (value: unknown) => formatDecimal(typeof value === 'number' ? value : null, 2)
const featureStatusKeys = {
  used: 'inputUsed',
  missing: 'predictionStatusMissing',
  'not-applicable': 'predictionStatusNotApplicable',
  'insufficient-reference': 'predictionStatusInsufficient',
  'constant-reference': 'predictionStatusConstant',
  'single-outcome-reference': 'predictionStatusSingleOutcome',
  'no-direction': 'predictionStatusNoDirection'
} as const satisfies Record<EntertainmentFeatureStatus, Parameters<typeof uiText>[0]>
const groupLabel = (group: unknown) =>
  uiText(`predictionGroup_${String(group)}` as Parameters<typeof uiText>[0])
const featureColumns: DataTableColumns = [
  {
    title: () => uiText('predictionHistoricalMetric'),
    key: 'key',
    render: (row) => {
      const key = String(row.key),
        feature = predictionFeatures.find((feature) => feature.key === key)
      return h('span', { class: 'prediction-feature-label' }, [
        feature && hasRoleIcon(feature.role)
          ? h(PositionIcon, {
              position: feature.role,
              class: 'prediction-feature-role-icon',
              'aria-hidden': 'true'
            })
          : null,
        h('span', featureLabel(key))
      ])
    }
  },
  {
    title: () => uiText('predictionMetricGroup'),
    key: 'group',
    render: (row) => groupLabel(row.group)
  },
  {
    title: () => uiText('predictionSameRoleMean'),
    key: 'sameRoleMean',
    render: (row) =>
      formatMetricValue(
        String(row.metric),
        typeof row.sameRoleMean === 'number' ? row.sameRoleMean : null
      )
  },
  {
    title: () => uiText('predictionMetricSupport'),
    key: 'sameRoleN',
    render: (row) =>
      uiText('predictionMetricSupportCounts', {
        same: row.sameRoleN,
        other: row.otherRoleN,
        reference: row.referenceN
      })
  },
  {
    title: () => uiText('predictionBorrowedWeight'),
    key: 'borrowedEquivalentWeight',
    render: (row) => decimal(row.borrowedEquivalentWeight)
  },
  {
    title: () => uiText('predictionMetricStatus'),
    key: 'status',
    render: (row) => uiText(featureStatusKeys[row.status as EntertainmentFeatureStatus])
  },
  {
    title: () => uiText('predictionContribution'),
    key: 'contribution',
    render: (row) => decimal(row.contribution)
  }
]
const groupColumns: DataTableColumns = [
  { title: () => uiText('predictionMetricGroup'), key: 'id', render: (row) => groupLabel(row.id) },
  {
    title: () => uiText('predictionUsedApplicable'),
    key: 'usedFeatures',
    render: (row) => `${row.usedFeatures} / ${row.applicableFeatures}`
  },
  {
    title: () => uiText('predictionMetricStatus'),
    key: 'status',
    render: (row) => uiText(row.status === 'available' ? 'inputUsed' : 'predictionStatusMissing')
  },
  {
    title: () => uiText('predictionContribution'),
    key: 'contribution',
    render: (row) => decimal(row.contribution)
  }
]
function dispose() {
  if (!worker && !running.value) return
  generation++
  worker?.terminate()
  worker = null
  running.value = false
}
function cancel() {
  clearTaskMessage()
  dispose()
  store.predictionTaskStatus = 'idle'
  result.value = null
  messageKey.value = 'predictionCancelled'
}
function invalidate() {
  clearTaskMessage()
  const hadResult = running.value || result.value !== null
  dispose()
  store.predictionTaskStatus = 'idle'
  result.value = null
  details.value = false
  featureDetails.value = false
  messageKey.value = hadResult ? 'predictionInvalidated' : ''
}
watch(() => ({ ...lineup.value }), invalidate)
watch(side, invalidate)
watch(
  [
    () => store.overview,
    () => store.settings,
    () => store.settings?.enabled,
    () => store.settings?.experimentalPredictionEnabled
  ],
  invalidate
)
// show:lazy and route KeepAlive retain the task. Only real unmount cleans it up.
onBeforeUnmount(() => {
  clearTaskMessage()
  dispose()
  store.predictionTaskStatus = 'idle'
})
function start() {
  if (
    running.value ||
    !completeLineup.value ||
    !store.settings?.enabled ||
    store.settings.experimentalPredictionEnabled !== true
  )
    return
  dispose()
  clearTaskMessage()
  backgroundAnnounced = false
  result.value = null
  details.value = false
  featureDetails.value = false
  progress.value = 0
  const current = generation
  messageKey.value = 'predictionCalculating'
  const observations = predictionObservations(
    store.overview?.games.filter((game) => game.sameTeamMemberCount === undefined) ?? [],
    memberOptions.value.map((option) => option.value)
  )
  try {
    worker = new PredictionWorker()
    running.value = true
    store.predictionTaskStatus = 'running'
    worker.onmessage = ({ data }) => {
      if (generation !== current) return
      if (data.type === 'progress') {
        progress.value = data.done
        messageKey.value = 'predictionCalculating'
        return
      }
      if (data.type === 'done') {
        result.value = data.result
        dispose()
        store.predictionTaskStatus =
          data.result.status === 'available' ? 'completed' : 'unavailable'
        // The result itself shows completion; no extra 「已完成」 line (user decision 2026-12-17).
        messageKey.value = ''
        notifyBackground(data.result.status === 'available' ? 'success' : 'warning')
      }
    }
    worker.onerror = () => {
      if (generation === current) {
        dispose()
        store.predictionTaskStatus = 'failed'
        messageKey.value = 'predictionWorkerFailed'
        notifyBackground('error')
      }
    }
    worker.postMessage({ observations, lineup: { ...lineup.value }, side: side.value })
  } catch {
    dispose()
    store.predictionTaskStatus = 'failed'
    messageKey.value = 'predictionStartupFailed'
    notifyBackground('error')
  }
}
</script>
<style scoped>
/* A narrow page (design-spec §7): the content is centred at --ma-page-narrow. The page itself
   keeps the full width so the lineup can switch to one row by the width of the page area. */
.win-prediction {
  container: ma-prediction / inline-size;
  font-size: 14px;
  min-width: 0;
}
.prediction-workbench,
.prediction-evidence {
  box-sizing: border-box;
  width: 100%;
  max-width: var(--ma-page-narrow);
  margin-inline: auto;
}
.prediction-workbench {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 32px;
  align-items: start;
}
.prediction-outcome {
  display: grid;
  gap: 12px;
  min-width: 0;
  border-left: 1px solid var(--ma-grid-strong);
  padding-left: 32px;
}
.prediction-configuration {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.prediction-section-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
h3,
h4 {
  margin: 0;
  overflow-wrap: anywhere;
}
p {
  margin: 0;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.lineup-inputs {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.lineup-inputs label,
.side-input {
  display: grid;
  grid-template-columns: 70px minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.lineup-inputs :deep(.n-select) {
  width: var(--ma-select-member);
  max-width: 100%;
  min-width: 0;
}
.prediction-role-label {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}
.prediction-role-icon {
  align-self: center;
  flex: none;
  width: 16px;
  height: 16px;
  font-size: 16px;
  line-height: 1;
}
.prediction-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px 12px;
}
.side-input {
  width: 100%;
  flex-basis: 100%;
  max-width: 100%;
}
.prediction-controls > button {
  flex: 1;
}
.prediction-controls > span {
  display: flex;
  align-items: center;
  min-height: 34px;
}
.prediction-task-state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  min-width: 0;
}
.prediction-task-state:empty {
  display: none;
}
.prediction-task-state > span {
  font-size: 12px;
}
.prediction-note {
  color: var(--ma-muted);
  font-size: 12px;
}
.prediction-result {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.prediction-estimate {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px 40px;
}
.prediction-estimate > div {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.prediction-value-label {
  display: flex;
  align-items: center;
  min-height: 32px;
}
.prediction-probability {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
}
.prediction-summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 24px;
  margin: 0;
  padding: 12px 0;
  border-top: 1px solid var(--ma-grid);
  border-bottom: 1px solid var(--ma-grid);
}
.prediction-summary > div {
  min-width: 0;
}
/* Same size as the 预测胜率 label (design-spec §8 阵容胜率预测, §3.3 正文). */
.prediction-summary dt {
  font-size: 14px;
  color: var(--ma-muted);
}
.prediction-summary dd {
  margin: 4px 0 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.prediction-result-notes {
  display: grid;
  gap: 6px;
}
.prediction-warning {
  font-weight: 600;
}
.prediction-evidence-toggle {
  min-height: 34px;
  font-weight: 500;
}
.prediction-evidence-toggle :deep(.n-button__content) {
  gap: 8px;
}
.prediction-evidence-toggle[aria-expanded='true'] {
  box-shadow: inset 0 0 0 1px var(--ma-grid-strong);
}
.prediction-evidence {
  border-top: 1px solid var(--ma-grid-strong);
  padding-top: 8px;
  min-width: 0;
}
#prediction-method {
  display: grid;
  gap: 20px;
  padding-top: 12px;
  min-width: 0;
}
#prediction-method section {
  display: grid;
  gap: 8px;
  min-width: 0;
  scroll-margin-top: 80px;
}
#prediction-method ul {
  margin: 0;
  padding-left: 20px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.prediction-profiles-scroll {
  min-width: 0;
  overflow: auto;
}
.prediction-profiles {
  width: 100%;
  min-width: 850px;
  border-collapse: collapse;
  font-variant-numeric: tabular-nums;
}
.prediction-profiles th,
.prediction-profiles td {
  text-align: left;
  padding: 10px 12px;
  border-bottom: 1px solid var(--ma-grid);
}
/* Counts, weight and value are numbers; the coverage column is a labelled list. */
.prediction-profiles :is(th, td):is(:nth-child(2), :nth-child(3), :nth-child(4), :nth-child(6)) {
  text-align: right;
}
.prediction-profile-identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.prediction-profile-identity > span {
  min-width: 0;
}
.prediction-profile-identity strong {
  font-weight: 600;
  overflow-wrap: anywhere;
}
.prediction-profile-identity small {
  display: block;
  color: var(--ma-muted);
  font-size: 12px;
}
.win-prediction :deep(.prediction-feature-label) {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}
.win-prediction :deep(.prediction-feature-role-icon) {
  align-self: center;
  flex: none;
  width: 14px;
  height: 14px;
  font-size: 14px;
  line-height: 1;
}
@media (max-width: 1100px) {
  .prediction-workbench {
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 24px;
  }
  .prediction-outcome {
    padding-left: 24px;
  }
}
@media (max-width: 899px) {
  .prediction-workbench {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .prediction-outcome {
    border-left: none;
    border-top: 1px solid var(--ma-grid-strong);
    padding: 12px 0 0;
  }
}
@media (max-width: 520px) {
  .prediction-summary {
    grid-template-columns: minmax(0, 1fr);
  }
  .prediction-estimate {
    flex-direction: column;
    gap: 12px;
  }
}
/* Page area 1300 or wider (the page sits 24 inside it on each side): the five lanes in one row,
   「预测方位」 and 「计算」 on the next, the result at the bottom with 预测胜率 and 参考对局 side
   by side (design-spec §8 阵容胜率预测). */
@container ma-prediction (min-width: 1252px) {
  .prediction-workbench {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
  }
  .lineup-inputs {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 24px;
  }
  .lineup-inputs label {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .prediction-controls {
    flex-wrap: nowrap;
    align-items: center;
    gap: 12px 24px;
  }
  .side-input {
    grid-template-columns: auto auto;
    gap: 12px;
    width: auto;
    flex: none;
  }
  .prediction-controls > button {
    flex: none;
    min-width: 120px;
  }
  .prediction-outcome {
    border-left: none;
    border-top: 1px solid var(--ma-grid-strong);
    padding: 12px 0 0;
  }
  .prediction-result {
    grid-template-columns: repeat(2, max-content);
    justify-content: start;
    align-items: start;
    column-gap: 24px;
  }
  .prediction-summary {
    grid-template-columns: max-content;
    padding: 0;
    border: 0;
  }
  .prediction-summary dt {
    display: flex;
    align-items: center;
    min-height: 32px;
  }
  .prediction-summary dd {
    line-height: 1.5;
  }
}
</style>
