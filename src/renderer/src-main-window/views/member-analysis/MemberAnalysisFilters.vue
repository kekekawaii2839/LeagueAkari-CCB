<template>
  <section
    ref="filtersRoot"
    class="member-analysis-filters"
    :class="{
      'member-analysis-filters--embedded': embedded,
      'member-analysis-filters--folded': folded
    }"
    :aria-label="uiText('filterGroup')"
  >
    <div v-if="compact && !folded" class="compact-filter-summary">
      <NButton
        ref="compactButton"
        size="small"
        quaternary
        :aria-expanded="expanded"
        aria-controls="member-analysis-filter-controls"
        @click="toggleCompact"
        >{{ uiText(expanded ? 'combinationHideFilters' : 'combinationShowFilters') }}</NButton
      >
    </div>
    <!-- Short windows (design-spec section 5, folded sticky header): changed conditions as small
         chips, the sample size always; the filter button opens every filter, advanced included,
         in a panel under the header. -->
    <div v-if="folded" ref="foldedSummary" class="folded-filter-summary">
      <!-- One row in the 34px header: when the chips run out of room they scroll sideways, and
           「筛选」 and 「清除筛选」 stay in view. -->
      <span class="folded-filter-chips">
        <span v-for="chip in chips" :key="chip.key" class="folded-filter-chip">
          <button
            type="button"
            class="folded-filter-chip__label"
            :disabled="disabled"
            :aria-expanded="expanded"
            aria-controls="member-analysis-filter-controls"
            @click="openFolded(chip.key)"
          >
            {{ chip.label }}
          </button>
          <button
            v-if="chip.clear"
            type="button"
            class="folded-filter-chip__remove"
            :disabled="disabled"
            :aria-label="uiText('filterChipRemove', { label: chip.label })"
            @click="chip.clear"
          >
            <NIcon :size="14" aria-hidden="true"><Dismiss16Regular /></NIcon>
          </button>
        </span>
      </span>
      <NButton
        ref="compactButton"
        size="small"
        secondary
        :aria-expanded="expanded"
        aria-controls="member-analysis-filter-controls"
        @click="expanded ? closeFolded() : openFolded()"
        >{{ uiText('filterFold') }}</NButton
      >
      <NButton
        v-if="activeFilters"
        size="small"
        quaternary
        :disabled="disabled"
        @click="store.resetFilters"
        >{{ uiText('resetFilterConditions') }}</NButton
      >
    </div>
    <div
      ref="controls"
      id="member-analysis-filter-controls"
      v-show="controlsVisible"
      class="member-analysis-filter-controls"
      :class="{ 'member-analysis-filter-controls--panel': folded }"
      :role="folded ? 'group' : undefined"
      :aria-label="folded ? uiText('filterGroup') : undefined"
      @keydown.esc="onPanelEscape"
    >
      <NSelect
        v-model:show="menus.sameTeam"
        :menu-props="menuProps('sameTeam')"
        :disabled="disabled"
        :value="store.effectiveFilters.minimumSameTeam"
        @update:value="store.filters.minimumSameTeam = $event"
        class="member-analysis-filters__select member-analysis-filters__select--same-team"
        :options="sameTeamOptions"
        :size="rowSize"
        :aria-label="uiText('filterSameTeam')"
      />
      <NInput
        :disabled="disabled"
        v-model:value="store.filters.query"
        class="member-analysis-filters__query"
        clearable
        :size="rowSize"
        :input-props="{ 'aria-label': uiText('filterSearch') }"
        :placeholder="uiText('filterSearchPlaceholder')"
      />
      <NPopover
        trigger="click"
        placement="bottom-start"
        :show="sampleOpen"
        :disabled="disabled"
        @update:show="setSampleOpen"
      >
        <template #trigger>
          <NButton
            ref="sampleButton"
            class="member-analysis-filters__sample-trigger"
            :size="rowSize"
            icon-placement="right"
            :disabled="disabled"
            :aria-label="uiText('filterSampleCurrent', { range: sampleLabel })"
            :aria-expanded="sampleOpen"
            :aria-controls="sampleOpen ? sampleEditorId : undefined"
            @keydown.esc.stop="dismissSample"
          >
            {{ sampleLabel }}
            <template #icon>
              <NIcon aria-hidden="true"><ChevronDown20Regular /></NIcon>
            </template>
          </NButton>
        </template>
        <form
          v-if="sampleOpen"
          :id="sampleEditorId"
          class="member-analysis-filters__sample-editor"
          :aria-label="uiText('filterSample')"
          @submit.prevent="applySample"
          @keydown.esc.stop.prevent="dismissSample"
        >
          <label :for="sampleInputId">{{ uiText('filterSampleCount') }}</label>
          <NInput
            ref="sampleInput"
            v-model:value="sampleDraft"
            :disabled="availableSamples === 0"
            :input-props="{
              id: sampleInputId,
              inputmode: 'numeric',
              'aria-describedby': sampleHintId,
              'aria-invalid': Boolean(sampleDraft.trim() && !validSampleDraft) || undefined
            }"
            @keydown.enter="submitSampleOnEnter"
          />
          <span :id="sampleHintId">
            {{
              availableSamples === 1
                ? uiText('filterSampleSingle')
                : availableSamples
                  ? uiText('filterSampleAvailable', { max: availableSamples })
                  : uiText('filterSampleEmpty')
            }}
          </span>
          <div class="member-analysis-filters__sample-actions">
            <NButton ref="allSamplesButton" size="small" attr-type="button" @click="useAllSamples">
              {{ uiText('filterAllSamples') }}
            </NButton>
            <NButton size="small" type="primary" attr-type="submit" :disabled="!validSampleDraft">
              {{ uiText('filterSampleApply') }}
            </NButton>
          </div>
        </form>
      </NPopover>
      <NSelect
        v-model:show="menus.side"
        :menu-props="menuProps('side')"
        :disabled="disabled"
        v-model:value="store.analysisSide"
        class="member-analysis-filters__select member-analysis-filters__select--side"
        :options="sideOptions"
        :size="rowSize"
        :aria-label="uiText('filterSide')"
      />
      <!-- The patch sits in the ordinary row on every page and the outcome lives in the advanced
           filters (user decision 2026-12-17), so switching to 英雄 Tier keeps the row unchanged. -->
      <NSelect
        v-model:show="menus.patch"
        :menu-props="menuProps('patch')"
        :disabled="disabled"
        v-model:value="store.filters.patch"
        class="member-analysis-filters__select member-analysis-filters__select--patch"
        :options="patchOptions"
        :size="rowSize"
        :aria-label="uiText('filterPatch')"
      />
      <NButton
        v-show="!folded"
        ref="advancedButton"
        :size="rowSize"
        :quaternary="!advancedMarked"
        :secondary="advancedMarked"
        :disabled="disabled"
        :aria-expanded="advanced"
        aria-controls="member-analysis-advanced-filters"
        @click="toggleAdvanced"
        @mouseleave="releaseAdvancedPointerFocus"
        @keydown="advancedPointerClick = false"
      >
        {{ uiText(advanced ? 'filterHideAdvanced' : 'filterAdvanced') }}
      </NButton>
      <NButton
        :disabled="disabled"
        v-if="activeFilters && !folded"
        class="member-analysis-filters__clear"
        :size="rowSize"
        quaternary
        @click="store.resetFilters"
        >{{ uiText('resetFilterConditions') }}</NButton
      >
      <div
        ref="advancedControls"
        v-show="advancedShown"
        :inert="!advanced"
        :aria-hidden="!advanced || undefined"
        id="member-analysis-advanced-filters"
        class="member-analysis-filters__advanced-shell"
      >
        <div ref="advancedContent" class="member-analysis-filters__advanced">
          <NSelect
            v-model:show="menus.participant"
            :menu-props="menuProps('participant')"
            :consistent-menu-width="false"
            :disabled="disabled"
            v-model:value="store.filters.participant"
            class="member-analysis-filters__select member-analysis-filters__select--member"
            :options="participantOptions"
            :aria-label="uiText('filterMember')"
          />
          <NSelect
            v-model:show="menus.role"
            :menu-props="menuProps('role')"
            :disabled="disabled"
            v-model:value="store.filters.matchRole"
            class="member-analysis-filters__select member-analysis-filters__select--role"
            :options="roleOptions"
            :render-label="renderRoleSelectLabel"
            :render-tag="renderRoleSelectTag"
            :aria-label="uiText('versionTrendRole')"
          />
          <ChampionSelect
            v-model:show="menus.champion"
            :menu-props="menuProps('champion')"
            :disabled="disabled"
            v-model:value="store.filters.champion"
            class="member-analysis-filters__select member-analysis-filters__select--champion"
            :options="championOptions"
            :aria-label="uiText('filterChampion')"
          />
          <NSelect
            v-model:show="menus.outcome"
            :menu-props="menuProps('outcome')"
            :disabled="disabled"
            v-model:value="store.filters.outcome"
            class="member-analysis-filters__select member-analysis-filters__select--outcome"
            :options="outcomeOptions"
            :aria-label="uiText('filterOutcome')"
          />
          <div
            class="member-analysis-filters__duration-range"
            role="group"
            :aria-label="uiText('filterDuration')"
          >
            <NInputNumber
              :disabled="disabled"
              v-model:value="store.filters.durationMin"
              class="member-analysis-filters__duration"
              :min="0"
              :max="180"
              clearable
              :input-props="{ 'aria-label': uiText('filterMinDuration') }"
              :placeholder="uiText('filterMinMinutes')"
            />
            <NInputNumber
              :disabled="disabled"
              v-model:value="store.filters.durationMax"
              class="member-analysis-filters__duration"
              :min="0"
              :max="180"
              clearable
              :input-props="{ 'aria-label': uiText('filterMaxDuration') }"
              :placeholder="uiText('filterMaxMinutes')"
            />
          </div>
          <NInput
            :disabled="disabled"
            v-model:value="store.filters.dateFrom"
            class="member-analysis-filters__date"
            :input-props="{ type: 'date', 'aria-label': uiText('filterStartDate') }"
            placeholder=""
          />
          <NInput
            :disabled="disabled"
            v-model:value="store.filters.dateTo"
            class="member-analysis-filters__date"
            :input-props="{ type: 'date', 'aria-label': uiText('filterEndDate') }"
            placeholder=""
          />
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useMemberAnalysisChampionMatch } from './useMemberAnalysisChampionMatch'

