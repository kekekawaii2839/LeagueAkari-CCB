// sort-imports-ignore
import './test-i18n'
import { readFileSync } from 'node:fs'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import { expect, test, vi } from 'vitest'
import ts from 'typescript'
import * as Vue from 'vue'
import { createRenderer, h, nextTick, ref } from 'vue'
import ChampionTierView from './ChampionTierView.vue'
import MemberTableIdentity from './MemberTableIdentity.vue'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'

const state = vi.hoisted(() => ({ games: null as any, navigateToMatch: vi.fn() }))
vi.mock('./useMemberAnalysisData', () => ({
  useMemberAnalysisData: () => ({ games: state.games })
}))
vi.mock('@main-window/shards/member-analysis/store', () => ({
  useMemberAnalysisStore: () => ({
    settings: { members: [] },
    navigateToMatch: state.navigateToMatch
  })
}))
vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({
    champions: { name: (id: number) => ['', 'Alpha', 'Beta', 'Gamma', 'Zeta', 'Theta'][id] }
  })
}))
vi.mock('@renderer-shared/shards/league-client/store', () => ({
  useLeagueClientStore: () => ({
    gameData: {
      champions: {
        1: { id: 1, name: 'Alpha' },
        2: { id: 2, name: 'Beta' },
        3: { id: 3, name: 'Gamma' },
        4: { id: 4, name: 'Zeta' },
        5: { id: 5, name: 'Theta' },
        60001: { id: 60001, name: 'Alpha', alias: 'Jade_Alpha' },
        60006: { id: 60006, name: 'Fallback', alias: 'Jade_Fallback' },
        60007: { id: 60007, name: 'ClassicOnly', alias: 'Jade_ClassicOnly' }
      }
    }
  })
}))
vi.mock('@renderer-shared/shards/extra-assets/store', () => ({
  useExtraAssetsStore: () => ({
    heroListMap: {
      6: { heroId: '6', name: '后备英雄', alias: 'Fallback' },
      60008: { heroId: '60008', name: 'ClassicExtraOnly', alias: 'Jade_ClassicExtraOnly' }
    }
  })
}))
vi.mock('@renderer-shared/components/widgets/ChampionIcon.vue', () => ({
  default: Object.assign(
    (props: { championId: number }) => h('portrait', { championId: props.championId }),
    { props: ['championId'] }
  )
}))
vi.mock('@renderer-shared/components/icons/position-icons/PositionIcon.vue', () => ({
  default: () => h('icon')
}))
vi.mock('./MetricHelp.vue', () => ({
  default: Object.assign((props: { label: string }) => h('help', {}, props.label), {
    props: ['label', 'definition']
  })
}))
// The shared segmented control has its own suite; here it only exposes one tab per option.
vi.mock('./components/MemberAnalysisSegments.vue', () => ({
  default: {
    props: ['modelValue', 'options', 'ariaLabel'],
    emits: ['update:modelValue'],
    setup:
      (props: any, { emit }: any) =>
      () =>
        h(
          'tablist',
          { 'aria-label': props.ariaLabel },
          props.options.map((option: { value: string; label: string }) =>
            h(
              'tab',
              {
                role: 'tab',
                'aria-selected': props.modelValue === option.value,
                onClick: () => emit('update:modelValue', option.value)
              },
              option.label
            )
          )
        )
  }
}))
// The shared empty state exposes its sentence and action as props here.
vi.mock('./components/MemberAnalysisEmpty.vue', () => ({
  default: (props: any) => h('control', { ...props, kind: 'StateEmpty' }, props.text)
}))
// The detail close is an icon button whose accessible name is 「收起」.
vi.mock('./components/MemberAnalysisDetailClose.vue', () => ({
  default: (props: any) => h('button', { ...props, 'aria-label': props.label ?? '收起' })
}))
vi.mock('naive-ui', () => ({
  ...Object.fromEntries(
    ['NInput', 'NButton'].map((kind) => [
      kind,
      (props: any, { slots }: any) =>
        h(kind === 'NButton' ? 'button' : 'control', { ...props, kind }, [
          slots.icon?.(),
          slots.default?.()
        ])
    ])
  )
}))
const descriptor = parse(
  readFileSync(new URL('./ChampionTierView.vue', import.meta.url), 'utf8')
).descriptor
ChampionTierView.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'champion-tier-view' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)
// Member cells render for real: the name without the #tag.
const identity = parse(
  readFileSync(new URL('./MemberTableIdentity.vue', import.meta.url), 'utf8')
).descriptor
MemberTableIdentity.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(identity.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(identity, { id: 'member-table-identity' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)

type Node = {
  type: string
  text: string
  props: Record<string, any>
  children: Node[]
  parent: Node | null
}
const node = (type: string): Node => ({ type, text: '', props: {}, children: [], parent: null })
function harness(games: MemberAnalysisGame[]) {
  state.games = ref(games)
  const renderer = createRenderer<Node, Node>({
    createElement: node,
    createComment: node,
    createText: (text) => ({ ...node('text'), text }),
    setText: (n, text) => {
      n.text = text
    },
    setElementText: (n, text) => {
      n.text = text
      n.children = []
    },
    parentNode: (n) => n.parent,
    nextSibling: (n) => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
    patchProp: (n, key, _old, value) => {
      n.props[key] = value
    },
    insert(n, parent, anchor) {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
      n.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, n)
    },
    remove(n) {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
    }
  })
  const root = node('root'),
    app = renderer.createApp(ChampionTierView)
  app.provide(Vue.ssrContextKey, { modules: new Set() })
  app.mount(root)
  const walk = (n: Node): Node[] => [n, ...n.children.flatMap(walk)]
  const text = (n: Node) =>
    walk(n)
      .map((child) => child.text)
      .join(' ')
  return {
    all: () => walk(root),
    text: () => text(root),
    rows: () =>
      walk(root)
        .filter(
          (n) =>
            n.type === 'tr' &&
            n.parent?.type === 'tbody' &&
            n.parent.parent?.props['aria-label'] === '英雄 Tier 榜单'
        )
        .map(text),
    cells: () =>
      walk(root)
        .filter(
          (n) =>
            n.type === 'tr' &&
            n.parent?.type === 'tbody' &&
            n.parent.parent?.props['aria-label'] === '英雄 Tier 榜单'
        )
        .map((row) => row.children.map(text)),
    dispose: () => app.unmount()
  }
}
const games = () =>
  Array.from({ length: 8 }, (_, gameId) => ({
    gameId,
    win: gameId < 4,
    bans: gameId < 6 ? { own: [], enemy: [] } : undefined,
    players: [
      { champion: gameId < 6 ? 'Alpha' : 'Gamma', role: 'TOP' },
      { champion: 'Beta', role: 'MIDDLE' }
    ]
  })) as unknown as MemberAnalysisGame[]

test('uses modern portraits even when Classic entries share the champion name', async () => {
  const f = harness(
    games().map((game) => ({
      ...game,
      bans: { own: [1], enemy: [] },
      players: [
        ...game.players,
        { champion: 'Fallback', role: 'JUNGLE' },
        { champion: 'ClassicOnly', role: 'BOTTOM' },
        { champion: 'ClassicExtraOnly', role: 'UTILITY' }
      ] as MemberAnalysisGame['players']
    }))
  )
  const hero = (name: string) =>
    f.all().find((n) => n.type === 'button' && n.props['aria-label']?.startsWith(`查看${name}（`))!
  try {
    expect(hero('Alpha').children.find((n) => n.type === 'portrait')?.props.championId).toBe(1)
    expect(hero('Fallback').children.find((n) => n.type === 'portrait')?.props.championId).toBe(6)
    for (const name of ['ClassicOnly', 'ClassicExtraOnly']) {
      expect(hero(name).children.find((n) => n.type === 'portrait')?.props.championId).toBe(-1)
    }
    hero('Alpha').props.onClick({ stopPropagation() {} })
    await nextTick()
    const detail = f.all().find((n) => n.type === 'aside')!
    const portrait = f.all().find((n) => n.type === 'portrait' && n.parent?.parent === detail)
    expect(portrait?.props.championId).toBe(1)
  } finally {
    f.dispose()
  }
})

test('renders OP first, reverses graded order and excludes rows below five games', async () => {
  const champions = ['Alpha', 'Beta', 'Gamma', 'Zeta', 'Theta']
  const input = champions.flatMap((champion, group) =>
    Array.from({ length: 20 }, (_, i) => ({
      gameId: group * 20 + i,
      win: group === 0 || i < 9,
      bans: { own: [], enemy: [] },
      players: [
        { champion, role: 'TOP' },
        ...(i < 2 && group === 0 ? [{ champion: 'LowSample', role: 'MIDDLE' }] : [])
      ]
    }))
  ) as unknown as MemberAnalysisGame[]
  const f = harness(input)
  try {
    expect(f.cells()[0][0]).toContain('Alpha')
    expect(f.cells()[0][1].trim()).toBe('OP')
    expect(f.rows()).toHaveLength(5)
    expect(f.text()).not.toContain('LowSample')
    const tier = f
      .all()
      .find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('Tier：'))!
    tier.props.onClick()
    await nextTick()
    expect(f.cells().at(-1)![1].trim()).toBe('OP')
    const hero = f
      .all()
      .find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('查看Alpha（'))!
    hero.props.onClick({ stopPropagation() {} })
    await nextTick()
    expect(f.text()).not.toContain('Tier 0')
    expect(f.text()).not.toContain('实验分级')
  } finally {
    f.dispose()
  }
})

