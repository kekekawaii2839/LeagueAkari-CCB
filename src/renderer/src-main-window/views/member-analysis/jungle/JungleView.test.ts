import I18nextVue from 'i18next-vue'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import { compile } from '@vue/compiler-dom'
import { transformWithEsbuild } from 'vite'
import * as Vue from 'vue'
// sort-imports-ignore
import '../test-i18n'
import { vi, beforeEach, expect, test } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { createRenderer, createSSRApp, defineComponent, h, nextTick, ref, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { i18next } from '@renderer-shared/i18n'
import { aggregateJungle } from '../analytics'
import { jungleMetricHelp, jungleMetricName } from './table'
import JungleView from '../JungleView.vue'
import JungleCampTable from './JungleCampTable.vue'
import JungleCells from './JungleCells.vue'
import { jungleEvidence, evidenceKey } from './analysis'
vi.mock('naive-ui', () => ({
  NButton: defineComponent({
    setup(_props, { attrs, slots }) {
      return () => h('button', attrs, slots.default?.())
    }
  }),
  NIcon: () => h('i', { class: 'icon' }),
  NTab: (props: Record<string, any>) =>
    h('button', { ...props, 'data-group': props.name }, props.tab),
  NTabs: (props: { value: string }, { slots }: { slots: { default: () => unknown } }) =>
    h('div', { 'data-current-group': props.value }, slots.default?.() as any),
  NSwitch: () => null
}))
vi.mock('../MetricHelp.vue', () => ({
  default: (props: { label: string; definition: string }) =>
    h('metric-help', { label: props.label, definition: props.definition })
}))
vi.mock('../MemberProfileAvatar.vue', () => ({
  default: (props: any) => h('profile-avatar', props)
}))
const data = vi.hoisted(() => ({ jungle: null as any, games: null as any }))
vi.mock('../useMemberAnalysisData', () => ({ useMemberAnalysisData: () => data }))
const game = (camp: string | null, own: boolean | null, side = 'Blue'): MemberAnalysisGame =>
  ({
    side,
    win: false,
    dragon15Diff: 0,
    grub15Diff: 0,
    objectiveFight15Diff: 0,
    players: [
      {
        player: 'A#X',
        role: 'JUNGLE',
        minutes: 30,
        cs: 0,
        gold: 10000,
        objectiveDamage: 0,
        gd10: 0,
        gd15: null,
        xpd15: null
      }
    ],
    jungle: {
      player: 'A#X',
      startCamp: camp,
      startCampOwn: own,
      level3Gank: false,
      level4Gank: false,
      topGanks: 0,
      midGanks: 0,
      botGanks: 0,
      topZoneWeight: 0,
      midZoneWeight: 0,
      botZoneWeight: 0,
      totalZoneWeight: 0,
      gotFirstDragon: null,
      firstDragonTimeSec: null,
      dragons: 0,
      soloDragons: 0,
      voidgrubs: 0,
      heralds: 0,
      barons: 0
    }
  }) as MemberAnalysisGame
beforeEach(async () => {
  setActivePinia(createPinia())
  await i18next.changeLanguage('zh-CN')
  data.games = ref([game('red', true), game('blue', null, 'Red'), game(null, null)])
  data.jungle = ref(aggregateJungle(data.games.value))
})
const render = (component: any, props = {}) =>
  renderToString(createSSRApp({ render: () => h(component, props) }).use(I18nextVue, { i18next }))
test('jungle group switch retains four original group values and an accessible current selection', async () => {
  const text = await render(JungleView)
  expect(text).toContain('role="tablist" aria-label="打野分析类别"')
  expect(text).toContain('data-current-group="opening"')
  for (const group of ['opening', 'gank', 'objectives', 'development'])
    expect(text).toContain(`data-group="${group}"`)
  expect(text).toContain('早期抓人与方向')
  expect(text).toContain('aria-selected="true"')
})
test('opening rings keep known-owner and identified-camp denominators with unknowns outside', async () => {
  const text = await render(JungleView)
  // Ownership: one known owner of two identified camps; the unknown owner stays outside the ring
  // without a note or count (a ring leaves out what it cannot place).
  expect(text).toContain('开野归属：己方 100%，1 场；入侵 0%，0 场；场数 1')
  expect(text).not.toMatch(/不计入环|未计入|营地未知|归属未知 \d/)
  // One ring-center label for every opening ring; no per-ring denominator names.
  expect(text).not.toMatch(/可判定|可识别|观察场/)
  // No jungler/sample count line above the table.
  expect(text).not.toContain('名打野')
  expect(text).not.toContain('>未知<')
  // Camps: shares over two identified camps.
  expect(text).toContain('红BUFF 50%，1 场')
  expect(text).toContain('场数 2')
  // The legend appears once in the header and doubles as segment sort buttons.
  expect(text).toContain('开野归属 · 己方：按降序排序')
  expect(text).toContain('首营地构成 · 红BUFF：按降序排序')
  // No method button or method notes.
  expect(text).not.toContain('指标口径')
  expect(text).not.toContain('环心为该环有效场次')
  // The joint camp × ownership table moved to member details.
  expect(text).not.toMatch(/<th[^>]*scope="row"[^>]*>归属未知<\/th>/)
  expect(text).not.toContain('完整打野数据')
})
test('side breakdown layers each side ring with its own denominator in the member row', async () => {
  useMemberAnalysisStore().sideBreakdown = true
  const text = await render(JungleView)
  expect(text).toContain('蓝方')
  expect(text).toContain('红方')
  expect(text).toContain('蓝方 · 开野归属：己方 100%，1 场；入侵 0%，0 场；场数 1')
  expect(text).toContain('红方 · 开野归属：己方 —；入侵 —；场数 0')
  expect(text).toContain('蓝 2 场')
  expect(text).toContain('红 1 场')
  expect(text).not.toContain('完整打野数据')
})
test('complete camp details retain unknown camp count/share, genuine zero, and no-data missingness', async () => {
  const e = jungleEvidence(data.games.value).get(evidenceKey('A#X', '总计'))!
  const text = await render(JungleCampTable, { evidence: e, complete: true })
  expect(text).toMatch(/<th[^>]*scope="row"[^>]*>归属未知<\/th>/)
  expect(text).toContain('1 场')
  expect(text).toContain('50.0%')
  expect(text).toContain('0 场')
  expect(text).toContain('0.0%')
  const missing = jungleEvidence([game(null, null)]).get(evidenceKey('A#X', '总计'))!
  const noData = await render(JungleCampTable, { evidence: missing })
  expect(noData).toContain('—')
  expect(noData).not.toContain('无有效营地记录')
  expect(noData).not.toContain('0.0%')
  expect(noData).not.toContain('— 无可识别营地')
})
const cells = (games: MemberAnalysisGame[], group: string) => {
  const row = aggregateJungle(games).find((r) => r.sideLabel === '总计')!
  const evidence = jungleEvidence(games).get(evidenceKey('A#X', '总计'))!
  return render(JungleCells, { group, layers: [{ tone: 'total', row, evidence }] })
}
test('resource control shows values from computable games without coverage counts', async () => {
  const games = [game('red', true), game('blue', true), game('red', true)].map((sample, index) => ({
    ...sample,
    jungle: {
      ...sample.jungle!,
      firstDragonTimeSec: index === 0 ? 600 : null
    }
  }))
  const text = await cells(games, 'objectives')
  expect(text).not.toMatch(/有效 \d|缺失 \d/)
  expect(text).toContain('10:00')
  // A computed zero reads 0.
  expect(text).toContain('>0<')
})
test('all four comparisons omit redundant counts when every observation is available', async () => {
  const sample = game('red', true)
  const games = [
    {
      ...sample,
      players: sample.players.map((player) => ({ ...player, gd15: 0, xpd15: 0 })),
      jungle: {
        ...sample.jungle!,
        gotFirstDragon: true,
        firstDragonTimeSec: 600,
        topZoneWeight: 1,
        totalZoneWeight: 1
      },
      // 场均小龙 and 场均大龙 are the team's, from the match record.
      teamMetrics: {
        totalKills: 0,
        firstDragonTime: 600,
        firstTowerTime: null,
        dragons: 1,
        barons: 0,
        dragonSouls: 0,
        elderDragons: 0
      }
    }
  ]
  for (const group of ['opening', 'gank', 'objectives', 'development']) {
    const text = await cells(games, group)
    expect(text).not.toContain('1/1 场')
    expect(text).not.toContain('归属未知 0 场')
    expect(text).not.toContain('—')
  }
})
test('gank and development keep overlapping rates, exact zero and independent snapshot missingness', async () => {
  const gank = await cells(data.games.value, 'gank')
  expect(gank).toMatch(/(^|[^\d.])0%/)
  expect(gank).not.toContain('场有区域观察')
  // Lane ganks: a true zero total is shown as zero, with no invented direction.
  expect(gank).toContain('分路抓人：上路 0；中路 0；下路 0；合计 0 次/场')
  expect(gank).not.toContain('权重分母')
  const dev = await cells(data.games.value, 'development')
  // The unit is in the metric's i, not after its value.
  expect(jungleMetricHelp('gd10')).toContain('金币')
  expect(dev).not.toMatch(/有效 \d|缺失 \d/)
  expect(dev).toContain('—')
})
test('table headers and details share one localized name per metric', async () => {
  const Probe = defineComponent({
    setup() {
      return () =>
        h('p', ['level3GankRate', 'gd10', 'teamDragonsPG'].map(jungleMetricName).join('|'))
    }
  })
  // The catalog's names: the jungle table shows the team's dragons as 场均小龙.
  expect(await render(Probe)).toContain('3级抓人率|对位经济差@10|场均小龙')
  await i18next.changeLanguage('en')
  expect(await render(Probe)).toContain('Level 3 gank rate|')
  expect(await render(Probe)).toContain('|Dragons per game')
})
test('English copy retains the same camp counts without unknown-owner notes', async () => {
  await i18next.changeLanguage('en')
  const text = await render(JungleView)
  expect(text).not.toContain('unknown ownership, not in the ring')
  expect(text).not.toContain('excluded')
  expect(text).toContain('Games: 1')
  expect(text).toContain('Games: 2')
  expect(text).not.toContain('1 games')
  expect(text).toContain('50%')
  expect(text).not.toMatch(/<th[^>]*scope="row"[^>]*>Unknown ownership<\/th>/)
})

test('configured member order and stable ordinal do not follow aggregate sample ranking', async () => {
  const other = {
    ...game('red', true),
    players: game('red', true).players.map((p) => ({ ...p, player: 'B#X' })),
    jungle: { ...game('red', true).jungle!, player: 'B#X' }
  }
  data.games.value.push(other)
  data.jungle.value = aggregateJungle(data.games.value)
  useMemberAnalysisStore().settings = {
    enabled: true,
    members: [
      { serverId: 'X', gameName: 'B', tagLine: 'X' },
      { serverId: 'X', gameName: 'A', tagLine: 'X' }
    ],
    historyDepth: 100,
    scanLimitPerMember: 2000,
    historyTag: 'ranked',
    storageLimitGiB: 10,
    opggEnabled: false
  }
  const text = await render(JungleView)
  expect(text.search(/class="member-name"[^>]*>B</)).toBeLessThan(
    text.search(/class="member-name"[^>]*>A</)
  )
  expect(text.search(/class="member-name"[^>]*>B</)).toBeGreaterThan(-1)
  expect(text).toContain('0 胜 / 1 负')
  // Members below five games stay listed without a separate small-sample tag.
  expect(text).toContain('0 胜 / 1 负')
  expect(text).not.toContain('少量样本')
})
test('empty sample has no fabricated member or camp comparison', async () => {
  data.games.value = []
  data.jungle.value = []
  const text = await render(JungleView)
  expect(text).toContain('当前条件下没有打野数据')
  expect(text).not.toContain('营地归属')
})

// A minimal Vue host exercises actual handlers without claiming browser layout acceptance.
class Host {
  props: Record<string, any> = {}
  text = ''
  parent: Host | null = null
  children: Host[] = []
  isConnected = true
  scrollTop = 0
  scrollLeft = 0
  focus = vi.fn()
  scrollIntoView = vi.fn()
  scrollTo = vi.fn()
  constructor(public type: string) {
    Vue.markRaw(this)
  }
  contains(target: Host): boolean {
    return this === target || this.children.some((child) => child.contains(target))
  }
  querySelector() {
    return null
  }
  closest() {
    let node: Host | null = this
    while (node) {
      if (node.props.class === 'member-analysis-scroll') return node
      node = node.parent
    }
    return null
  }
  getBoundingClientRect() {
    return { top: 0, height: 0 }
  }
}
const walk = (node: Host): Host[] => [node, ...node.children.flatMap(walk)]
const descriptor = parse(
  readFileSync(new URL('../JungleView.vue', import.meta.url), 'utf8')
).descriptor
JungleView.render = new Function(
  'Vue',
  (
    await transformWithEsbuild(
      compile(descriptor.template!.content, {
        mode: 'function',
        prefixIdentifiers: true,
        expressionPlugins: ['typescript'],
        bindingMetadata: compileScript(descriptor, { id: 'jungle-help-test' }).bindings
      }).code,
      'jungle-template.ts',
      { loader: 'ts' }
    )
  ).code
)(Vue)
function mountInteractive() {
  const renderer = createRenderer<Host, Host>({
    createElement: (type) => new Host(type),
    createComment: (text) => Object.assign(new Host('comment'), { text }),
    createText: (text) => Object.assign(new Host('text'), { text }),
    setText: (node, text) => {
      node.text = text
    },
    setElementText: (node, text) => {
      node.text = text
      node.children = []
    },
    patchProp: (node, key, _old, value) => {
      node.props[key] = value
    },
    parentNode: (node) => node.parent,
    nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
    insert(node, parent, anchor) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      node.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
    },
    remove(node) {
      if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
      node.isConnected = false
    }
  })
  const root = new Host('root')
  root.props.class = 'member-analysis-scroll'
  const app = renderer.createApp({ render: () => h(JungleView) })
  app.config.warnHandler = (message) => {
    // Child charts are SSR-only under this test transform; this host checks the parent handlers.
    if (!message.includes('missing template or render function')) throw new Error(message)
  }
  app.use(I18nextVue, { i18next })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  return { app, owner: root, all: () => walk(root) }
}