import { ChevronDown20Regular, Dismiss16Regular } from '@vicons/fluent'
import { NButton, NIcon, NInput, NInputNumber, NPopover, NSelect } from 'naive-ui'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  reactive,
  ref,
  useId,
  watch
} from 'vue'
import type { HTMLAttributes } from 'vue'
import { onClickOutside, useMediaQuery, useResizeObserver } from '@vueuse/core'
import ChampionSelect from './components/ChampionSelect.vue'
import { sameTeamScopeLabel, uiLocale, uiText } from './ui-text'
import { renderRoleSelectLabel, renderRoleSelectTag } from './role-select-label'
import { createAdvancedFilterMotion } from './advanced-filter-motion'
import { useMemberAnalysisData } from './useMemberAnalysisData'

import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'

const store = useMemberAnalysisStore()
const { championOption } = useMemberAnalysisChampionMatch()
const props = defineProps<{
  disabled?: boolean
  compact?: boolean
  embedded?: boolean
  /** The page has scrolled down (design-spec §5 吸顶区): fold like a short window. */
  scrollFolded?: boolean
}>()
const expanded = ref(false)
const advanced = ref(false)
const advancedShown = ref(false)
const advancedContent = ref<HTMLElement | null>(null)
const controls = ref<HTMLElement | null>(null)
const advancedControls = ref<HTMLElement | null>(null)
const advancedButton = ref<InstanceType<typeof NButton> | null>(null)
const compactButton = ref<InstanceType<typeof NButton> | null>(null)
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const filterMotion = createAdvancedFilterMotion(() => reducedMotion.value)
const menus = reactive({
  sameTeam: false,
  side: false,
  outcome: false,
  participant: false,
  role: false,
  champion: false,
  patch: false
})
const menuProps = (key: keyof typeof menus): HTMLAttributes => ({
  class:
    key === 'participant'
      ? 'member-analysis-filter-menu member-analysis-participant-menu'
      : 'member-analysis-filter-menu',
  inert: !menus[key],
  'aria-hidden': !menus[key] || undefined,
  style: {
    pointerEvents: menus[key] ? undefined : 'none',
    ...(key === 'participant' ? { width: 'min(440px, calc(100vw - 32px))' } : {})
  }
})
// The page-header filters (embedded) fold into chips in two cases (user decision 2026-12-17): short
// windows (height ≤ 720) always, so the main comparison stays on the first screen at 840×600; other
// windows once the page has scrolled down, unfolding again at the top. Hiding the bar moves focus
// that was inside it to 「筛选」 (watch on controlsVisible below).
const shortWindow = useMediaQuery('(max-height: 720px)')
// Third case: the page header is one 34px row, so the bar also folds whenever its controls would not
// fit on one line in the header (measured; see measureRow below).
const overflowFolded = ref(false)
const folded = computed(
  () =>
    Boolean(props.embedded) &&
    (shortWindow.value || Boolean(props.scrollFolded) || overflowFolded.value)
)
const controlsVisible = computed(() => !(props.compact || folded.value) || expanded.value)
// Controls in the page-header row are small (28) so the header stays 34 like original Akari; the
// folded panel under the header keeps the regular 34 controls (design-spec 3.4).
const rowSize = computed(() => (props.embedded && folded.value ? 'medium' : 'small'))
const foldedSummary = ref<HTMLElement | null>(null)
let sequence = 0
function cancelMotion() {
  sequence++
  filterMotion.cancel()
  advancedShown.value = advanced.value
}
function closeMenus() {
  for (const key of Object.keys(menus) as (keyof typeof menus)[]) menus[key] = false
  sampleOpen.value = false
}
function returnFocus(region: HTMLElement | null, button: InstanceType<typeof NButton> | null) {
  if (typeof document !== 'undefined' && region?.contains(document.activeElement))
    (button?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })
}
// Naive focuses a button on mousedown. Retire only that pointer focus on exit;
// keyboard activation keeps the native focus indication and tab order.
let advancedPointerClick = false
function releaseAdvancedPointerFocus(event: MouseEvent) {
  if (!advancedPointerClick) return
  advancedPointerClick = false
  const button = event.currentTarget as HTMLElement
  button.blur()
}
function toggleAdvanced(event?: MouseEvent) {
  advancedPointerClick = (event?.detail ?? 0) > 0
  if (advanced.value) returnFocus(advancedControls.value, advancedButton.value)
  advanced.value = !advanced.value
}
function toggleCompact() {
  if (expanded.value) returnFocus(controls.value, compactButton.value)
  expanded.value = !expanded.value
}
// Each chip opens the panel with focus on its own control.
const chipControls: Record<string, string> = {
  sample: '.member-analysis-filters__sample-trigger',
  sameTeam: '.member-analysis-filters__select--same-team',
  query: '.member-analysis-filters__query',
  side: '.member-analysis-filters__select--side',
  outcome: '.member-analysis-filters__select--outcome',
  patch: '.member-analysis-filters__select--patch',
  participant: '.member-analysis-filters__select--member',
  role: '.member-analysis-filters__select--role',
  champion: '.member-analysis-filters__select--champion',
  duration: '.member-analysis-filters__duration-range',
  date: '.member-analysis-filters__date'
}
async function openFolded(key?: string) {
  if (props.disabled) return
  expanded.value = true
  advanced.value = true
  await nextTick()
  const root = controls.value
  // The panel starts at the filters' left edge; keep it inside the window's right margin.
  const left = root?.parentElement?.getBoundingClientRect().left ?? 0
  if (root) root.style.width = `${Math.max(280, Math.min(720, window.innerWidth - left - 24))}px`
  const target = key ? root?.querySelector<HTMLElement>(chipControls[key] ?? '') : null
  const focusable = (element: HTMLElement | null | undefined) =>
    element?.matches('input, button, [tabindex]')
      ? element
      : element?.querySelector<HTMLElement>('input, button, [tabindex]:not([tabindex="-1"])')
  ;(focusable(target) ?? focusable(root))?.focus({ preventScroll: true })
}
function closeFolded() {
  if (!expanded.value) return
  returnFocus(controls.value, compactButton.value)
  expanded.value = false
  advanced.value = false
}
function onPanelEscape(event: KeyboardEvent) {
  if (!folded.value || !expanded.value) return
  // An open menu or the sample editor closes first.
  if (sampleOpen.value || Object.values(menus).some(Boolean)) return
  event.stopPropagation()
  closeFolded()
}
onClickOutside(
  controls,
  () => {
    if (folded.value && expanded.value) closeFolded()
  },
  { ignore: [foldedSummary, '.v-binder-follower-container', '.n-popover'] }
)
watch(folded, () => {
  expanded.value = false
  advanced.value = false
})
type FilterChip = { key: string; label: string; clear?: () => void }
const chips = computed<FilterChip[]>(() => {
  const filters = store.filters
  const label = (options: { label: string; value: string }[], value: string) =>
    options.find((option) => option.value === value)?.label ?? value
  const list: FilterChip[] = [{ key: 'sample', label: sampleLabel.value }]
  if (store.effectiveFilters.minimumSameTeam !== store.defaultMinimumSameTeam)
    list.push({
      key: 'sameTeam',
      label: sameTeamScopeLabel(store.effectiveFilters.minimumSameTeam),
      clear: () => {
        delete store.filters.minimumSameTeam
      }
    })
  if (filters.query)
    list.push({ key: 'query', label: filters.query, clear: () => (store.filters.query = '') })
  if (store.analysisSide !== 'all')
    list.push({
      key: 'side',
      label: label(sideOptions.value, store.analysisSide),
      clear: () => (store.analysisSide = 'all')
    })
  if (filters.patch !== 'all')
    list.push({ key: 'patch', label: filters.patch, clear: () => (store.filters.patch = 'all') })
  if (filters.participant !== 'all')
    list.push({
      key: 'participant',
      label: filters.participant,
      clear: () => (store.filters.participant = 'all')
    })
  if (filters.matchRole !== 'all')
    list.push({
      key: 'role',
      label: label(roleOptions.value, filters.matchRole),
      clear: () => (store.filters.matchRole = 'all')
    })
  if (filters.champion !== 'all')
    list.push({
      key: 'champion',
      label: label(championOptions.value, filters.champion),
      clear: () => (store.filters.champion = 'all')
    })
  if (filters.outcome !== 'all')
    list.push({
      key: 'outcome',
      label: label(outcomeOptions.value, filters.outcome),
      clear: () => (store.filters.outcome = 'all')
    })
  if (filters.durationMin != null || filters.durationMax != null)
    list.push({
      key: 'duration',
      label: `${uiText('filterDuration')} ${filters.durationMin ?? ''}–${filters.durationMax ?? ''}`,
      clear: () => {
        store.filters.durationMin = null
        store.filters.durationMax = null
      }
    })
  if (filters.dateFrom || filters.dateTo)
    list.push({
      key: 'date',
      label: `${filters.dateFrom || ''}–${filters.dateTo || ''}`,
      clear: () => {
        store.filters.dateFrom = ''
        store.filters.dateTo = ''
      }
    })
  return list
})
watch(
  advanced,
  async (open) => {
    const token = ++sequence
    const fresh = !advancedShown.value
    advancedShown.value = true
    if (!open) {
      returnFocus(advancedControls.value, advancedButton.value)
      closeMenus()
    }
    await nextTick()
    if (token !== sequence) return
    if (!controlsVisible.value) {
      cancelMotion()
      return
    }
    filterMotion.run(advancedControls.value, advancedContent.value, open, fresh, () => {
      advancedShown.value = advanced.value
    })
  },
  { flush: 'sync' }
)
watch(
  controlsVisible,
  async (visible) => {
    cancelMotion()
    if (!visible) {
      const hadFocus =
        typeof document !== 'undefined' && controls.value?.contains(document.activeElement)
      closeMenus()
      await nextTick()
      if (hadFocus && !controlsVisible.value)
        (compactButton.value?.$el as HTMLElement | undefined)?.focus({ preventScroll: true })
    }
  },
  { flush: 'sync' }
)
watch(reducedMotion, cancelMotion)
watch(
  () => props.disabled,
  () => {
    cancelMotion()
    closeMenus()
  }
)
function dispose() {
  cancelMotion()
  closeMenus()
}
onDeactivated(dispose)
onBeforeUnmount(dispose)
const patchVersionCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})
const activeAdvanced = computed(
  () =>
    [
      store.filters.participant,
      store.filters.matchRole,
      store.filters.champion,
      store.filters.outcome
    ].filter((value) => value !== 'all').length +
    [
      store.filters.durationMin,
      store.filters.durationMax,
      store.filters.dateFrom,
      store.filters.dateTo
    ].filter(Boolean).length
)
// Collapsed advanced filters that are in use: the trigger takes the filled (secondary) look, no count.
const advancedMarked = computed(() => !advanced.value && activeAdvanced.value > 0)
const activeFilters = computed(
  () =>
    activeAdvanced.value +
    Number(store.filters.patch !== 'all') +
    Number(Boolean(store.filters.query)) +
    Number(store.analysisSide !== 'all') +
    Number(store.effectiveFilters.minimumSameTeam !== store.defaultMinimumSameTeam)
)
// Width the expanded row needs on one line, measured whenever it is shown; 「清除筛选」 kept apart
// because it comes and goes with the conditions. Folded, the stored widths decide when it fits again,
// with 16px to spare so the bar does not flip back and forth at the boundary.
const filtersRoot = ref<HTMLElement | null>(null)
const rowWidths = { base: 0, clear: 0 }
let rowFrame = 0
function measureRow() {
  rowFrame = 0
  const root = filtersRoot.value
  const row = controls.value
  if (!props.embedded || !root || !row || !root.isConnected) return
  const available = root.clientWidth
  if (!available) return
  if (!folded.value) {
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0
    let base = -gap
    let clear = 0
    for (const item of Array.from(row.children) as HTMLElement[]) {
      if (item === advancedControls.value || !item.offsetWidth) continue
      const width = item.getBoundingClientRect().width + gap
      if (item.classList.contains('member-analysis-filters__clear')) clear = width
      else base += width
    }
    rowWidths.base = base
    if (clear) rowWidths.clear = clear
  }
  if (!rowWidths.base) return
  const needed = rowWidths.base + (activeFilters.value ? rowWidths.clear : 0)
  overflowFolded.value = overflowFolded.value ? available < needed + 16 : available < needed - 0.5
}
function scheduleRowMeasure() {
  if (typeof requestAnimationFrame === 'undefined' || rowFrame) return
  rowFrame = requestAnimationFrame(measureRow)
}
useResizeObserver(filtersRoot, scheduleRowMeasure)
useResizeObserver(controls, scheduleRowMeasure)
watch([activeFilters, folded, advanced, () => uiLocale()], () => nextTick(scheduleRowMeasure))
onBeforeUnmount(() => {
  if (rowFrame) cancelAnimationFrame(rowFrame)
})
const sameTeamOptions = computed(() =>
  ([5, 4, 3] as const).map((value) => ({
    label: sameTeamScopeLabel(value),
    value,
    disabled: value < store.defaultMinimumSameTeam
  }))
)
const { games: scopeSample, selection } = useMemberAnalysisData()
// The page header shows the sample composition in its data information popover, only when the
// same-team scope also admits 3- or 4-member games.
const emit = defineEmits<{ composition: [text: string | null] }>()
const sampleComposition = computed(() => {
  if (store.effectiveFilters.minimumSameTeam >= 5) return null
  const counts = { 3: 0, 4: 0, 5: 0 }
  for (const game of scopeSample.value) counts[game.sameTeamMemberCount ?? 5]++
  return uiText('filterSameTeamComposition', { three: counts[3], four: counts[4], five: counts[5] })
})
watch(sampleComposition, (text) => emit('composition', text), { immediate: true })
onBeforeUnmount(() => emit('composition', null))
const availableSamples = computed(() => selection.value.availableSampleCount)
const sampleOpen = ref(false)
const sampleDraft = ref('')
const sampleButton = ref<InstanceType<typeof NButton> | null>(null)
const sampleInput = ref<InstanceType<typeof NInput> | null>(null)
const allSamplesButton = ref<InstanceType<typeof NButton> | null>(null)
const sampleEditorId = useId()
const sampleInputId = useId()
const sampleHintId = useId()
const sampleLabel = computed(() =>
  store.sampleSize === 'all'
    ? uiText('filterAllSamples')
    : uiText('filterRecentGames', { count: store.sampleSize })
)
const validSampleDraft = computed(() => {
  const draft = sampleDraft.value.trim()
  const count = Number(draft)
  return (
    /^\d+$/.test(draft) &&
    Number.isSafeInteger(count) &&
    count >= 1 &&
    count <= availableSamples.value
  )
})
async function setSampleOpen(open: boolean) {
  if (open && (props.disabled || !controlsVisible.value)) return
  if (open) {
    const available = availableSamples.value
    const current = store.sampleSize === 'all' ? available : store.sampleSize
    sampleDraft.value = available ? String(Math.min(current, available)) : ''
  }
  sampleOpen.value = open
  if (open) {
    await nextTick()
    if (!sampleOpen.value) return
    if (availableSamples.value) {
      sampleInput.value?.focus()
      sampleInput.value?.select()
    } else {
      focusButton(allSamplesButton.value)
    }
  }
}
function focusButton(button: InstanceType<typeof NButton> | null) {
  const element = button?.$el as HTMLElement | undefined
  element?.focus({ preventScroll: true })
}
function dismissSample() {
  if (!sampleOpen.value) return
  sampleOpen.value = false
  focusButton(sampleButton.value)
}
function applySample() {
  if (props.disabled || !validSampleDraft.value) return
  store.sampleSize = Number(sampleDraft.value)
  dismissSample()
}
function submitSampleOnEnter(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  applySample()
}
function useAllSamples() {
  if (props.disabled) return
  store.sampleSize = 'all'
  dismissSample()
}
const sideOptions = computed(() => [
  { label: uiText('filterAllSides'), value: 'all' },
  { label: uiText('filterBlueOnly'), value: 'Blue' },
  { label: uiText('filterRedOnly'), value: 'Red' }
])
const outcomeOptions = computed(() => [
  { label: uiText('filterAllOutcomes'), value: 'all' },
  { label: uiText('matchWin'), value: 'win' },
  { label: uiText('matchLoss'), value: 'loss' }
])
const roleOptions = computed(() => [
  { label: uiText('versionTrendAllRoles'), value: 'all' },
  { label: uiText('tierTop'), value: 'TOP' },
  { label: uiText('tierJungle'), value: 'JUNGLE' },
  { label: uiText('tierMiddle'), value: 'MIDDLE' },
  { label: uiText('tierBottom'), value: 'BOTTOM' },
  { label: uiText('tierSupport'), value: 'UTILITY' }
])
const patchOptions = computed(() => [
  { label: uiText('filterAllPatches'), value: 'all' },
  ...Array.from(
    new Set([
      ...(store.overview?.games.map((game) => game.patch) ?? []),
      ...(store.filters.patch === 'all' ? [] : [store.filters.patch])
    ])
  )
    .sort((a, b) => patchVersionCollator.compare(b, a))
    .map((patch) => ({ label: patch, value: patch }))
])
const participantOptions = computed(() => [
  { label: uiText('scatterAllMembers'), value: 'all' },
  ...Array.from(
    new Set(store.overview?.games.flatMap((game) => game.players.map((row) => row.player)) ?? [])
  )
    .sort((a, b) => a.localeCompare(b, uiLocale()))
    .map((value) => ({ label: value, value }))
])
// Canonical values remain untouched; labels follow the client's names (one name set site-wide).
const championOptions = computed(() => [
  { label: uiText('filterAllChampions'), value: 'all' },
  ...Array.from(
    new Set(store.overview?.games.flatMap((game) => game.players.map((row) => row.champion)) ?? [])
  ).map(championOption)
])
</script>