test('all-role rows select the same champion independently and details use its own role', async () => {
  const input = Array.from({ length: 6 }, (_, i) => ({
    gameId: i,
    win: i < 4,
    bans: { own: [1], enemy: [] },
    players: [
      { champion: 'Alpha', role: 'TOP', player: 'Top#SYNTHETIC' },
      ...(i < 5 ? [{ champion: 'Alpha', role: 'MIDDLE', player: 'Mid#SYNTHETIC' }] : [])
    ]
  })) as unknown as MemberAnalysisGame[]
  const f = harness(input)
  const heroes = () =>
    f.all().filter((n) => n.type === 'button' && n.props['aria-label']?.startsWith('查看Alpha（'))
  try {
    expect(f.rows()).toHaveLength(2)
    expect(new Set(heroes().map((n) => n.props['aria-label'])).size).toBe(2)
    expect(
      heroes()
        .map((n) => n.props['aria-label'])
        .join(' ')
    ).toContain('上路')
    expect(
      heroes()
        .map((n) => n.props['aria-label'])
        .join(' ')
    ).toContain('中路')
    expect(f.rows().some((row) => row.includes('上路'))).toBe(true)
    expect(f.rows().some((row) => row.includes('中路'))).toBe(true)
    heroes()
      .find((n) => n.props['aria-label'].includes('上路'))!
      .props.onClick({ stopPropagation() {} })
    await nextTick()
    // Tables name members without their #tag (design-spec §5).
    expect(f.text()).toContain('Top')
    expect(f.text()).not.toContain('Mid')
    expect(f.text()).not.toContain('#SYNTHETIC')
    expect(f.text()).toContain('未分级')
    heroes()
      .find((n) => n.props['aria-label'].includes('中路'))!
      .props.onClick({ stopPropagation() {} })
    await nextTick()
    expect(
      heroes()
        .filter((n) => n.props['aria-pressed'])
        .map((n) => n.props['aria-label'])
    ).toEqual([expect.stringContaining('中路')])
    expect(f.text()).toContain('Mid')
    expect(f.text()).not.toContain('Top')
    expect(f.text()).not.toContain('禁用统计')
  } finally {
    f.dispose()
  }
})

