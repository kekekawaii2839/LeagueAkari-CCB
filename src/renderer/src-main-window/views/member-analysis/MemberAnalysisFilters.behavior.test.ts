// sort-imports-ignore
import './test-i18n'
import { readFileSync } from 'node:fs'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createPinia } from 'pinia'
import { expect, test, vi } from 'vitest'
import ts from 'typescript'
import * as Vue from 'vue'
import { createRenderer, h, nextTick, ref, ssrContextKey } from 'vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { i18next } from '@renderer-shared/i18n'
import MemberAnalysisFilters from './MemberAnalysisFilters.vue'
vi.mock('./advanced-filter-motion', () => ({
  createAdvancedFilterMotion: () => ({
    cancel: vi.fn(),
    run: (
      _controls: unknown,
      _content: unknown,
      _open: boolean,
      _fresh: boolean,
      done: () => void
    ) => done()
  })
}))
vi.mock('naive-ui', () => ({
  ...Object.fromEntries(
    ['NButton', 'NIcon', 'NInputNumber', 'NSelect'].map((kind) => [
      kind,
      (props: any, { slots }: any) => h('control', { ...props, kind }, slots.default?.())
    ])
  ),
  NInput: Vue.defineComponent({
    setup(_, { attrs, expose }) {
      expose({ focus: vi.fn(), select: vi.fn() })
      return () => h('control', { ...attrs, kind: 'NInput' })
    }
  }),
  NPopover: (props: any, { slots }: any) =>
    h('popover', props, [slots.trigger?.(), props.show ? slots.default?.() : null])
}))
const descriptor = parse(
  readFileSync(new URL('./MemberAnalysisFilters.vue', import.meta.url), 'utf8')
).descriptor
MemberAnalysisFilters.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'member-filter-behavior' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)
type HostNode = {
  type: string
  style: { display: string }
  text: string
  props: Record<string, any>
  children: HostNode[]
  parent: HostNode | null
  focus: ReturnType<typeof vi.fn>
  scrollIntoView: ReturnType<typeof vi.fn>
}
const node = (type: string): HostNode => ({
  type,
  style: { display: '' },
  text: '',
  props: {},
  children: [],
  parent: null,
  focus: vi.fn(),
  scrollIntoView: vi.fn()
})

function harness(compact = false) {
  const renderer = createRenderer<HostNode, HostNode>({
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
      n.parent = null
    }
  })

  const pinia = createPinia()
  const store = useMemberAnalysisStore(pinia)
  store.filters.query = 'SYNTHETIC_TEST_ONLY'
  store.filters.durationMin = 17
  store.filters.durationMax = 43
  const disabled = ref(true),
    root = node('root')
  // The sample composition is reported to the page header, not shown in the filter bar.
  const composition = ref<string | null>(null)
  const app = renderer.createApp({
    render: () =>
      h(MemberAnalysisFilters, {
        disabled: disabled.value,
        embedded: true,
        compact,
        onComposition: (text: string | null) => (composition.value = text)
      })
  })
  app.use(pinia)
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  const walk = (n: HostNode): HostNode[] => [n, ...n.children.flatMap(walk)]
  return {
    store,
    disabled,
    composition: () => composition.value ?? undefined,
    all: () => walk(root),
    dispose: () => app.unmount()
  }
}

test('switching to English updates filter labels and options without clearing choices', async () => {
  const f = harness()
  const select = (label: string) =>
    f.all().find((n) => n.props.kind === 'NSelect' && n.props['aria-label'] === label)
  try {
    f.store.sampleSize = 50
    f.store.analysisSide = 'Blue'
    await nextTick()
    expect(f.all().some((n) => n.props['aria-label'] === '样本范围：最近 50 场')).toBe(true)
    await i18next.changeLanguage('en')
    await nextTick()
    expect(f.all().some((n) => n.props['aria-label'] === 'Sample range: Last 50 games')).toBe(true)
    expect(
      select('Side')?.props.options.find(({ value }: { value: unknown }) => value === 'Blue')?.label
    ).toBe('Blue side only')
    expect(f.store.sampleSize).toBe(50)
    expect(f.store.analysisSide).toBe('Blue')
    expect(f.store.filters.durationMin).toBe(17)
  } finally {
    f.dispose()
    await i18next.changeLanguage('zh-CN')
  }
})