<style scoped>
.member-analysis-filters {
  display: flex;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 8px 24px;
  border-bottom: 1px solid rgb(var(--la-card-border-rgb) / 0.12);
  background: color-mix(in srgb, var(--la-card-muted-surface) 38%, transparent);
}

.member-analysis-filters__query {
  width: clamp(200px, 28vw, 320px);
}
.member-analysis-filter-controls {
  display: contents;
}
.compact-filter-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  min-width: 0;
  font-size: 12px;
  line-height: 1.5;
}
.member-analysis-filters__advanced-shell {
  width: 100%;
  min-width: 0;
  contain: layout style;
}
.member-analysis-filters__advanced {
  display: flex;
  width: 100%;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 2px;
}

/* One width per kind of dropdown, shared with every page (member-analysis-visuals.css). */
.member-analysis-filters__select {
  --filter-select-width: 128px;
  width: var(--filter-select-width);
}
.member-analysis-filters__select--side {
  --filter-select-width: var(--ma-select-side);
}
.member-analysis-filters__select--outcome {
  --filter-select-width: var(--ma-select-outcome);
}
.member-analysis-filters__select--patch {
  --filter-select-width: var(--ma-select-patch);
}
.member-analysis-filters__select--member {
  --filter-select-width: var(--ma-select-member);
}
.member-analysis-filters__select--role {
  --filter-select-width: var(--ma-select-role);
}
.member-analysis-filters__select--champion {
  --filter-select-width: var(--ma-select-champion);
}