test('does not show the footer methodology disclosure while preserving the tier list', () => {
  const f = harness(games())
  try {
    expect(f.rows().length).toBeGreaterThan(0)
    expect(f.text()).not.toContain('统计口径与本地 Tier 算法')
    expect(f.all().some((n) => n.type === 'details')).toBe(false)
  } finally {
    f.dispose()
  }
})

test('shows only win rate, pick rate and games after the tier column', () => {
  const f = harness(games())
  try {
    expect(f.text()).not.toContain('本地样本分级')
    const alpha = f.rows().find((row) => row.includes('Alpha'))!
    expect(alpha).not.toContain('本地得分')
    expect(alpha).not.toContain('/6 场')
    expect(alpha).not.toContain('/8 场')
    const cells = f.cells().find((row) => row[0].includes('Alpha'))!
    expect(cells.slice(2).map((cell) => cell.trim())).toEqual(['66.7%', '75.0%', '6'])
    expect(f.text()).toContain('当前 8 场')
    expect(f.rows().some((row) => row.includes('Gamma'))).toBe(false)
  } finally {
    f.dispose()
  }
})

test('role and header sorting affect the table while preserving the shared sample', async () => {
  const f = harness(games())
  try {
    const tab = (label: string) => f.all().find((n) => n.props.role === 'tab' && n.text === label)!
    expect(f.all().find((n) => n.type === 'tablist')?.props['aria-label']).toBe('分路')
    expect(tab('全部分路').props['aria-selected']).toBe(true)
    const top = tab('上路')
    top.props.onClick()
    await nextTick()
    expect(f.rows()).toHaveLength(1)
    expect(f.rows().some((row) => row.includes('Beta'))).toBe(false)
    expect(f.text()).toContain('当前 8 场')
    expect(top.props['aria-selected']).toBe(true)
    tab('全部分路').props.onClick()
    await nextTick()
    expect(top.props['aria-selected']).toBe(false)
    const sortControl = f
      .all()
      .find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('场次：'))!
    sortControl.props.onClick()
    await nextTick()
    expect(f.rows()[0]).toContain('Beta')
    expect(sortControl.parent?.props['aria-sort']).toBe('descending')
    sortControl.props.onClick()
    await nextTick()
    expect(f.rows()[0]).toContain('Alpha')
    expect(sortControl.parent?.props['aria-sort']).toBe('ascending')
    sortControl.props.onClick()
    await nextTick()
    expect(sortControl.parent?.props['aria-sort']).toBe('none')
    expect(state.games.value).toHaveLength(8)
  } finally {
    f.dispose()
  }
})