test('expanded publications default and reset to 3+ while older publications stay at five', async () => {
  const f = harness()
  const select = () =>
    f.all().find((n) => n.props['aria-label'] === '纳入对局：已配置成员同队人数')!
  const status = f.composition
  const reset = () =>
    f.all().find((n) => n.props.kind === 'NButton' && n.children.some((c) => c.text === '清除筛选'))
  const five = { gameId: 1, timestamp: 1, duration: 1800, win: true, players: [] }
  const legacy = { games: [five] }
  const expanded = {
    games: [
      { ...five, gameId: 3, timestamp: 3, sameTeamMemberCount: 3 },
      { ...five, gameId: 2, timestamp: 2, sameTeamMemberCount: 4 },
      five
    ],
    collectionAudit: { sameTeamScopeVersion: 1 }
  }
  try {
    f.disabled.value = false
    f.store.resetFilters()
    f.store.overview = legacy as any
    await nextTick()
    expect(select().props.value).toBe(5)
    expect(
      select().props.options.filter((option: { disabled: boolean }) => option.disabled)
    ).toHaveLength(2)
    expect(status()).toBeUndefined()

    f.store.overview = expanded as any
    await nextTick()
    expect(select().props.value).toBe(3)
    expect(status()).toBe('五人 1 场 · 四人 1 场 · 三人 1 场')
    expect(reset()).toBeUndefined()

    select().props['onUpdate:value'](5)
    f.store.overview = { ...expanded } as any
    await nextTick()
    expect(select().props.value).toBe(5)
    expect(status()).toBeUndefined()
    reset()!.props.onClick()
    await nextTick()
    expect(select().props.value).toBe(3)
    expect(status()).toBe('五人 1 场 · 四人 1 场 · 三人 1 场')
  } finally {
    f.dispose()
  }
})

test.each([
  [3, '五人 1 场 · 四人 1 场 · 三人 1 场'],
  [4, '五人 1 场 · 四人 1 场 · 三人 0 场'],
  [5, undefined]
] as const)(
  'keeps sample composition accurate with the filters disabled at %s teammates',
  async (minimumSameTeam, expected) => {
    const f = harness()
    try {
      f.store.resetFilters()
      const five = { gameId: 1, timestamp: 1, duration: 1800, win: true, players: [] }
      f.store.overview = {
        games: [
          { ...five, gameId: 3, timestamp: 3, sameTeamMemberCount: 3 },
          { ...five, gameId: 2, timestamp: 2, sameTeamMemberCount: 4 },
          five
        ],
        collectionAudit: { sameTeamScopeVersion: 1 }
      } as any
      f.store.filters.minimumSameTeam = minimumSameTeam
      const status = f.composition
      f.disabled.value = false
      await nextTick()
      expect(status()).toBe(expected)

      f.disabled.value = true
      await nextTick()
      expect(status()).toBe(expected)
      expect(f.store.effectiveFilters.minimumSameTeam).toBe(minimumSameTeam)
    } finally {
      f.dispose()
    }
  }
)

test('the range editor validates whole numbers against the population before advanced filters', async () => {
  const f = harness()
  try {
    f.disabled.value = false
    f.store.resetFilters()
    f.store.overview = {
      games: Array.from({ length: 6 }, (_, index) => ({
        gameId: index + 1,
        timestamp: index + 1,
        duration: 1800,
        win: index < 4,
        players: []
      }))
    } as any
    f.store.filters.outcome = 'win'
    f.store.filters.durationMin = 40
    await nextTick()
    const popover = () => f.all().find((n) => n.type === 'popover')!
    const form = () => f.all().find((n) => n.type === 'form')!
    const input = () => f.all().find((n) => n.props['input-props']?.inputmode === 'numeric')!
    const setOpen = async (open: boolean) => {
      await popover().props['onUpdate:show'](open)
      await nextTick()
    }
    const setDraft = async (value: string) => {
      input().props['onUpdate:value'](value)
      await nextTick()
    }
    await setOpen(true)
    expect(input().props.disabled).toBe(false)
    expect(input().props.value).toBe('4')
    expect(f.store.sampleSize).toBe(100)
    for (const invalid of ['0', '1.5', '5', '4e0', '']) {
      await setDraft(invalid)
      form().props.onSubmit({ preventDefault() {} })
      expect(f.store.sampleSize).toBe(100)
    }
    await setDraft('3')
    expect(f.store.sampleSize).toBe(100)
    await setOpen(false)
    await setOpen(true)
    expect(input().props.value).toBe('4')
    await setDraft('1')
    const preventDefault = vi.fn()
    input().props.onKeydown({ key: 'Enter', isComposing: true, preventDefault })
    expect(f.store.sampleSize).toBe(100)
    input().props.onKeydown({ key: 'Enter', isComposing: false, preventDefault })
    await nextTick()
    expect(f.store.sampleSize).toBe(1)
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(form()).toBeUndefined()
    expect(f.all().some((n) => n.props['aria-label'] === '样本范围：最近 1 场')).toBe(true)

    f.store.filters.query = 'no matches'
    await setOpen(true)
    expect(input().props.disabled).toBe(true)
    const all = f
      .all()
      .find(
        (n) => n.props.kind === 'NButton' && n.children.some((child) => child.text === '全部样本')
      )!
    all.props.onClick()
    expect(f.store.sampleSize).toBe('all')
    expect(f.store.filters.query).toBe('no matches')
  } finally {
    f.dispose()
  }
})