function stubHostDocument(reduced = false) {
  vi.stubGlobal('HTMLElement', Host)
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
}

test('inline member details reveal smoothly, cancellation stops the owner, and reduced motion skips animation', async () => {
  stubHostDocument()
  const fixture = mountInteractive()
  try {
    const expand = fixture.all().find((node) => node.props.class === 'member-trigger')!
    await expand.props.onClick({ currentTarget: expand, detail: 1 })
    const detail = fixture.all().find((node) => node.props.id === 'jungle-details')!
    expect(detail.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
    fixture.owner.scrollTop = 120
    await expand.props.onClick({ currentTarget: expand, detail: 1 })
    expect(fixture.owner.scrollTo).toHaveBeenCalledWith({ top: 120, left: 0, behavior: 'instant' })
    expect(fixture.all().some((node) => node.props.id === 'jungle-details')).toBe(false)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    await expand.props.onClick({ currentTarget: expand, detail: 0 })
    const reducedDetail = fixture.all().find((node) => node.props.id === 'jungle-details')!
    expect(reducedDetail.scrollIntoView).toHaveBeenCalledWith({
      block: 'start',
      behavior: 'instant'
    })
    expect(reducedDetail.focus).toHaveBeenCalledWith({ preventScroll: true })
  } finally {
    fixture.app.unmount()
    vi.unstubAllGlobals()
  }
})

test('repeated expansion then cancellation before render does not issue a stale detail scroll', async () => {
  stubHostDocument()
  const fixture = mountInteractive()
  try {
    const expand = fixture.all().find((node) => node.props.class === 'member-trigger')!
    const opening = expand.props.onClick({ currentTarget: expand, detail: 1 })
    const cancelling = expand.props.onClick({ currentTarget: expand, detail: 1 })
    await Promise.all([opening, cancelling])
    await nextTick()
    expect(fixture.all().some((node) => node.props.id === 'jungle-details')).toBe(false)
    expect(fixture.owner.scrollTo).not.toHaveBeenCalled()
  } finally {
    fixture.app.unmount()
    vi.unstubAllGlobals()
  }
})
test('Escape closes member details and restores their trigger', async () => {
  let keydown: (event: any) => void = () => {}
  vi.stubGlobal('HTMLElement', Host)
  vi.stubGlobal('document', {
    addEventListener: (_type: string, handler: typeof keydown) => {
      keydown = handler
    },
    removeEventListener: vi.fn()
  })
  const fixture = mountInteractive()
  try {
    // There is no definitions panel to toggle.
    expect(fixture.all().some((node) => node.props['aria-controls'] === 'jungle-method')).toBe(
      false
    )
    const member = fixture.all().find((node) => node.props.class === 'member-trigger')!
    await member.props.onClick({ currentTarget: member, detail: 0 })
    await nextTick()
    const details = fixture.all().find((node) => node.props.id === 'jungle-details')!
    keydown({ key: 'Escape', target: details, preventDefault: vi.fn() })
    await nextTick()
    expect(fixture.all().some((node) => node.props.id === 'jungle-details')).toBe(false)
    expect(member.focus).toHaveBeenCalledWith({ preventScroll: true })
  } finally {
    fixture.app.unmount()
    vi.unstubAllGlobals()
  }
})

test('jungle member identity uses the supplied profile icon at the table avatar size', async () => {
  const sample = {
    ...data.games.value[0],
    gameId: 940001,
    timestamp: 1,
    players: [
      { ...data.games.value[0].players[0], profileIconId: 0, profileIdentity: 'b'.repeat(64) }
    ]
  }
  useMemberAnalysisStore().overview = { games: [sample], publicationToken: 'B'.repeat(32) } as any
  const text = await render(JungleView)
  expect(text.match(/<profile-avatar[^>]+>/)?.[0]).toContain('icon-id="0"')
  // Every table's member avatar is 28 (design-spec §3.4).
  expect(text.match(/<profile-avatar[^>]+>/)?.[0]).toContain('size="28"')
  expect(text).toContain('member-trigger')
})
