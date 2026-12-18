<template>
  <article class="draft-card" :class="{ unavailable }">
    <span v-if="slotLabel" class="champion-slot"
      ><PositionIcon
        v-if="slotRole"
        :position="draftRolePosition(slotRole)"
        class="slot-role-icon"
        aria-hidden="true"
      /><span>{{ slotLabel }}</span></span
    >
    <div class="card-name">
      <ChampionIcon
        v-if="championId"
        :champion-id="championId"
        class="portrait"
        aria-hidden="true"
      />
      <span v-else class="portrait placeholder" aria-hidden="true">—</span>
      <div class="name-text">
        <strong class="ma-group-title">{{
          championId ? name : t('championPool.bp.waitingPick')
        }}</strong>
        <small v-if="status" class="status">{{ status }}</small>
      </div>
    </div>
    <div v-if="championId" class="card-body">
      <!-- A value cell shows the number, a blank while it loads, or 「—」 (design-spec §4.6). -->
      <dl>
        <div>
          <dt>{{ t('championPool.bp.opggWin') }}</dt>
          <dd>
            <template v-if="winText">
              <span :class="toneClass(shownWinTone)">{{ winText }}</span
              ><span v-if="shownWinTone" class="sr-only">{{ toneText(shownWinTone) }}</span
              ><small v-if="winGames != null">{{ gamesText(winGames) }}</small>
            </template>
            <span v-else class="state-text">{{ winNote ?? NO_VALUE }}</span>
          </dd>
        </div>
        <div>
          <dt>{{ t('championPool.bp.historyWin') }}</dt>
          <dd>
            <template v-if="history?.state === 'ready'">
              <span :class="toneClass(historyTone)">{{
                percent(history.wins / history.games)
              }}</span
              ><span v-if="historyTone" class="sr-only">{{ toneText(historyTone) }}</span
              ><small>{{ gamesText(history.games) }}</small>
            </template>
            <span v-else class="state-text">{{
              history?.state === 'loading' ? BLANK : NO_VALUE
            }}</span>
          </dd>
        </div>
        <!-- Only with an opponent: lane kill rate is against that champion. -->
        <div v-if="laneKillText || laneKillNote">
          <dt :title="t('opgg.champion.laneKillRateDescription')">
            {{ t('championPool.bp.laneKill') }}
          </dt>
          <dd>
            <template v-if="laneKillText">
              <span :class="toneClass(shownLaneKillTone)">{{ laneKillText }}</span
              ><span v-if="shownLaneKillTone" class="sr-only">{{
                toneText(shownLaneKillTone)
              }}</span>
            </template>
            <span v-else class="state-text">{{ laneKillNote }}</span>
          </dd>
        </div>
      </dl>
      <div v-if="tags.length" class="tags">
        <span v-for="tag in tags" :key="tag" class="champion-tag">{{ tag }}</span>
      </div>
      <DraftDurationCurve v-if="duration && !unavailable" :duration="duration" />
    </div>
  </article>
</template>