test('header sorting keeps ungraded rows last in both directions and exposes one active column', async () => {
  const f = harness(games())
  try {
    const tier = f
      .all()
      .find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('Tier：'))!
    expect(tier.parent?.props['aria-sort']).toBe('ascending')
    expect(f.rows().some((row) => row.includes('Gamma'))).toBe(false)
    tier.props.onClick()
    await nextTick()
    expect(tier.parent?.props['aria-sort']).toBe('descending')
    expect(f.rows().some((row) => row.includes('Gamma'))).toBe(false)
    const picks = f
      .all()
      .find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('选取率：'))!
    picks.props.onClick()
    await nextTick()
    expect(f.rows()[0]).toContain('Beta')
    picks.props.onClick()
    await nextTick()
    expect(f.rows()[0]).toContain('Alpha')
    expect(tier.parent?.props['aria-sort']).toBe('none')
    expect(picks.parent?.props['aria-sort']).toBe('ascending')
  } finally {
    f.dispose()
  }
})

test('search respects composition, supports clearing, and never changes the shared sample', async () => {
  const f = harness(games())
  try {
    const input = () => f.all().find((n) => n.props.kind === 'NInput')!
    input().props.onCompositionstart()
    input().props['onUpdate:value']('Beta')
    await nextTick()
    expect(f.rows()).toHaveLength(2)
    input().props.onCompositionend({ target: { value: 'Beta' } })
    await nextTick()
    expect(f.rows()).toHaveLength(1)
    expect(f.rows()[0]).toContain('Beta')
    expect(f.text()).toContain('当前 8 场')
    input().props['onUpdate:value']('not-a-champion')
    await nextTick()
    expect(f.rows()).toHaveLength(0)
    const empty = f.all().find((n) => n.props.kind === 'StateEmpty')!
    expect(empty.props.text).toContain('没有匹配的英雄')
    // A search miss offers no filter reset: the search box clears itself.
    expect(empty.props.action).toBeUndefined()
    input().props['onUpdate:value']('')
    await nextTick()
    expect(f.rows()).toHaveLength(2)
    expect(state.games.value).toHaveLength(8)
  } finally {
    f.dispose()
  }
})

test('champion selection shows per-member records, toggles off, and clears stale details after filtering', async () => {
  const input = games().map((game) => ({
    ...game,
    players: game.players.map((player) => ({
      ...player,
      player: player.role === 'TOP' ? 'Member A#TESTONLY' : 'Member B#TESTONLY'
    }))
  }))
  const f = harness(input)
  const hero = () =>
    f.all().find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('查看Alpha（'))!
  const clickHero = () => hero().props.onClick({ stopPropagation() {} })
  try {
    clickHero()
    await nextTick()
    expect(hero().props['aria-expanded']).toBe(true)
    // The member is named without the #tag (design-spec §5).
    expect(f.text()).toContain('Member A')
    expect(f.text()).not.toContain('#TESTONLY')
    expect(f.text()).toContain('4 胜 2 负')
    expect(f.text()).not.toContain('禁用统计')
    expect(f.text()).not.toContain('仅列出当前')
    expect(f.text()).not.toContain('Member B')
    clickHero()
    await nextTick()
    expect(hero().props['aria-expanded']).toBe(false)
    expect(f.text()).not.toContain('Member A')
    clickHero()
    await nextTick()
    const close = f.all().find((n) => n.type === 'button' && n.props['aria-label'] === '收起')!
    close.props.onClick()
    await nextTick()
    expect(f.text()).not.toContain('Member A')
    clickHero()
    await nextTick()
    state.games.value = input.slice(0, 1)
    await nextTick()
    expect(f.rows()).toHaveLength(0)
    expect(f.text()).not.toContain('1 胜 0 负')
    expect(f.text()).not.toContain('4 胜 2 负')
    const search = f.all().find((n) => n.props.kind === 'NInput')!
    search.props['onUpdate:value']('Beta')
    await nextTick()
    // The selection is cleared silently, without a notice.
    expect(f.all().some((n) => n.props['aria-label'] === '收起')).toBe(false)
    expect(f.text()).not.toContain('Member A')
  } finally {
    f.dispose()
  }
})

