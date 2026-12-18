import { createInstance } from 'i18next'
import I18nextVue from 'i18next-vue'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { parse } from 'yaml'

import DraftChampionCard from './DraftChampionCard.vue'
import DraftDurationCurve from './DraftDurationCurve.vue'
import type { DraftDurationStatus } from './draft-duration'

vi.mock('@renderer-shared/components/widgets/ChampionIcon.vue', () => ({ default: () => null }))
// Server rendering has no document for Naive's popover layer; the closed popover is its trigger.
vi.mock('naive-ui', async (original) => ({
  ...(await original<typeof import('naive-ui')>()),
  NPopover: (_props: unknown, { slots }: { slots: { trigger?: () => unknown } }) =>
    slots.trigger?.()
}))

const i18next = createInstance()
beforeAll(async () => {
  const shell = new URL('../../../../shared/i18n/zh-CN/renderer/shell.yaml', import.meta.url)
  await i18next.init({
    lng: 'zh-CN',
    resources: { 'zh-CN': { translation: parse(readFileSync(shell, 'utf8')) } },
    interpolation: { escapeValue: false }
  })
})

const card = (props: Record<string, unknown>) =>
  renderToString(
    createSSRApp({
      render: () => h(DraftChampionCard, { championId: 103, name: '九尾妖狐', tags: [], ...props })
    }).use(I18nextVue, { i18next })
  )
// Visible and screen-reader text, without markup.
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|\u00a0/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()

const ready: DraftDurationStatus = { state: 'ready', rates: [0.53, 0.52, null, 0.43, 0.38] }

describe('BP recommendation card', () => {
  it('shows rates with grouped game counts and announces an edge', async () => {
    const html = text(
      await card({
        winText: '51.2%',
        winGames: 18657,
        winTone: 'favorable',
        history: { state: 'ready', games: 14, wins: 9 },
        laneKillText: '48.5%',
        laneKillTone: 'unfavorable',
        tags: ['主C', '魔法输出']
      })
    )
    expect(html).toContain('51.2% （己方优势） 18,657 场')
    expect(html).toContain('64.3% （己方优势） 14 场')
    expect(html).toContain('OP.GG 线杀率 48.5% （己方劣势）')
    expect(html).toContain('主C 魔法输出')
  })

  it('writes 「—」 for missing values and shows no tag line without tags', async () => {
    const html = text(await card({ history: { state: 'none' }, laneKillNote: '—' }))
    expect(html).toBe('九尾妖狐 OP.GG 胜率 — 玩家历史胜率 — OP.GG 线杀率 —')
    for (const state of ['failed', 'unavailable', 'missing'])
      expect(text(await card({ history: { state } }))).toContain('玩家历史胜率 —')
  })

  it('leaves value cells blank while they load, with no loading text', async () => {
    const html = text(
      await card({
        winNote: '\u00a0',
        laneKillNote: '\u00a0',
        history: { state: 'loading' },
        duration: { state: 'loading' }
      })
    )
    expect(html).toBe('九尾妖狐 OP.GG 胜率 玩家历史胜率 OP.GG 线杀率')
  })

  it('shows the lane kill row only with an opponent', async () => {
    expect(text(await card({ winText: '51.2%' }))).not.toContain('线杀率')
  })

  it('keeps a banned card readable but uncoloured and without a curve', async () => {
    const html = text(
      await card({
        status: '已禁用',
        unavailable: true,
        winText: '52.3%',
        winGames: 21033,
        winTone: 'favorable',
        history: { state: 'ready', games: 3, wins: 3 },
        duration: ready
      })
    )
    expect(html).toBe('九尾妖狐 已禁用 OP.GG 胜率 52.3% 21,033 场 玩家历史胜率 100.0% 3 场')
  })
})

describe('duration curve on a card', () => {
  it('names the chart 时长胜率 and labels ticks like the popover rows', async () => {
    const html = await renderToString(
      createSSRApp({
        render: () => h(DraftDurationCurve, { duration: ready, scale: { min: 0.38, max: 0.58 } })
      }).use(I18nextVue, { i18next })
    )
    expect(html).toContain('aria-label="时长胜率"')
    // 50% is labelled where it clears both ends of the axis.
    expect(text(html)).toBe('58.0% 50.0% 38.0% <25 分钟 40+ 分钟')
  })

  it('uses the card’s own rates when no other curve is on screen', async () => {
    // 50% sits too close to the 53.0% tick to be labelled; its dashed line still shows.
    expect(text(await card({ duration: ready }))).toContain('53.0% 38.0% <25 分钟')
  })

  it('writes 「—」 instead of a curve without data, and nothing while it loads', async () => {
    const without = text(await card({}))
    for (const state of ['missing', 'failed'])
      expect(text(await card({ duration: { state } }))).toBe(without + ' —')
    expect(text(await card({ duration: { state: 'loading' } }))).toBe(without)
  })
})