.member-analysis-filters__duration {
  width: 116px;
}
.member-analysis-filters__date {
  width: 145px;
}

.member-analysis-filters__duration-range {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-width: 0;
}
.member-analysis-filters__duration-range > .member-analysis-filters__duration {
  flex: 0 0 180px;
  width: 180px;
  min-width: 180px;
}

@media (max-width: 760px) {
  .member-analysis-filters {
    flex-wrap: wrap;
    padding: 8px 16px;
  }

  .member-analysis-filters__query {
    width: 100%;
  }

  .member-analysis-filters__select {
    width: calc(33.333% - 5px);
    min-width: 104px;
  }

  .member-analysis-filters__advanced {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .member-analysis-filters__advanced > * {
    width: 100%;
  }
  .member-analysis-filters__duration-range {
    grid-column: 1 / -1;
  }
}
/* The same controls live in the header's middle grid column. No duplicate bar,
   sticky owner or hidden field: a narrow column wraps before actions overflow. */
.member-analysis-filters--embedded {
  width: 100%;
  padding: 0;
  gap: 6px;
  border: 0;
  background: transparent;
}
.member-analysis-filters--embedded
  > .member-analysis-filter-controls
  > .member-analysis-filters__query {
  flex: 0 1 240px;
  width: 240px;
  min-width: 180px;
  max-width: 300px;
}
.member-analysis-filters--embedded
  > .member-analysis-filter-controls
  > .member-analysis-filters__select {
  flex: 0 0 var(--filter-select-width);
  width: var(--filter-select-width);
  min-width: var(--filter-select-width);
}
.member-analysis-filters--embedded > .member-analysis-filter-controls > :deep(.n-button) {
  flex-shrink: 0;
}
.member-analysis-filters__sample-trigger {
  min-width: 128px;
}
.member-analysis-filters--embedded .member-analysis-filters__sample-trigger {
  min-width: 152px;
}
.member-analysis-filters__sample-editor {
  display: grid;
  gap: 8px;
  width: min(224px, calc(100vw - 52px));
}
.member-analysis-filters__sample-editor > span {
  font-size: 12px;
}
.member-analysis-filters__sample-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: end;
  gap: 8px;
}
.member-analysis-filters__select.member-analysis-filters__select--same-team,
.member-analysis-filters--embedded
  > .member-analysis-filter-controls
  > .member-analysis-filters__select--same-team {
  flex: 0 0 164px;
  width: 164px;
  min-width: 164px;
}