// Spec 4.6: public filters this page does not support are grayed out, the advanced trigger included.
test('advanced toggle is disabled with every field/reset on unsupported pages and no filter value is emitted', async () => {
  const f = harness()
  try {
    const original = JSON.stringify({
      filters: f.store.filters,
      sample: f.store.sampleSize,
      side: f.store.analysisSide
    })
    const toggle = () =>
      f
        .all()
        .find(
          (n) =>
            n.props.kind === 'NButton' &&
            n.props['aria-controls'] === 'member-analysis-advanced-filters'
        )!
    const fields = () =>
      f
        .all()
        .filter(
          (n) =>
            ['NInput', 'NInputNumber', 'NSelect'].includes(n.props.kind) ||
            n.props['aria-label'] === '样本范围：最近 100 场'
        )
    // The control row's 「清除筛选」 (the folded bar has its own, earlier in the tree).
    const reset = () =>
      f
        .all()
        .findLast(
          (n) => n.props.kind === 'NButton' && n.children.some((child) => child.text === '清除筛选')
        )!
    expect(fields()).toHaveLength(13)
    // Controls in the page-header row use the small (28) size of the adjacent refresh button, so the
    // header stays 34 like original Akari (design-spec 3.4).
    for (const label of ['搜索对局、成员或英雄', '样本范围：最近 100 场', '阵营', '版本'])
      expect(
        fields().find(
          (field) =>
            (field.props['input-props']?.['aria-label'] ?? field.props['aria-label']) === label
        )?.props.size
      ).toBe('small')
    expect(toggle().props.size).toBe('small')
    expect(reset().props.size).toBe('small')
    expect(fields().every((field) => field.props.disabled === true)).toBe(true)
    expect(reset().props.disabled).toBe(true)
    expect(toggle().props.disabled).toBe(true)
    expect(toggle().props['aria-expanded']).toBe(false)
    // Opened on a supported page, the panel keeps its state when the page stops supporting it.
    f.disabled.value = false
    await nextTick()
    expect(Boolean(toggle().props.disabled)).toBe(false)
    toggle().props.onClick()
    await nextTick()
    expect(toggle().props['aria-expanded']).toBe(true)
    f.disabled.value = true
    await nextTick()
    expect(toggle().props.disabled).toBe(true)
    expect(fields().every((field) => field.props.disabled === true)).toBe(true)
    expect(reset().props.disabled).toBe(true)
    expect(
      JSON.stringify({
        filters: f.store.filters,
        sample: f.store.sampleSize,
        side: f.store.analysisSide
      })
    ).toBe(original)
    expect(toggle().props['aria-expanded']).toBe(true)
    f.disabled.value = false
    await nextTick()
    toggle().props.onClick()
    await nextTick()
    expect(toggle().props['aria-expanded']).toBe(false)
    expect(
      JSON.stringify({
        filters: f.store.filters,
        sample: f.store.sampleSize,
        side: f.store.analysisSide
      })
    ).toBe(original)
  } finally {
    f.dispose()
  }
})

