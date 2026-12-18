// sort-imports-ignore
import '../test-i18n'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { i18next } from '@renderer-shared/i18n'
import I18nextVue from 'i18next-vue'
import { expect, test } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { aggregateJungle } from '../analytics'
import { jungleEvidence, evidenceKey } from './analysis'
import JungleMetric from './JungleMetric.vue'

function game(
  cs: number | null,
  gold: number | null,
  objectiveDamage: number | null,
  minutes: number
): MemberAnalysisGame {
  return {
    side: 'Blue',
    win: true,
    players: [{ player: 'Synthetic', role: 'JUNGLE', cs, gold, objectiveDamage, minutes }],
    jungle: { player: 'Synthetic', startCamp: null, startCampOwn: null }
  } as MemberAnalysisGame
}
async function renderMetric(games: MemberAnalysisGame[], metric: string) {
  await i18next.changeLanguage('zh-CN')
  const row = aggregateJungle(games)[0]
  const evidence = jungleEvidence(games).get(evidenceKey('Synthetic', '总计'))!
  return renderToString(
    createSSRApp({ render: () => h(JungleMetric, { row, evidence, metric }) }).use(I18nextVue, {
      i18next
    })
  )
}
test('efficiency values use the games that can be computed, without sample or missing counts', async () => {
  const games = [game(null, null, null, 50), game(0, 0, 0, 30), game(120, null, 300, 15)]
  const cs = await renderMetric(games, 'cspm')
  const gold = await renderMetric(games, 'gpm')
  const objective = await renderMetric(games, 'objectiveDamagePM')
  // A computed zero reads 0.
  expect(gold).toContain('>0<')
  for (const html of [cs, gold, objective]) {
    expect(html).not.toContain('总时长')
    expect(html).not.toMatch(/有效|缺失/)
  }
})
test('all-invalid efficiency still shows unavailable', async () => {
  for (const metric of ['cspm', 'gpm', 'objectiveDamagePM']) {
    const html = await renderMetric([game(null, null, null, 50)], metric)
    expect(html).toContain('—')
    expect(html).not.toMatch(/有效|缺失/)
    expect(html).not.toContain('总时长')
  }
})