<script setup lang="ts">
import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import type { DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { useTranslation } from 'i18next-vue'
import { computed } from 'vue'

import '../member-analysis/member-analysis-visuals.css'
import { formatMetric } from '../member-analysis/metric-defs'
import DraftDurationCurve from './DraftDurationCurve.vue'
import type { DraftHistoryCell } from './draft-history'
import {
  type DraftDurationStatus,
  type RateTone,
  rateTone,
  WIN_RATE_EVEN_BAND
} from './draft-metrics'
import { draftRolePosition } from './select-renderers'

const props = defineProps<{
  championId: number | null
  name?: string
  slotLabel?: string
  /** Only a known lane gets a glyph; an unknown slot keeps its text label alone. */
  slotRole?: DraftRole | null
  status?: string
  winText?: string
  /**
   * Shown instead of a missing `winText`: a no-break space while it loads, 「—」 otherwise
   * (the default). Never a sentence: the page shows loading and failure once (design-spec §8).
   */
  winNote?: string
  winGames?: number | null
  history?: DraftHistoryCell
  laneKillText?: string
  /** Same as `winNote` for the lane kill rate; the row exists only with an opponent. */
  laneKillNote?: string
  winTone?: RateTone
  laneKillTone?: RateTone
  tags: string[]
  duration?: DraftDurationStatus
  /** Banned or already picked: grey portrait, uncoloured values and no duration curve. */
  unavailable?: boolean
}>()
const { t } = useTranslation()
const NO_VALUE = formatMetric(null)
// Keeps the row its height while a value loads.
const BLANK = '\u00a0'
const percent = (value: number) => formatMetric(value, 'pct')
// A card that cannot be picked shows its numbers without judging them.
const shownWinTone = computed(() => (props.unavailable ? null : props.winTone))
const shownLaneKillTone = computed(() => (props.unavailable ? null : props.laneKillTone))
// Same rule as the OP.GG win rate: both are this champion's win rate in this position.
const historyTone = computed(() =>
  props.history?.state === 'ready' && !props.unavailable
    ? rateTone(props.history.wins / props.history.games, WIN_RATE_EVEN_BAND)
    : null
)
// Rates are values: favorable green, unfavorable red. Blue/red stays for sides and results.
const TONE_CLASSES = {
  favorable: 'text-green-800 dark:text-green-300',
  unfavorable: 'text-red-700 dark:text-red-300'
} as const
const toneClass = (tone?: RateTone) => (tone ? TONE_CLASSES[tone] : undefined)
const toneText = (tone: NonNullable<RateTone>) => t('championPool.bp.tone.' + tone)
// 18,657 场: the count picks the plural form, the grouped number is what is shown.
const gamesText = (count: number) =>
  t('championPool.bp.sampleGames', { count, games: formatMetric(count, 'int') })
</script>

<style scoped>
.draft-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--ma-grid, rgb(var(--la-card-border-rgb) / 0.14));
  border-radius: 8px;
  background: var(--la-card-surface-90);
}
/* Fills the height the grid row gives the card, so the curves of one row line up at the bottom. */
.card-body {
  flex: 1;
  display: flex;
  flex-direction: column;
}
/* Banned or already picked: only the portrait turns grey; every text stays readable. */
.unavailable .portrait {
  filter: grayscale(1);
  opacity: 0.5;
}
.card-name {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-wrap: anywhere;
}
.name-text {
  display: grid;
  min-width: 0;
  line-height: 1.4;
}
.status {
  color: var(--ma-muted, inherit);
}
.portrait {
  width: var(--ma-champion-size-tile);
  height: var(--ma-champion-size-tile);
  flex: none;
  border-radius: var(--ma-champion-portrait-radius);
}
.placeholder {
  box-sizing: border-box;
  display: grid;
  place-items: center;
  border: 1px dashed currentColor;
}
.champion-slot {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  margin-bottom: 8px;
}
.slot-role-icon {
  font-size: 16px;
  flex: none;
}
/* A teammate's Riot ID can be longer than a narrow card. */
.champion-slot > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
dl {
  display: grid;
  gap: 4px;
  margin: 8px 0 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
/* One line per item: label left, value right. Only a card too narrow for both (a five-wide row
   in a small window) moves the value under its label. */
dl div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px;
}
/* Labels and game counts are secondary text (design-spec §3.3). */
dt {
  color: var(--ma-muted, inherit);
}
/* Main metric values are 14 (design-spec §8 BP 推荐); labels and notes stay 12. */
dd {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  text-align: end;
}
small {
  display: block;
  font-size: 12px;
  font-weight: normal;
}
dd small {
  display: inline-block;
  margin-inline-start: 4px;
  color: var(--ma-muted, inherit);
}
.state-text {
  font-weight: normal;
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
  font-size: 12px;
}
/* The curve keeps to the bottom of the card, 8 below what is above it. */
.card-body > :deep(.duration-curve) {
  margin-top: auto;
  padding-top: 8px;
}
/* Info-only tag (design-spec §3.4): 20 high, 12 type, light fill, no border. */
.champion-tag {
  box-sizing: border-box;
  height: var(--ma-tag-height);
  padding: 0 6px;
  border-radius: var(--ma-radius-tag);
  background: var(--la-card-muted-surface);
  font-size: 12px;
  line-height: var(--ma-tag-height);
}
</style>