test('compact disclosure keeps applied values and reset available without a summary paragraph', async () => {
  const f = harness(true)
  try {
    const before = JSON.stringify({
      filters: f.store.filters,
      sample: f.store.sampleSize,
      side: f.store.analysisSide
    })
    const toggle = () =>
      f.all().find((n) => n.props['aria-controls'] === 'member-analysis-filter-controls')!
    for (const open of [true, false, true]) {
      toggle().props.onClick()
      await nextTick()
      expect(toggle().props['aria-expanded']).toBe(open)
      expect(f.all().some((n) => n.type === 'p')).toBe(false)
      expect(
        f
          .all()
          .some(
            (n) =>
              n.props.kind === 'NButton' && n.children.some((child) => child.text === '清除筛选')
          )
      ).toBe(true)
      expect(
        JSON.stringify({
          filters: f.store.filters,
          sample: f.store.sampleSize,
          side: f.store.analysisSide
        })
      ).toBe(before)
    }
  } finally {
    f.dispose()
  }
})

test('advanced pointer focus clears on mouse exit without changing expansion or keyboard semantics', async () => {
  const f = harness()
  try {
    const toggle = () =>
      f.all().find((n) => n.props['aria-controls'] === 'member-analysis-advanced-filters')!
    const blur = vi.fn()
    const leave = () => toggle().props.onMouseleave({ currentTarget: { blur } })
    // A real mouse click opens/closes the disclosure, then moving away releases
    // only its focus. No extra outside click or filter mutation is needed.
    for (const open of [true, false]) {
      toggle().props.onClick({ detail: 1 })
      await nextTick()
      expect(toggle().props['aria-expanded']).toBe(open)
      leave()
      expect(toggle().props['aria-expanded']).toBe(open)
    }
    expect(blur).toHaveBeenCalledTimes(2)
    // Tab focus/keyboard-generated clicks have detail 0. Native NButton owns
    // Enter/Space activation; this component neither prevents nor blurs them.
    for (const key of ['Tab', 'Enter', ' ']) {
      const preventDefault = vi.fn()
      toggle().props.onKeydown({ key, preventDefault })
      toggle().props.onClick({ detail: 0 })
      await nextTick()
      leave()
      expect(preventDefault).not.toHaveBeenCalled()
    }
    expect(blur).toHaveBeenCalledTimes(2)
    // A keyboard interaction after mouse activation supersedes the pointer
    // intent, even while the pointer remains over the button.
    toggle().props.onClick({ detail: 1 })
    await nextTick()
    const expanded = toggle().props['aria-expanded']
    toggle().props.onKeydown({ key: 'Escape' })
    leave()
    expect(blur).toHaveBeenCalledTimes(2)
    expect(toggle().props['aria-expanded']).toBe(expanded)
    expect(toggle().props.focusable).not.toBe(false)
    expect(toggle().props.keyboard).not.toBe(false)
  } finally {
    f.dispose()
  }
})

test('patch is a single ordinary-row control on every page and the outcome sits in the advanced filters', async () => {
  const f = harness()
  try {
    f.store.filters.patch = '26.9'
    f.store.overview = {
      games: [
        { patch: '26.2', players: [] },
        { patch: '26.10', players: [] },
        { patch: '26.1', players: [] }
      ]
    } as any
    await nextTick()
    const patches = () =>
      f.all().filter((n) => n.props.kind === 'NSelect' && n.props['aria-label'] === '版本')
    expect(patches()).toHaveLength(1)
    expect(patches()[0].parent?.props.id).toBe('member-analysis-filter-controls')
    expect(patches()[0].props.options.map((o: any) => o.value)).toEqual([
      'all',
      '26.10',
      '26.9',
      '26.2',
      '26.1'
    ])
    expect(patches()[0].props.value).toBe('26.9')
    patches()[0].props['onUpdate:value']('26.10')
    await nextTick()
    expect(f.store.filters.patch).toBe('26.10')
    expect(patches()[0].props.size).toBe('small')
    const outcome = f
      .all()
      .filter((n) => n.props.kind === 'NSelect' && n.props['aria-label'] === '结果')
    expect(outcome).toHaveLength(1)
    expect(outcome[0].parent?.props.class).toBe('member-analysis-filters__advanced')
  } finally {
    f.dispose()
  }
})

vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({
    champions: { name: () => '', searchKeywords: () => [] }
  })
}))