test('five-game cutoff applies per role, preserves the scope and clears a newly ineligible selection', async () => {
  const input = Array.from({ length: 9 }, (_, i) => ({
    gameId: i,
    win: i < 3,
    bans: { own: [], enemy: [] },
    players: [{ champion: 'Alpha', role: i < 5 ? 'TOP' : 'MIDDLE' }]
  })) as unknown as MemberAnalysisGame[]
  const f = harness(input)
  try {
    expect(f.rows()).toHaveLength(1)
    expect(f.cells()[0][4].trim()).toBe('5')
    expect(f.text()).toContain('当前 9 场')
    const hero = f
      .all()
      .find((n) => n.type === 'button' && n.props['aria-label']?.startsWith('查看Alpha（'))!
    hero.props.onClick({ stopPropagation() {} })
    await nextTick()
    expect(hero.props['aria-expanded']).toBe(true)
    state.games.value = input.slice(1)
    await nextTick()
    expect(f.rows()).toHaveLength(0)
    expect(f.all().some((n) => n.props['aria-label'] === '收起')).toBe(false)
    expect(state.games.value).toHaveLength(8)
  } finally {
    f.dispose()
  }
})

test('detail compares the champion with its role and opens recent matches in the match list', async () => {
  const input = Array.from({ length: 6 }, (_, i) => ({
    gameId: i + 1,
    timestamp: (i + 1) * 1000,
    date: `2026-12-0${i + 1}`,
    patch: i < 3 ? '25.24' : '25.23',
    side: i % 2 ? 'Red' : 'Blue',
    win: i < 4,
    players: [
      {
        player: 'Jungle#SYNTHETIC',
        champion: 'Alpha',
        role: 'JUNGLE',
        minutes: 30,
        kills: 4,
        deaths: 2,
        assists: 6,
        kp: 0.5,
        gd15: i === 5 ? null : 200,
        cs: 150,
        fbPart: i < 3
      },
      { player: 'Mid#SYNTHETIC', champion: 'Beta', role: 'MIDDLE', minutes: 30 }
    ]
  })) as unknown as MemberAnalysisGame[]
  const f = harness(input)
  const button = (label: string) =>
    f.all().find((n) => n.type === 'button' && n.props['aria-label']?.startsWith(label))!
  try {
    button('查看Alpha（').props.onClick({ stopPropagation() {} })
    await nextTick()
    const text = f.text()
    // The rate inside a phrase is its own coloured element; read the phrase as it renders.
    const flat = text.replace(/\s+/g, ' ')
    expect(flat).toContain('4 胜 2 负 · 胜率 66.7% · 95% 胜率区间')
    expect(text).toContain('5.00')
    const count = (needle: string) => text.split(needle).length - 1
    // Members first, then one metrics table whose "vs role" header is written once.
    expect(text.indexOf('成员战绩')).toBeLessThan(text.indexOf('核心数据'))
    expect(count('较同分路')).toBe(1)
    // An exact zero reads 0 without decimals.
    expect(text).toMatch(/(^|\s)0(\s|$)/)
    expect(text).not.toContain('0.00')
    expect(text).toContain('+200')
    expect(text).not.toContain('有效 5/6 场')
    expect(text).toContain('50.0% · 3/6 场')
    expect(text).not.toContain('胜局')
    expect(flat).toContain('66.7% · 2/3 场')
    expect(text).toContain('版本 25.24')
    expect(flat).toContain('6 场 · 4 胜 · 66.7%')
    // One member row plus five recent rows name the member, without the #tag.
    expect(count('Jungle')).toBe(6)
    expect(text).not.toContain('#SYNTHETIC')
    expect(text).not.toContain('2026-12-01')
    button('查看对局 6').props.onClick()
    expect(state.navigateToMatch).toHaveBeenCalledWith(6, '英雄 Tier · Alpha')
    button('查看Beta（').props.onClick({ stopPropagation() {} })
    await nextTick()
    expect(f.text()).toContain('Mid')
    expect(f.text()).not.toContain('Jungle')
  } finally {
    f.dispose()
  }
})