/* Folded header (short windows): one row of chips and 「筛选」; the controls open as a panel under the
   header, every filter shown, changes apply at once. */
.member-analysis-filters--folded {
  position: relative;
}
.folded-filter-summary {
  display: flex;
  min-width: 0;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
}
.folded-filter-summary > :deep(.n-button) {
  flex: none;
}
.folded-filter-chips {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
}
.folded-filter-chips::-webkit-scrollbar {
  display: none;
}
.folded-filter-chip {
  display: inline-flex;
  flex: none;
  height: 28px;
  box-sizing: border-box;
  align-items: center;
  border: 1px solid var(--ma-grid-strong);
  border-radius: 6px;
  color: var(--la-color-text-primary);
  font-size: 14px;
  white-space: nowrap;
}
.folded-filter-chip button {
  display: inline-flex;
  height: 100%;
  align-items: center;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.folded-filter-chip button:hover {
  background: var(--ma-hover);
}
.folded-filter-chip__remove {
  margin-left: -4px;
  padding: 0 6px !important;
  color: var(--ma-muted) !important;
}
.member-analysis-filters--folded > .member-analysis-filter-controls--panel {
  position: absolute;
  z-index: 20;
  top: calc(100% + 8px);
  left: 0;
  display: flex;
  box-sizing: border-box;
  width: min(720px, calc(100vw - 48px));
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--ma-grid-strong);
  border-radius: var(--ma-radius-control);
  background: var(--la-color-bg-primary);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.28);
}
.member-analysis-filters--folded
  > .member-analysis-filter-controls--panel
  > .member-analysis-filters__select {
  flex: 0 0 var(--filter-select-width);
  width: var(--filter-select-width);
}
.member-analysis-filters--folded
  > .member-analysis-filter-controls--panel
  > .member-analysis-filters__select--same-team {
  flex-basis: 164px;
  width: 164px;
}
.member-analysis-filters--folded
  > .member-analysis-filter-controls--panel
  > .member-analysis-filters__query {
  flex: 0 1 240px;
  width: 240px;
}
</style>

<!-- The select menu is teleported; constrain only this member-name popup. -->
<style>
.member-analysis-filter-menu.member-analysis-participant-menu
  .n-base-select-option
  .n-base-select-option__content {
  min-width: 0;
  overflow: visible;
  overflow-wrap: anywhere;
  text-overflow: clip;
  white-space: normal;
}
</style>
