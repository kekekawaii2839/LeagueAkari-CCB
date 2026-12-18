<template>
  <section ref="root" class="ma-page-narrow cm-page" :aria-label="uiText('conditionalTitle')">
    <div class="cm-line">
      <strong :id="targetLabel" class="ma-group-title">{{ uiText('conditionalTarget') }}</strong>
      <MetricSelect
        class="cm-target"
        :aria-labelledby="targetLabel"
        :metrics="targetMetrics"
        :value="conditionalMetricId(target)"
        @update:value="selectTarget"
      />
    </div>
    <div v-if="requiresSubject" class="cm-line">
      <NSelect
        v-if="memberTarget || championTarget || scatterTarget"
        class="cm-subject cm-subject--role"
        :aria-label="uiText('conditionalSubjectRole')"
        :value="role"
        :options="roleOptions"
        :render-label="renderRoleSelectLabel"
        :render-tag="renderRoleSelectTag"
        @update:value="selectedRole = $event"
      />
      <NSelect
        v-if="memberTarget || pairTarget || (championTarget && !tierTarget) || scatterTarget"
        class="cm-subject cm-subject--member"
        :aria-label="uiText('conditionalSubjectMember')"
        :value="player"
        :options="playerOptions"
        @update:value="selectedPlayer = $event"
      />
      <NSelect
        v-if="pairTarget"
        class="cm-subject cm-subject--member"
        :aria-label="uiText('conditionalSubjectPartner')"
        :value="partner"
        :options="partnerOptions"
        @update:value="selectedPartner = $event"
      />
      <ChampionSelect
        v-if="championTarget || optionalChampion"
        class="cm-subject cm-subject--champion"
        :aria-label="uiText('conditionalSubjectChampion')"
        :value="champion"
        :options="championChoices"
        :clearable="optionalChampion"
        :placeholder="uiText('conditionalSubjectAnyChampion')"
        @update:value="selectedChampion = $event"
      />
      <NSelect
        v-if="versionTarget"
        class="cm-subject cm-subject--patch"
        :aria-label="uiText('conditionalSubjectVersion')"
        :value="patch"
        :options="patchOptions"
        filterable
        @update:value="selectedPatch = $event"
      />
      <NSelect
        v-if="rankTarget"
        class="cm-subject"
        :aria-label="uiText('conditionalSubjectQueue')"
        v-model:value="queue"
        :options="queueOptions"
      />
      <NSelect
        v-if="rankTierTarget"
        class="cm-subject"
        :aria-label="uiText('conditionalSubjectTier')"
        v-model:value="rankTier"
        :options="rankTierOptions"
      />
      <NSelect
        v-if="fightTarget"
        class="cm-subject"
        :aria-label="uiText('conditionalFightPeriod')"
        v-model:value="fightPeriod"
        :options="fightPeriods"
      />
      <NSelect
        v-if="rolePairTarget || teamTarget"
        class="cm-role-pair"
        :aria-label="uiText('conditionalSubjectRolePair')"
        :value="rolePairKey"
        :options="rolePairOptions"
        :render-label="renderRoleSelectLabel"
        :render-tag="renderRoleSelectTag"
        :consistent-menu-width="false"
        filterable
        @update:value="selectedRolePair = $event"
      />
      <MetricSelect
        v-if="scatterTarget"
        class="cm-subject cm-subject--metric"
        :aria-label="uiText('conditionalScatterX')"
        :metrics="scatterXMetrics"
        :disabled="scatterLaneDisabled"
        :value="scatterX"
        @update:value="scatterX = $event"
      />
      <MetricSelect
        v-if="scatterTarget && target !== 'group:scatterLogisticFit'"
        class="cm-subject cm-subject--metric"
        :aria-label="uiText('conditionalScatterY')"
        :metrics="scatterMetricKeys"
        :disabled="scatterLaneDisabled"
        :value="scatterY"
        @update:value="scatterY = $event"
      />
    </div>
    <!-- Prototype (2026-12-17): short windows fold the editor to one line (title, condition count,
         expand button) so the results stay on the first screen at 840x600. -->
    <section
      class="cm-editor"
      :class="{ 'cm-editor--folded': editorFolded }"
      :aria-label="uiText('conditionalFilter')"
    >
      <div class="cm-line cm-spread">
        <div class="cm-line cm-editor-heading">
          <h3>{{ uiText('conditionalFilter') }}</h3>
          <span v-if="shortWindow">{{
            uiText('conditionalConditionCount', { count: conditionCount })
          }}</span>
        </div>
        <NButton
          v-if="shortWindow"
          icon-placement="right"
          :aria-expanded="!editorFolded"
          :aria-controls="editorId"
          @click="editorOpen = !editorOpen"
        >
          {{ uiText('conditionalEditorToggle') }}
          <template #icon>
            <NIcon :size="16" aria-hidden="true"
              ><ChevronUp20Regular v-if="!editorFolded" /><ChevronDown20Regular v-else
            /></NIcon>
          </template>
        </NButton>
      </div>
      <div :id="editorId" :class="{ 'cm-editor-body--folded': editorFolded }">
        <ConditionTreeEditor
          v-model="tree"
          :target="target"
          :games="games"
          :members="memberNames"
          :champions-for="championsFor"
        />
      </div>
    </section>
    <section class="cm-result" :aria-label="uiText('conditionalResult')">
      <div class="cm-line cm-spread">
        <div class="cm-line cm-result-heading">
          <h3>{{ resultName }}</h3>
          <MetricHelp
            v-if="metricCopy(target).definition"
            :label="resultName"
            :definition="metricCopy(target).definition"
            icon-only
          />
        </div>
        <span class="cm-muted" role="status">{{
          uiText('conditionalMatched', { count: matched.length, total: games.length })
        }}</span>
      </div>
      <p v-if="description" class="cm-muted">{{ description }}</p>
      <MemberAnalysisLoading v-if="fightTarget && fightSupported && fightLoading" />
      <MemberAnalysisEmpty
        v-else-if="fightTarget && !fightSupported"
        :text="uiText('conditionalFightUnavailable')"
      />
      <NTable
        v-else
        size="small"
        :bordered="false"
        :single-line="true"
        class="cm-summary"
        data-pinned-header
      >
        <thead>
          <tr>
            <th scope="col">{{ uiText('conditionalSample') }}</th>
            <th scope="col">{{ uiText('conditionalValue') }}</th>
            <th scope="col">{{ uiText('conditionalAvailable') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in summaryRows" :key="row.label">
            <th scope="row">{{ row.label }}</th>
            <td>
              <strong :class="row.tone">{{ row.value }}</strong>
              <div v-if="row.interval" class="cm-muted">{{ row.interval }}</div>
            </td>
            <td>
              {{ row.coverage }}
              <div v-if="row.winsLosses" class="cm-muted">{{ row.winsLosses }}</div>
            </td>
          </tr>
        </tbody>
      </NTable>
      <MemberAnalysisEmpty
        v-if="!matched.length"
        :text="uiText(games.length ? 'conditionalNoMatches' : 'conditionalNoScope')"
        :action="games.length ? undefined : uiText('resetFilterConditions')"
        @action="store.resetFilters()"
      />
      <NCollapse v-if="matched.length">
        <NCollapseItem
          :title="uiText('conditionalEvidence')"
          name="evidence"
          display-directive="if"
        >
          <div class="cm-evidence">
            <MemberAnalysisEvidenceTable
              :games="pairScoped(matched)"
              :columns="columns"
              :context-key="evidenceKey"
              :navigate-to-match="navigateToMatch"
            />
          </div>
        </NCollapseItem>
      </NCollapse>
    </section>
  </section>
</template>

<script setup lang="ts">
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import {
  RANK_TIERS,
  type RankQueue,
  type RankValue
} from '@shared/shards/member-analysis/opponent-ranks'
import {
  type DataTableColumns,
  NButton,
  NCollapse,
  NCollapseItem,
  NIcon,
  NSelect,
  NTable
} from 'naive-ui'
import { ChevronDown20Regular, ChevronUp20Regular } from '@vicons/fluent'
import { useMediaQuery } from '@vueuse/core'
import { computed, h, ref, useId } from 'vue'

import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import MemberAnalysisEvidenceTable from '../MemberAnalysisEvidenceTable.vue'
import MetricHelp from '../MetricHelp.vue'
import ChampionSelect from '../components/ChampionSelect.vue'
import MemberAnalysisEmpty from '../components/MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from '../components/MemberAnalysisLoading.vue'
import MetricSelect from '../components/MetricSelect.vue'
import { aggregatePairs } from '../analytics'
import { isIdentifiedChampion } from '../champion-pools'
import { rolePairEvidence } from '../combination-navigation'
import { formatMetricValue, metricById, metricLaneDisabled } from '../metrics'
import { localizedRankTier } from '../opponent-ranks/format'
import { analysisRoleName } from '../role-metric-copy'
import { renderRoleSelectLabel, renderRoleSelectTag } from '../role-select-label'
import { type ScatterMetric, scatterMetricKeys } from '../scatter-analysis'
import { uiText } from '../ui-text'
import { isWinRateKey, winRateClass } from '../visualization'
import { useMemberAnalysisChampionMatch } from '../useMemberAnalysisChampionMatch'
import { useMemberAnalysisData } from '../useMemberAnalysisData'
import { useStickyTableHeader } from '../useStickyTableHeader'
import ConditionTreeEditor from './ConditionTreeEditor.vue'
import { type TreeNode, compileTree, liveClauses, newGroup } from './condition-tree'
import { conditionPopulation, type Metric, metricValue, summarizeMetric } from './domain'
import { type Player, type Subject, memberScope, observationOnly } from './metric-catalog'
import { conditionalMetricId, conditionalMetricIds, conditionalMetricKey } from './metric-ids'
import { describeTree, formatValue, metricCopy, metricOptionLabel } from './presentation'
import { useTeamfightMetricSource } from './useTeamfightMetricSource'

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const root = ref<HTMLElement | null>(null)
useStickyTableHeader(root, { active: () => props.active })
const { games } = useMemberAnalysisData()
const championIdentity = useMemberAnalysisChampionMatch()
const store = useMemberAnalysisStore()
const targetLabel = useId()
const target = ref<Metric>('winRate')
const tree = ref(newGroup())
// Prototype (2026-12-17): short windows fold the editor until 「展开」.
const shortWindow = useMediaQuery('(max-height: 720px)')
const editorOpen = ref(false)
const editorFolded = computed(() => shortWindow.value && !editorOpen.value)
const editorId = useId()
const countConditions = (node: TreeNode): number =>
  node.kind === 'row'
    ? liveClauses(node, target.value).length
    : node.children.reduce((sum, child) => sum + countConditions(child), 0)
const conditionCount = computed(() => countConditions(tree.value))
/** Conditions apply as soon as they are complete; unfinished ones take no part. */
const filter = computed(() => compileTree(tree.value, target.value))
const evidenceKey = computed(() =>
  JSON.stringify([target.value, filter.value, store.overviewGeneration])
)
// Every metric once, without prefixes; page results are grouped by their page.
const targetMetrics = conditionalMetricIds('observe')
function selectTarget(id: string) {
  const key = conditionalMetricKey(id, 'observe')
  if (key) target.value = key
}
const memberTarget = computed(() => memberScope(target.value))
/** A whole-team value: over all matches, or over one role pair's matches. */
const teamTarget = computed(() => !target.value.includes(':') || target.value.startsWith('event:'))
const selectedRole = ref<Player['role'] | null>(null)
const selectedPlayer = ref<string | null>(null)
const selectedPartner = ref<string | null>(null)
const selectedChampion = ref<string | null>(null)
const selectedPatch = ref<string | null>(null)
const pairTarget = computed(() => target.value.startsWith('group:synergy'))
const tierTarget = computed(() => target.value.startsWith('group:tier'))
const championTarget = computed(() => target.value.startsWith('group:champion') || tierTarget.value)
const optionalChampion = computed(() => target.value.startsWith('member:'))
const versionTarget = computed(() => target.value.startsWith('group:version'))
const rankTarget = computed(() => target.value.startsWith('group:rank'))
const rankTierTarget = computed(() => target.value.startsWith('group:rankTier'))
const fightTarget = computed(() => target.value.startsWith('group:fight'))
const rolePairTarget = computed(() => target.value.startsWith('group:rolePair'))
const scatterTarget = computed(() => target.value.startsWith('group:scatter'))
const scatterX = ref<ScatterMetric>('gd15')
const scatterY = ref<ScatterMetric>('dpm')
// Every metric about a member, as on 指标对比; the chosen lane greys out lane-dependent ones.
const scatterXMetrics = computed(() =>
  scatterMetricKeys.filter(
    (id) => id !== (target.value === 'group:scatterLogisticFit' ? 'winRate' : scatterY.value)
  )
)
const scatterLaneDisabled = computed(() =>
  scatterMetricKeys.filter((id) => metricLaneDisabled(metricById(id)!, role.value, 'member'))
)
const selectedRolePair = ref<string | null>(null)
const rolePairLabels = {
  upper_pair: ['TOP', 'JUNGLE'],
  mid_jg_pair: ['MIDDLE', 'JUNGLE'],
  bot_pair: ['BOTTOM', 'UTILITY']
} as const
const allRolePairs = ''
const rolePairOptions = computed(() =>
  rolePairTarget.value || teamTarget.value
    ? [
        // A whole-team value may also be read over all matches.
        ...(teamTarget.value
          ? [{ value: allRolePairs, label: uiText('conditionalSubjectAllMatches'), location: null }]
          : []),
        ...aggregatePairs(games.value)
          .filter((row) => row.sideLabel === '总计')
          .map(({ pairType, pair }) => ({
            value: JSON.stringify([pairType, pair]),
            // Presentation metadata for the lane glyphs; `label` stays the filter text.
            roles: rolePairLabels[pairType],
            memberLabel: pair,
            label: uiText('conditionalMetricInGroup', {
              group: rolePairLabels[pairType].map(analysisRoleName).join(' / '),
              label: pair
            }),
            location: { pairType, pair }
          }))
      ]
    : []
)
const rolePairLocation = computed(
  () => rolePairOptions.value.find((option) => option.value === rolePairKey.value)?.location
)
/** The matches a whole-team value is read over: all of them, or the chosen role pair's. */
const pairScoped = (list: MemberAnalysisGame[]) => {
  const location = teamTarget.value ? rolePairLocation.value : null
  return location ? (rolePairEvidence(list, location)?.gamesList ?? []) : list
}
const rolePairKey = computed(() => pick(selectedRolePair.value, rolePairOptions.value))
const fightPeriod = ref<NonNullable<Subject['fightPeriod']>>('early')
const fightPeriods = computed(() => [
  { value: 'early', label: uiText('conditionalFightEarly') },
  { value: 'middle', label: uiText('conditionalFightMiddle') },
  { value: 'late', label: uiText('conditionalFightLate') }
])
const {
  entries: fightEntries,
  supported: fightSupported,
  loading: fightLoading
} = useTeamfightMetricSource(games, () => props.active && fightTarget.value)
const requiresSubject = computed(
  () => memberScope(target.value) || target.value.startsWith('group:') || teamTarget.value
)
const samplePlayers = computed(() => games.value.flatMap((game) => game.players ?? []))
const memberNames = computed(() => [...new Set(samplePlayers.value.map((row) => row.player))])
const sampleChampions = computed(() => [
  ...new Set(
    samplePlayers.value.map((row) => row.champion).filter((name) => isIdentifiedChampion(name))
  )
])
const championsFor = (member: string | null) =>
  member === null
    ? sampleChampions.value
    : [
        ...new Set(
          samplePlayers.value
            .filter((row) => row.player === member && isIdentifiedChampion(row.champion))
            .map((row) => row.champion)
        )
      ]
const selectOptions = <T extends string>(
  values: T[],
  label: (value: T) => string = (value) => value
) => [...new Set(values)].map((value) => ({ value, label: label(value) }))
// A lane-dependent metric offers only the lanes it has values for (design-spec §5 指标下拉).
const targetLane = computed(() => metricById(conditionalMetricId(target.value) ?? '')?.lane)
const roleOptions = computed(() =>
  selectOptions(
    samplePlayers.value
      .filter((row) =>
        targetLane.value === 'jungle'
          ? row.role === 'JUNGLE'
          : targetLane.value !== 'laner' || row.role !== 'JUNGLE'
      )
      .map((row) => row.role),
    analysisRoleName
  )
)
const pick = <T extends string>(selection: T | null, options: { value: T }[]) =>
  options.some((o) => o.value === selection) ? selection : (options[0]?.value ?? null)
const role = computed(() => pick(selectedRole.value, roleOptions.value))
const playerOptions = computed(() =>
  selectOptions(
    samplePlayers.value
      .filter((row) => pairTarget.value || row.role === role.value)
      .map((row) => row.player)
  )
)
const player = computed(() => pick(selectedPlayer.value, playerOptions.value))
const partnerOptions = computed(() =>
  playerOptions.value.filter((option) => option.value !== player.value)
)
const partner = computed(() => pick(selectedPartner.value, partnerOptions.value))
const championOptions = computed(() =>
  selectOptions(
    samplePlayers.value
      .filter((row) => row.role === role.value && (tierTarget.value || row.player === player.value))
      .map((row) => row.champion)
  )
)
const championChoices = computed(() =>
  championOptions.value.map(({ value }) => championIdentity.championOption(value))
)
const champion = computed(() =>
  optionalChampion.value
    ? championOptions.value.some((option) => option.value === selectedChampion.value)
      ? selectedChampion.value
      : null
    : pick(selectedChampion.value, championOptions.value)
)
const patchOptions = computed(() =>
  selectOptions(games.value.flatMap((game) => (game.patch ? [game.patch] : [])))
)
const patch = computed(() => pick(selectedPatch.value, patchOptions.value))
const queue = ref<RankQueue>('solo')
const rankTier = ref<RankValue['tier']>('GOLD')
const queueOptions = computed(() => [
  { value: 'solo', label: uiText('conditionalQueueSolo') },
  { value: 'flex', label: uiText('conditionalQueueFlex') }
])
const rankTierOptions = computed(() =>
  RANK_TIERS.map((value) => ({ value, label: localizedRankTier(value) }))
)
const subject = computed<Subject | undefined>(() =>
  versionTarget.value
    ? { patch: patch.value ?? undefined }
    : rankTarget.value
      ? { queue: queue.value, tier: rankTier.value }
      : fightTarget.value
        ? {
            fightPeriod: fightPeriod.value,
            fightEntries: fightLoading.value ? undefined : fightEntries.value
          }
        : rolePairTarget.value
          ? { rolePair: rolePairLocation.value ?? undefined }
          : requiresSubject.value
            ? {
                role: role.value ?? undefined,
                player: player.value ?? undefined,
                champion:
                  championTarget.value || optionalChampion.value
                    ? (champion.value ?? undefined)
                    : undefined,
                partner: pairTarget.value ? (partner.value ?? undefined) : undefined,
                championId: championIdentity.championId,
                scatterX: scatterX.value,
                scatterY: scatterY.value
              }
            : undefined
)
const population = computed(() => conditionPopulation(games.value, filter.value))
const matched = computed(() => population.value.matched)
const description = computed(() =>
  describeTree(tree.value, target.value, championIdentity.championName)
)
const resultName = computed(() => metricOptionLabel(target.value))
function formatted(value: number | null, singleMatch = false) {
  if (value === null) return '—'
  if (target.value === 'winRate')
    return singleMatch
      ? uiText(value === 1 ? 'versionTrendWin' : 'versionTrendLoss')
      : formatPercent(value)
  if (target.value === 'group:tierGrade') return value === 0 ? 'OP' : `T${value}`
  // The metric's one format (design-spec §4.7), without a unit after the number.
  return formatMetricValue(conditionalMetricId(target.value) ?? '', value)
}
const formatPercent = (value: number) => formatValue(value * 100, 1) + '%'
const winRateTarget = computed(() => isWinRateKey(target.value))
// A single match's game win rate is just its result, but its 资源团胜率 is still a rate.
const fightRateTarget = computed(() => winRateTarget.value && target.value.startsWith('event:'))
const beforeMetric = computed(() =>
  summarizeMetric(pairScoped(games.value), target.value, subject.value)
)
const afterMetric = computed(() =>
  summarizeMetric(pairScoped(matched.value), target.value, subject.value)
)
const summaryRows = computed(() =>
  (
    [
      ['conditionalAfter', afterMetric.value],
      ['conditionalBefore', beforeMetric.value]
    ] as const
  ).map(([key, summary]) => {
    const { value, count, wins, interval } = summary
    return {
      label: uiText(key),
      value: formatted(value),
      tone: winRateTarget.value ? winRateClass(value) : '',
      coverage: formatValue(count, 0),
      winsLosses:
        wins === null || !count
          ? ''
          : uiText('analysisDisplayWinsLosses', { wins, losses: count - wins }),
      interval: interval
        ? uiText('conditionalInterval', {
            low: formatPercent(interval.low),
            high: formatPercent(interval.high)
          })
        : ''
    }
  })
)
const columns = computed<DataTableColumns<MemberAnalysisGame>>(() =>
  observationOnly(target.value)
    ? []
    : [
        {
          title: metricCopy(target.value).label,
          key: 'conditionalMetric',
          width: 180,
          render: (game) => {
            const value = metricValue(
              game,
              target.value,
              subject.value
                ? game.players.find(
                    (row) =>
                      row.player === subject.value?.player &&
                      row.role === subject.value?.role &&
                      (!subject.value?.champion || row.champion === subject.value.champion)
                  )
                : undefined
            )
            const text = formatted(value, true)
            return fightRateTarget.value ? h('span', { class: winRateClass(value) }, text) : text
          }
        }
      ]
)
function navigateToMatch(game: MemberAnalysisGame) {
  store.navigateToMatch(game.gameId, uiText('conditionalTitle'))
}
</script>

<style scoped>
:global(.ma-conditional-metric-menu) {
  --n-height: min(320px, 55dvh) !important;
}
.cm-page {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
}
.cm-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}
.cm-spread {
  justify-content: space-between;
}
/* Dropdowns of a kind shared with other pages take that kind's width; the queue, tier and
   fight-period pickers exist only here. */
.cm-target {
  width: var(--ma-select-metric);
  max-width: 100%;
}
.cm-role-pair {
  width: var(--ma-select-role-pair);
  max-width: 100%;
}
.cm-subject {
  width: 176px;
  max-width: 100%;
}
.cm-subject.cm-subject--role {
  width: var(--ma-select-role);
}
.cm-subject.cm-subject--member {
  width: var(--ma-select-member);
}
.cm-subject.cm-subject--champion {
  width: var(--ma-select-champion);
}
.cm-subject.cm-subject--patch {
  width: var(--ma-select-patch);
}
.cm-subject.cm-subject--metric {
  width: var(--ma-select-metric);
}
.cm-editor {
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--ma-grid-strong);
  border-radius: 8px;
}
.cm-editor > .cm-line {
  margin-bottom: 12px;
}
.cm-editor-heading {
  gap: 8px;
}
/* Folded (short windows): one plain line in place of the framed editor. */
.cm-editor--folded {
  padding: 0;
  border: 0;
}
.cm-editor--folded > .cm-line {
  margin-bottom: 0;
}
.cm-editor-body--folded {
  display: none;
}
.cm-result {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.cm-result-heading {
  gap: 2px;
}
.cm-evidence {
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
}
.cm-summary {
  /* Three short columns: about their content width, the rest of the page stays empty on the
     right (design-spec §5 数据表). */
  max-width: 640px;
  /* Tables sit on the page: no fill of their own (design-spec §7). */
  background-color: transparent;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.cm-summary :is(th, td):not(:first-child) {
  text-align: right;
}
/* No header or first-column fill: every table shares one unfilled surface. */
.cm-summary :is(th, td) {
  background-color: transparent;
}
/* Header 40, rows 48 (design-spec §3.4). */
.cm-summary thead > tr > th {
  box-sizing: border-box;
  height: 40px;
  padding-block: 0;
}
.cm-summary tbody > tr > :is(th, td) {
  box-sizing: border-box;
  height: 48px;
  padding-block: 0;
}
/* The header stays below the sticky tabs until the table ends (useStickyTableHeader); while
   it passes over rows it is filled with the page colour, so it still reads as unfilled. */
.cm-summary thead th {
  position: relative;
  z-index: 1;
  transform: translateY(var(--ma-table-header-offset, 0px));
  background-color: var(--la-color-bg-primary);
}
.cm-muted {
  color: var(--ma-muted);
  font-size: 12px;
  font-weight: 400;
}
.cm-error {
  color: var(--ma-negative);
}
h3,
p {
  margin: 0;
}
</style>
