// sort-imports-ignore
import './test-i18n'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, test, vi } from 'vitest'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import CombinationTeamMetrics from './CombinationTeamMetrics.vue'
import { aggregateCombinationNativeMetrics } from './combination-native-metrics'
import { metricHelp } from './metrics'
vi.mock('./MetricHelp.vue', () => ({
  default: (props: any) => h('span', { 'data-definition': props.definition }, props.label)
}))
const game = (
  id: number,
  duration: number,
  kills: number | null,
  dragons: number | null
): MemberAnalysisGame => ({
  gameId: id,
  timestamp: Date.UTC(2026, 0, id),
  date: `2026-01-${String(id).padStart(2, '0')}`,
  patch: '16.1',
  side: 'Blue',
  win: true,
  roster: 'Synthetic team metric fixture',
  metricSemantics: 'current-v5',
  dragon15Diff: null,
  grub15Diff: null,
  objectiveFight15Diff: null,
  counterMean: null,
  upperGold15: null,
  botGold15: null,
  gold20Diff: null,
  tower20Diff: null,
  jungle: null,
  laneGankDeaths: null,
  eventDecision: null,
  duration,
  players: [],
  teamMetrics: {
    totalKills: kills,
    dragons,
    barons: null,
    dragonSouls: null,
    elderDragons: null,
    firstDragonTime: 300,
    firstTowerTime: null
  }
})
test('combination team panel shows team values and units without inline coverage', async () => {
  const games = [game(1, 1800, 30, 0), game(2, 2400, 50, null)]
  const html = await renderToString(createSSRApp(CombinationTeamMetrics, { games }))
  expect(html).toContain('组合对局指标')
  expect(html).toContain('血腥程度')
  // The catalog's i, and no unit after the value.
  expect(html).toContain(`data-definition="${metricHelp('bloodiness')}"`)
  expect(html).not.toMatch(/>\s*(击杀\/分钟|分:秒)\s*</)
  expect(html).toContain('1.14')
  expect(html).not.toMatch(/有效 \d+\/\d+ 场/)
  // An exact zero reads 0; the match duration reads 分:秒.
  expect(html).toContain('>0<')
  expect(html).not.toContain('0.00')
  expect(html).toMatch(/>\d+:\d{2}</)
  expect(html).not.toContain('每死承伤')
})
test('combination end gold difference is signed and toned as a value', async () => {
  const withGold = (id: number, goldDiffEnd: number | null) => {
    const value = game(id, 1800, 10, 0)
    return { ...value, teamMetrics: { ...value.teamMetrics!, goldDiffEnd } }
  }
  const render = (games: MemberAnalysisGame[]) =>
    renderToString(createSSRApp(CombinationTeamMetrics, { games }))
  const ahead = await render([withGold(1, 4000), withGold(2, -1000), withGold(3, null)])
  expect(ahead).toContain('终局经济差')
  // Whole gold with digit grouping, U+2212 for deficits, no unit suffix.
  expect(ahead).toMatch(/class="ma-positive"[^>]*>\+1,500</)
  expect(await render([withGold(1, -2400)])).toMatch(/class="ma-negative"[^>]*>−2,400</)
  expect(await render([withGold(1, 0)])).toMatch(/>0</)
  // An unavailable difference is shown as missing, without a tone.
  expect(await render([withGold(1, null)])).not.toMatch(/ma-(positive|negative)/)
})
test('an absent team enrichment is not an observed zero; known duration remains usable', () => {
  const games = [{ ...game(1, 1800, null, null), teamMetrics: undefined }]
  const result = aggregateCombinationNativeMetrics(games)
  expect(result.values.gameDuration).toBe(30)
  expect(result.values.teamDragonsPG).toBeNull()
})
