// sort-imports-ignore
import '../test-i18n'
import { readFileSync } from 'node:fs'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import { DatasetController, LinearScale, Scale } from 'chart.js'
import { createPinia } from 'pinia'
import { expect, test, vi } from 'vitest'
import ts from 'typescript'
import * as Vue from 'vue'
import { createRenderer, h, KeepAlive, nextTick, ref, ssrContextKey } from 'vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { i18next } from '@renderer-shared/i18n'
import type {
  MemberAnalysisRankObservationHistoryRequest,
  MemberAnalysisRankObservationHistoryPage,
  MemberAnalysisResult
} from '@shared/shards/member-analysis'
import type { QueueRank } from '@shared/shards/member-analysis/opponent-ranks'
import LpTrendView from './LpTrendView.vue'

const io = vi.hoisted(() => ({
  read: vi.fn(),
  refresh: vi.fn(),
  cancel: vi.fn(),
  observers: 0,
  resolvePaints: 0,
  disconnects: 0,
  streamerMode: null as Vue.Ref<boolean> | null,
  themeVars: null as Vue.Ref<{ fontFamily: string; textColor1: string; cardColor: string }> | null
}))
vi.mock('@vicons/material', () => ({ RefreshRound: () => null, CloseRound: () => null }))
vi.mock('@renderer-shared/shards', () => ({
  useInstance: () => ({
    getRankObservationHistory: io.read,
    refreshCurrentRanks: io.refresh,
    cancelCurrentRankRefresh: io.cancel
  })
}))
vi.mock('@renderer-shared/composables/useStreamerModeMaskedText', () => ({
  useStreamerModeMaskedText: () => ({
    masked: (value: string) => (io.streamerMode?.value ? '●●●●●●' : value)
  })
}))
vi.mock('vue-chartjs', () => ({ Line: (props: Record<string, unknown>) => h('chart', props) }))
vi.mock('../components/MemberAnalysisSegments.vue', () => ({
  default: {
    props: ['modelValue', 'options', 'ariaLabel'],
    emits: ['update:modelValue'],
    setup:
      (props: any, { emit }: any) =>
      () =>
        h('control', {
          ...props,
          kind: 'Segments',
          'onUpdate:modelValue': (value: string) => emit('update:modelValue', value)
        })
  }
}))
vi.mock('naive-ui', () => ({
  useThemeVars: () =>
    (io.themeVars = Vue.ref({
      fontFamily: 'system-ui, sans-serif',
      textColor1: '#eeeeee',
      cardColor: '#202020'
    })),
  ...Object.fromEntries(
    ['NButton', 'NIcon', 'NSelect'].map((kind) => [
      kind,
      (props: any, { slots }: any) =>
        h('control', { ...props, kind }, [slots.default?.(), slots.extra?.()])
    ])
  )
}))
// Shared state templates: expose their copy as props and plain text.
vi.mock('../components/MemberAnalysisAlert.vue', () => ({
  default: (props: any) => h('control', { ...props, kind: 'StateAlert' }, props.title)
}))
vi.mock('../components/MemberAnalysisEmpty.vue', () => ({
  default: (props: any) => h('control', { ...props, kind: 'StateEmpty' }, props.text)
}))
vi.mock('../components/MemberAnalysisLoading.vue', () => ({
  default: () => h('control', { kind: 'StateLoading' })
}))

const descriptor = parse(
  readFileSync(new URL('./LpTrendView.vue', import.meta.url), 'utf8')
).descriptor
LpTrendView.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'lp-trend-behavior' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)

type HostNode = {
  style: { color: string }
  type: string
  text: string
  props: Record<string, any>
  children: HostNode[]
  parent: HostNode | null
  focus: ReturnType<typeof vi.fn>
  scrollIntoView: ReturnType<typeof vi.fn>
}
const node = (type: string): HostNode => ({
  style: { color: '' },
  type,
  text: '',
  props: {},
  children: [],
  parent: null,
  focus: vi.fn(),
  scrollIntoView: vi.fn()
})
type Request = MemberAnalysisRankObservationHistoryRequest
type Reply = MemberAnalysisResult<MemberAnalysisRankObservationHistoryPage>
function page(
  request: Request,
  points: MemberAnalysisRankObservationHistoryPage['points'] = []
): Reply {
  return {
    ok: true,
    value: {
      memberSlot: request.memberSlot,
      ...(request.accountIndex === undefined ? {} : { accountIndex: request.accountIndex }),
      serverId: 'SYNTHETIC',
      status: 'available',
      identityResolvedAt: '2026-10-13T00:00:00Z',
      queue: request.queue,
      source: 'SGP leagues-ledge query-time observations',
      coverage: 'successful-query-observations-only',
      points,
      pagination: { nextCursor: null }
    }
  }
}
const rank = (lp: number): QueueRank => ({
  status: 'ranked',
  rank: { tier: 'GOLD', division: 'IV', leaguePoints: lp }
})
const settle = async () => {
  for (let i = 0; i < 25; i++) await nextTick()
}
// Resolves scriptable marker radii against a laid-out chart whose pixels are
// (minutes since the first point, rank coordinate / 10).
function markerRadii(dataset: any): number[] {
  const origin = dataset.data[0]?.x ?? 0
  const axis = (getPixelForValue: (value: number) => number) => ({
    ...{ left: 0, right: 1000, top: 0, bottom: 1000, min: 0, max: 1 },
    getPixelForValue
  })
  const chart = {
    data: { datasets: [dataset] },
    scales: { x: axis((value) => (value - origin) / 60_000), y: axis((value) => value / 10) }
  }
  return dataset.data.map((_: unknown, dataIndex: number) =>
    dataset.pointRadius({ chart, datasetIndex: 0, dataIndex })
  )
}
function harness(
  options: {
    enabled?: boolean
    flag?: boolean
    active?: boolean
    alternates?: { gameName: string; tagLine: string }[]
    reader?: (request: Request) => Promise<Reply>
  } = {}
) {
  io.read.mockReset()
  io.read.mockImplementation(options.reader ?? (async (request: Request) => page(request)))
  io.refresh.mockReset()
  io.cancel.mockReset()
  io.cancel.mockResolvedValue({ ok: true, value: { cancelled: true } })
  io.observers = io.disconnects = io.resolvePaints = 0
  io.streamerMode = Vue.ref(false)
  vi.stubGlobal('document', { documentElement: { dataset: { theme: 'dark' } } })
  vi.stubGlobal('getComputedStyle', (element?: HostNode) => ({
    color: element?.style.color ? 'rgb(' + ++io.resolvePaints + ',120,160)' : 'rgb(230,230,230)',
    getPropertyValue: () => 'rgb(120,120,120)'
  }))
  vi.stubGlobal(
    'MutationObserver',
    class {
      constructor() {
        io.observers++
      }
      observe() {}
      disconnect() {
        io.disconnects++
      }
    }
  )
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
  store.settings = {
    enabled: options.enabled ?? true,
    experimentalLpTrendEnabled: options.flag ?? true,
    members: Array.from({ length: 5 }, (_, i) => ({
      serverId: 'SYNTHETIC',
      gameName: `SyntheticMember${i}`,
      tagLine: 'TEST_ONLY',
      ...(i === 0 && options.alternates ? { alternateAccounts: options.alternates } : {})
    })),
    historyDepth: 100,
    scanLimitPerMember: 2000,
    historyTag: 'ranked',
    storageLimitGiB: 10,
    opggEnabled: false
  }
  const active = ref(options.active ?? true)
  const routeVisible = ref(true)
  const Page = { render: () => h(LpTrendView, { active: active.value }) }
  const root = node('root')
  const app = renderer.createApp({
    render: () => h(KeepAlive, null, { default: () => (routeVisible.value ? h(Page) : null) })
  })
  app.use(pinia)
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  const walk = (n: HostNode): HostNode[] => [n, ...n.children.flatMap(walk)]
  const all = () => walk(root)
  const control = (kind: string, predicate: (n: HostNode) => boolean = () => true) =>
    all().find((n) => n.props.kind === kind && predicate(n))!
  return {
    store,
    active,
    routeVisible,
    all,
    control,
    chart: () => all().find((n) => n.type === 'chart')!,
    dispose: () => {
      app.unmount()
      vi.unstubAllGlobals()
    }
  }
}

test('shows independent datasets, then lets a user filter a member and one of its accounts without IO', async () => {
  const f = harness({
    alternates: [{ gameName: 'SyntheticAlternate', tagLine: 'TEST_ONLY' }],
    reader: async (request) =>
      page(request, [
        {
          fetchedAt: '2026-10-13T01:00:00Z',
          queueRank: rank(request.memberSlot === 1 && request.accountIndex === 1 ? 80 : 20)
        }
      ])
  })
  try {
    await settle()
    expect(
      io.read.mock.calls.map(([request]) => [request.memberSlot, request.accountIndex])
    ).toEqual([
      [1, undefined],
      [1, 1],
      [2, undefined],
      [3, undefined],
      [4, undefined],
      [5, undefined]
    ])
    const primary = f.chart().props.data.datasets[0]
    const alternate = f.chart().props.data.datasets[1]
    expect(primary.label).toBe('SyntheticMember0#TEST_ONLY')
    expect(alternate.label).toBe('SyntheticAlternate#TEST_ONLY')
    const legendLabels = () =>
      f
        .all()
        .filter((n) => n.type === 'li')
        .map((n) => n.children.find((child) => child.type === 'span')?.text)
    expect(legendLabels().slice(0, 2)).toEqual([
      '1. SyntheticMember0#TEST_ONLY',
      '1. SyntheticAlternate#TEST_ONLY'
    ])
    expect([primary.data[0].y, alternate.data[0].y]).toEqual([1220, 1280])
    expect(primary.borderDash).not.toEqual(alternate.borderDash)
    expect(primary.borderColor).not.toEqual(alternate.borderColor)
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](1)
    await nextTick()
    expect(f.chart().props.data.datasets).toHaveLength(2)
    const filter = f.control('NSelect', (n) => n.props['aria-label'] === '筛选账号')
    expect(filter.props.options.map((option: { value: unknown }) => option.value)).toEqual([
      'all',
      0,
      1
    ])
    filter.props['onUpdate:value'](1)
    await nextTick()
    expect(
      f.chart().props.data.datasets.map((dataset: { label: string }) => dataset.label)
    ).toEqual([alternate.label])
    expect(io.read).toHaveBeenCalledTimes(6)
    io.streamerMode!.value = true
    await nextTick()
    expect(f.chart().props.data.datasets[0].label).toBe('●●●●●●')
    expect(legendLabels()).toEqual(['1. ●●●●●●'])
    expect(f.all().some((item) => item.text.includes('SyntheticAlternate'))).toBe(false)
  } finally {
    f.dispose()
  }
})

test('reordering or removing an alternate clears a stale account selection and its old facts', async () => {
  const f = harness({
    alternates: [
      { gameName: 'SyntheticFirstAlternate', tagLine: 'TEST_ONLY' },
      { gameName: 'SyntheticSecondAlternate', tagLine: 'TEST_ONLY' }
    ],
    reader: async (request) =>
      page(
        request,
        request.accountIndex === 2
          ? [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(50) }]
          : []
      )
  })
  try {
    await settle()
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](1)
    await nextTick()
    f.control('NSelect', (n) => n.props['aria-label'] === '筛选账号').props['onUpdate:value'](2)
    await nextTick()
    expect(f.chart().props.data.datasets).toHaveLength(1)
    f.store.settings!.members[0].alternateAccounts = [
      { gameName: 'SyntheticSecondAlternate', tagLine: 'TEST_ONLY' }
    ]
    await settle()
    expect(f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props.value).toBe(
      'all'
    )
    expect(f.chart()).toBeUndefined()
    expect(f.control('StateEmpty').props.text).toBe('尚无段位与胜点记录')
  } finally {
    f.dispose()
  }
})

test('differentiates a failed alternate refresh from the primary account and masks the status live', async () => {
  const f = harness({ alternates: [{ gameName: 'SyntheticAlternate', tagLine: 'TEST_ONLY' }] })
  try {
    f.store.loading = false
    await settle()
    io.refresh.mockResolvedValue({
      ok: true,
      value: {
        status: 'completed',
        members: [
          { memberSlot: 1, status: 'updated' },
          { memberSlot: 1, accountIndex: 1, status: 'failed' }
        ]
      }
    })
    await f.control('NButton', (n) => n.props['aria-label'] === '更新当前段位').props.onClick()
    await settle()
    const status = () => f.all().find((item) => item.props.role === 'status')!.text
    expect(status()).toBe('未更新：1. SyntheticAlternate#TEST_ONLY（备用账号 1）')
    expect(io.read.mock.calls.slice(6).some(([request]) => request.accountIndex === 1)).toBe(true)
    io.streamerMode!.value = true
    await nextTick()
    expect(status()).toContain('未更新：1. ●●●●●●（备用账号 1）')
    const readCalls = io.read.mock.calls.length
    await i18next.changeLanguage('en')
    await nextTick()
    expect(status()).toBe('Not updated: 1. ●●●●●● (alternate 1)')
    const rankedQueues = f.control('Segments', (n) => n.props.ariaLabel === 'Ranked-related modes')
    expect(rankedQueues.props.options.map(({ label }: { label: string }) => label)).toEqual([
      'Ranked flex',
      'Ranked solo/duo'
    ])
    expect(rankedQueues.props.modelValue).toBe('flex')
    expect(io.read).toHaveBeenCalledTimes(readCalls)
  } finally {
    await i18next.changeLanguage('zh-CN')
    f.dispose()
  }
})

test('rejects an older page for the wrong account while keeping the alternate history', async () => {
  const cursor = 'abcdefghijklmnopqrstuvwxyz012345'
  const f = harness({
    alternates: [{ gameName: 'SyntheticAlternate', tagLine: 'TEST_ONLY' }],
    reader: async (request) => {
      const alternate = request.accountIndex === 1
      const reply = page(
        request,
        alternate
          ? [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(request.cursor ? 20 : 80) }]
          : []
      )
      if (reply.ok && alternate) {
        if (request.cursor) delete reply.value.accountIndex
        else reply.value.pagination.nextCursor = cursor
      }
      return reply
    }
  })
  try {
    await settle()
    expect(io.read).toHaveBeenCalledWith(
      expect.objectContaining({ memberSlot: 1, accountIndex: 1, cursor })
    )
    expect(f.chart().props.data.datasets[1].data).toEqual([
      { x: Date.parse('2026-10-13T01:00:00Z'), y: 1280 }
    ])
    expect(f.control('StateAlert').props.title).toBe('无法读取记录')
  } finally {
    f.dispose()
  }
})

test('reads its own empty history without an analysis overview and without polling', async () => {
  const f = harness()
  try {
    await settle()
    expect(f.store.overview).toBeNull()
    expect(
      io.read.mock.calls.map(([request]) => [
        request.memberSlot,
        request.queue,
        request.pageSize,
        request.cursor
      ])
    ).toEqual([1, 2, 3, 4, 5].map((slot) => [slot, 'flex', 100, null]))
    expect(f.control('StateEmpty').props.text).toBe('尚无段位与胜点记录')
    await settle()
    expect(io.read).toHaveBeenCalledTimes(5)
    expect(f.chart()).toBeUndefined()
    expect(f.all().some((node) => node.type === 'details' || node.type === 'summary')).toBe(false)
  } finally {
    f.dispose()
  }
})

test('current-rank button uses only the dedicated action, prevents double clicks and merges fresh facts without losing older pages', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
  })
  try {
    f.store.loading = false
    await settle()
    let finish!: (value: unknown) => void
    io.refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    const button = () => f.control('NButton', (n) => n.props['aria-label'] === '更新当前段位')
    const updating = button().props.onClick()
    await nextTick()
    expect(button().props.loading).toBe(true)
    await button().props.onClick()
    expect(io.refresh).toHaveBeenCalledTimes(1)
    expect(Object.keys(io.refresh.mock.calls[0][0])).toEqual(['requestId'])
    io.read.mockImplementation(async (request: Request) =>
      page(request, [{ fetchedAt: '2026-10-15T01:00:00Z', queueRank: rank(10) }])
    )
    finish({
      ok: true,
      value: {
        requestId: io.refresh.mock.calls[0][0].requestId,
        status: 'completed',
        members: Array.from({ length: 5 }, (_, i) => ({
          memberSlot: i + 1,
          status: i === 4 ? 'failed' : 'updated'
        }))
      }
    })
    await updating
    await settle()
    expect(io.read).toHaveBeenCalledTimes(10)
    expect(f.chart().props.data.datasets[0].data.map((point: { y: number }) => point.y)).toEqual([
      1200, 1210
    ])
    expect(f.all().some((n) => n.text.includes('未更新：5. SyntheticMember4#TEST_ONLY'))).toBe(true)
    expect(button().props.disabled).toBe(true)
  } finally {
    f.dispose()
  }
})

test('account scope changes do not merge a previous account history into newly collected facts', async () => {
  const f = harness({
    reader: async (request) => {
      const reply = page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
      if (reply.ok) reply.value.identityKey = 'a'.repeat(64)
      return reply
    }
  })
  try {
    f.store.loading = false
    await settle()
    io.refresh.mockResolvedValue({
      ok: true,
      value: {
        status: 'completed',
        members: Array.from({ length: 5 }, (_, i) => ({
          memberSlot: i + 1,
          status: 'updated'
        }))
      }
    })
    io.read.mockImplementation(async (request: Request) => {
      const reply = page(request, [{ fetchedAt: '2026-10-15T01:00:00Z', queueRank: rank(30) }])
      if (reply.ok) reply.value.identityKey = 'b'.repeat(64)
      return reply
    })
    await f.control('NButton', (n) => n.props['aria-label'] === '更新当前段位').props.onClick()
    await settle()
    expect(f.chart().props.data.datasets[0].data.map((point: { y: number }) => point.y)).toEqual([
      1230
    ])
    expect(f.all().find((item) => item.props.role === 'status')).toBeUndefined()
  } finally {
    f.dispose()
  }
})

test('leaving while updating cancels only that operation and late replies do not re-read or alter the chart', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
  })
  try {
    f.store.loading = false
    await settle()
    let finish!: (value: unknown) => void
    io.refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    const operation = f
      .control('NButton', (n) => n.props['aria-label'] === '更新当前段位')
      .props.onClick()
    await nextTick()
    f.active.value = false
    await settle()
    expect(io.cancel).toHaveBeenCalledWith(io.refresh.mock.calls[0][0])
    finish({ ok: true, value: { status: 'completed', members: [] } })
    await operation
    await settle()
    expect(io.read).toHaveBeenCalledTimes(5)
    expect(f.chart()).toBeUndefined()
  } finally {
    f.dispose()
  }
})

test('explicit cancellation retains the old curve and re-reads any already committed observations', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
  })
  try {
    f.store.loading = false
    await settle()
    let finish!: (value: unknown) => void
    io.refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    const operation = f
      .control('NButton', (n) => n.props['aria-label'] === '更新当前段位')
      .props.onClick()
    await nextTick()
    f.control('NButton', (n) => n.props['aria-label'] === '取消更新当前段位').props.onClick()
    await settle()
    expect(io.cancel).toHaveBeenCalledWith(io.refresh.mock.calls[0][0])
    finish({ ok: true, value: { status: 'cancelled', members: [] } })
    await operation
    await settle()
    expect(io.read).toHaveBeenCalledTimes(10)
    expect(f.chart().props.data.datasets[0].data[0].y).toBe(1200)
    expect(f.all().some((n) => n.text.includes('更新已取消'))).toBe(true)
    expect(f.all().some((n) => n.text.includes('仍保留'))).toBe(false)
  } finally {
    f.dispose()
  }
})

test('source failure never clears old observations or starts a complete analysis refresh', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
  })
  try {
    f.store.loading = false
    await settle()
    io.refresh.mockRejectedValueOnce(new Error('Synthetic unavailable'))
    await f.control('NButton', (n) => n.props['aria-label'] === '更新当前段位').props.onClick()
    await settle()
    expect(io.read).toHaveBeenCalledTimes(5)
    expect(f.chart().props.data.datasets[0].data[0].y).toBe(1200)
    expect(io.cancel).toHaveBeenCalledTimes(1)
    expect(f.all().some((n) => n.text.includes('更新失败'))).toBe(true)
  } finally {
    f.dispose()
  }
})

test.each([{ enabled: false }, { flag: false }, { active: false }])(
  'does not read when ineligible: %j',
  async (options) => {
    const f = harness(options)
    try {
      await settle()
      expect(io.read).not.toHaveBeenCalled()
      expect(f.chart()).toBeUndefined()
    } finally {
      f.dispose()
    }
  }
)

test.each(['away', 'disabled', 'flag', 'unmount'] as const)(
  'invalidates a pending callback on %s and never requests the next member',
  async (change) => {
    let complete!: (reply: Reply) => void
    const f = harness({
      reader: () =>
        new Promise((resolve) => {
          complete = resolve
        })
    })
    try {
      expect(io.read).toHaveBeenCalledTimes(1)
      if (change === 'away') f.routeVisible.value = false
      else if (change === 'disabled') f.store.settings!.enabled = false
      else if (change === 'flag') f.store.settings!.experimentalLpTrendEnabled = false
      else f.dispose()
      await nextTick()
      complete(
        page(io.read.mock.calls[0][0], [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(50) }])
      )
      await settle()
      expect(io.read).toHaveBeenCalledTimes(1)
      expect(f.chart()).toBeUndefined()
    } finally {
      if (change !== 'unmount') f.dispose()
    }
  }
)

test('narrows the selected member scale while retaining identity and restoring the common scale', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        { fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(request.memberSlot * 10) },
        { fetchedAt: '2026-10-13T03:00:00Z', queueRank: rank(request.memberSlot * 10 + 5) }
      ])
  })
  try {
    await settle()
    const allChart = f.chart().props
    expect(allChart.data.datasets).toHaveLength(5)
    const scale = { min: allChart.options.scales.y.min, max: allChart.options.scales.y.max }
    const secondMemberColor = allChart.data.datasets[1].borderColor
    const boundaryPlugin = allChart.plugins[0]
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](2)
    await nextTick()
    expect(f.chart().props.data.datasets).toHaveLength(1)
    expect(f.chart().props.data.datasets[0].borderColor).toBe(secondMemberColor)
    expect({
      min: f.chart().props.options.scales.y.min,
      max: f.chart().props.options.scales.y.max
    }).not.toEqual(scale)
    expect(f.chart().props.options.scales.y.max - f.chart().props.options.scales.y.min).toBe(100)
    expect(f.chart().props.options.scales.y.title.text).toBe('段位')
    expect(f.chart().props.plugins[0]).toBe(boundaryPlugin)
    expect(f.chart().props.data.datasets[0].spanGaps).toBe(false)
    expect(f.chart().props.data.datasets[0].tension).toBe(0)
    expect(io.observers).toBe(1)
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value']('all')
    await nextTick()
    expect({
      min: f.chart().props.options.scales.y.min,
      max: f.chart().props.options.scales.y.max
    }).toEqual(scale)
    f.control('Segments', (n) => n.props.ariaLabel === '排位相关模式').props['onUpdate:modelValue'](
      'solo'
    )
    await settle()
    expect(io.read.mock.calls.slice(5).every(([request]) => request.queue === 'solo')).toBe(true)
    expect(io.read).toHaveBeenCalledTimes(10)
    for (const n of f.all()) {
      expect(n.focus).not.toHaveBeenCalled()
      expect(n.scrollIntoView).not.toHaveBeenCalled()
    }
  } finally {
    f.dispose()
  }
  expect(io.disconnects).toBe(1)
})

test('distinguishes unresolved identity from no observations and transport failure', async () => {
  const f = harness({
    reader: async (request) => {
      const reply = page(request)
      if (reply.ok) reply.value.status = 'identity-unresolved'
      return reply
    }
  })
  try {
    await settle()
    expect(f.control('StateEmpty').props.text).toBe('尚未读取到段位')
    io.read.mockResolvedValue({
      ok: false,
      error: { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
    })
    f.control('Segments', (n) => n.props.ariaLabel === '排位相关模式').props['onUpdate:modelValue'](
      'solo'
    )
    await settle()
    expect(f.control('StateAlert').props.title).toBe('无法读取记录')
    expect(io.read).toHaveBeenCalledTimes(10)
  } finally {
    f.dispose()
  }
})

test('follows every cursor page without a manual request and retains anomalous facts as plot gaps', async () => {
  const cursors = ['abcdefghijklmnopqrstuvwxyz012345', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345']
  const f = harness({
    reader: async (request) => {
      const depth = request.cursor ? cursors.indexOf(request.cursor) + 1 : 0
      const reply = page(request, [
        {
          fetchedAt: `2026-10-${13 - depth}T01:00:00Z`,
          queueRank: rank(depth === 2 ? 120 : 20)
        }
      ])
      if (reply.ok) reply.value.pagination.nextCursor = cursors[depth] ?? null
      return reply
    }
  })
  try {
    await settle()
    expect(io.read).toHaveBeenCalledTimes(15)
    for (const slot of [1, 2, 3, 4, 5])
      expect(
        io.read.mock.calls
          .filter(([request]) => request.memberSlot === slot)
          .map(([request]) => request.cursor)
      ).toEqual([null, ...cursors])
    expect(f.all().some((n) => n.children.some((c) => c.text.includes('加载更早记录')))).toBe(false)
    expect(f.all().filter((n) => n.props.kind === 'NSelect')).toHaveLength(1)
    expect(f.chart().props.data.datasets[0].data).toEqual([
      { x: Date.parse('2026-10-11T01:00:00Z'), y: Number.NaN },
      { x: Date.parse('2026-10-12T01:00:00Z'), y: 1220 },
      { x: Date.parse('2026-10-13T01:00:00Z'), y: 1220 }
    ])
    // No record count in the toolbar (the chart already shows the points).
    expect(f.all().some((n) => n.text.includes('条记录'))).toBe(false)
  } finally {
    f.dispose()
  }
})

test('a runaway cursor stops at the page cap and leaves an explicit resume', async () => {
  let served = 0
  const f = harness({
    reader: async (request) => {
      const reply = page(
        request,
        request.memberSlot === 1
          ? [
              {
                fetchedAt: new Date(Date.UTC(2026, 9, 13) - ++served * 60_000).toISOString(),
                queueRank: rank(20)
              }
            ]
          : []
      )
      if (reply.ok && request.memberSlot === 1)
        reply.value.pagination.nextCursor = 'abcdefghijklmnopqrstuvwxyz012345'
      return reply
    }
  })
  try {
    for (let i = 0; i < 5; i++) await settle()
    const memberReads = () => io.read.mock.calls.filter(([request]) => request.memberSlot === 1)
    expect(memberReads()).toHaveLength(50)
    expect(io.read).toHaveBeenCalledTimes(54)
    const resume = f.control('NButton', (n) =>
      n.children.some((c) => c.text.includes('加载更早记录'))
    )
    await resume.props.onClick()
    for (let i = 0; i < 5; i++) await settle()
    expect(memberReads()).toHaveLength(100)
    expect(memberReads()[50][0].cursor).toBe('abcdefghijklmnopqrstuvwxyz012345')
    expect(
      f.chart().props.data.datasets.flatMap((d: { data: unknown[] }) => d.data).length
    ).toBeGreaterThan(0)
    expect(f.all().some((n) => n.text.includes('条记录'))).toBe(false)
  } finally {
    f.dispose()
  }
})

test('a failed older page retains that member facts while other members append, without automatic retries', async () => {
  const f = harness({
    reader: async (request) => {
      if (request.cursor && request.memberSlot === 2)
        return {
          ok: false,
          error: { code: 'INVALID_ARGUMENT', message: 'Synthetic cursor expired', retryable: false }
        }
      const reply = page(request, [
        {
          fetchedAt: request.cursor ? '2026-10-12T01:00:00Z' : '2026-10-13T01:00:00Z',
          queueRank: rank(20)
        }
      ])
      if (reply.ok)
        reply.value.pagination.nextCursor = request.cursor
          ? null
          : 'abcdefghijklmnopqrstuvwxyz012345'
      return reply
    }
  })
  try {
    await settle()
    expect(io.read).toHaveBeenCalledTimes(10)
    expect(
      f.chart().props.data.datasets.map((dataset: { data: unknown[] }) => dataset.data.length)
    ).toEqual([2, 1, 2, 2, 2])
    expect(f.control('StateAlert')).toBeTruthy()
    expect(f.all().some((n) => n.children.some((c) => c.text.includes('加载更早记录')))).toBe(false)
    await settle()
    expect(io.read).toHaveBeenCalledTimes(10)
  } finally {
    f.dispose()
  }
})

test('suspends chart and IO while another tab is active, retaining older pages without a record picker', async () => {
  const f = harness({
    reader: async (request) => {
      const reply = page(request, [
        {
          fetchedAt: request.cursor ? '2026-10-12T01:00:00Z' : '2026-10-13T01:00:00Z',
          queueRank: rank(request.cursor ? 0 : 20)
        }
      ])
      if (reply.ok)
        reply.value.pagination.nextCursor = request.cursor
          ? null
          : 'abcdefghijklmnopqrstuvwxyz012345'
      return reply
    }
  })
  try {
    await settle()
    expect(io.read).toHaveBeenCalledTimes(10)
    expect(f.all().filter((n) => n.props.kind === 'NSelect')).toHaveLength(1)
    f.active.value = false
    await settle()
    expect(f.chart()).toBeUndefined()
    expect(io.read).toHaveBeenCalledTimes(10)
    f.active.value = true
    await settle()
    expect(io.read).toHaveBeenCalledTimes(10)
    expect(f.chart().props.data.datasets[0].data[0].y).toBe(1200)
    expect(
      f
        .chart()
        .props.data.datasets.every((dataset: { data: unknown[] }) => dataset.data.length === 2)
    ).toBe(true)
    f.control('Segments', (n) => n.props.ariaLabel === '排位相关模式').props['onUpdate:modelValue'](
      'solo'
    )
    await settle()
    expect(io.read).toHaveBeenCalledTimes(20)
    expect(f.chart().props.data.datasets[0].data).toHaveLength(2)
  } finally {
    f.dispose()
  }
})

test('repeated ranks collapse to run endpoints and dense sessions keep only spaced markers', async () => {
  const at = (minutes: number) => new Date(Date.UTC(2026, 9, 13, 1) + minutes * 60_000)
  const f = harness({
    reader: async (request) =>
      page(
        request,
        request.memberSlot === 1
          ? [
              ...[0, 60, 120, 180].map((m) => ({
                fetchedAt: at(m).toISOString(),
                queueRank: rank(20)
              })),
              { fetchedAt: at(181).toISOString(), queueRank: rank(40) },
              { fetchedAt: at(182).toISOString(), queueRank: rank(22) },
              { fetchedAt: at(183).toISOString(), queueRank: rank(41) },
              { fetchedAt: at(400).toISOString(), queueRank: rank(60) }
            ]
          : []
      )
  })
  try {
    await settle()
    const all = f.chart().props
    expect(all.data.datasets[0].data.map((point: { y: number }) => point.y)).toEqual([
      1220, 1220, 1240, 1222, 1241, 1260
    ])
    expect(f.all().some((n) => n.text.includes('条记录'))).toBe(false)
    expect(all.options.plugins.tooltip.callbacks.title([{ datasetIndex: 0, dataIndex: 1 }])).toBe(
      at(180).toLocaleString('zh-CN')
    )
    // All members: only the latest point keeps its identity marker; hover reaches the rest.
    expect(markerRadii(all.data.datasets[0])).toEqual([0, 0, 0, 0, 0, 3])
    expect(all.options.interaction).toEqual({ mode: 'nearest', intersect: false })
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](1)
    await settle()
    expect(markerRadii(f.chart().props.data.datasets[0])).toEqual([4, 0, 0, 0, 4, 4])
  } finally {
    f.dispose()
  }
})

test('a point that no line segment reaches keeps its marker among missing observations', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        { fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(10) },
        { fetchedAt: '2026-10-13T02:00:00Z', queueRank: { status: 'missing', rank: null } },
        { fetchedAt: '2026-10-13T03:00:00Z', queueRank: rank(30) },
        { fetchedAt: '2026-10-13T04:00:00Z', queueRank: { status: 'unranked', rank: null } },
        { fetchedAt: '2026-10-13T05:00:00Z', queueRank: rank(50) },
        { fetchedAt: '2026-10-13T06:00:00Z', queueRank: rank(60) }
      ])
  })
  try {
    await settle()
    expect(markerRadii(f.chart().props.data.datasets[0])).toEqual([3, 0, 3, 0, 0, 3])
  } finally {
    f.dispose()
  }
})

test('legend shows each plotted line pattern, and every line ends in the same plain dot', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(20) }])
  })
  try {
    await settle()
    const lines = f.all().filter((n) => n.type === 'line')
    const datasets = f.chart().props.data.datasets
    // Members stay distinguishable without color: each legend line repeats its plotted pattern.
    expect(lines.map((n) => n.props['stroke-dasharray'])).toEqual(
      datasets.map((dataset: { borderDash: number[] }) => dataset.borderDash.join(' '))
    )
    expect(new Set(lines.map((n) => n.props['stroke-dasharray'])).size).toBe(5)
    // Markers are thinned on the chart, so neither the legend nor the lines vary by marker shape.
    expect(f.all().filter((n) => ['circle', 'path'].includes(n.type))).toHaveLength(0)
    for (const dataset of datasets)
      expect(dataset).toMatchObject({
        pointStyle: 'circle',
        pointBorderWidth: 0,
        pointBackgroundColor: dataset.borderColor
      })
  } finally {
    f.dispose()
  }
})

test('the plot keeps room beside its first and latest points without changing the time axis', async () => {
  const from = Date.parse('2026-10-13T01:00:00Z')
  const to = Date.parse('2026-10-13T05:00:00Z')
  const f = harness({
    reader: async (request) =>
      page(request, [
        { fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(10) },
        { fetchedAt: '2026-10-13T05:00:00Z', queueRank: rank(40) }
      ])
  })
  try {
    await settle()
    const { options, plugins } = f.chart().props
    // The time range is still exactly the observed range; lines are clipped to the whole plot.
    expect(options.scales.x).toMatchObject({ min: from, max: to, clip: false })
    // Real Chart.js mapping of a laid-out 400 px plot, before and after the chart's layout hooks.
    const x = Object.assign(Object.create(LinearScale.prototype), {
      left: 100,
      right: 500,
      width: 400,
      min: from,
      max: to,
      ticks: [{ value: from }, { value: to }],
      options: { axis: 'x', position: 'bottom', reverse: false, offset: false }
    })
    x.configure()
    expect([x.getPixelForValue(from), x.getPixelForValue(to)]).toEqual([100, 500])
    const chartArea = { left: 100, right: 500, top: 0, bottom: 300 }
    for (const plugin of plugins) plugin.afterLayout?.({ chartArea, scales: { x } })
    // First and latest points sit 16 px inside the plot; their ticks and labels move with them.
    expect([x.getPixelForValue(from), x.getPixelForValue(to)]).toEqual([116, 484])
    expect(x.ticks.map((tick: { value: number }) => x.getPixelForValue(tick.value))).toEqual([
      116, 484
    ])
    expect(chartArea).toEqual({ left: 100, right: 500, top: 0, bottom: 300 })
  } finally {
    f.dispose()
  }
})

test('reading order is filters then member legend then chart, without a duplicate chart heading', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(20) }])
  })
  try {
    await settle()
    const nodes = f.all()
    const filters = nodes.filter((n) => ['Segments', 'NSelect'].includes(n.props.kind))
    expect(filters.map((n) => n.props.kind)).toEqual(['Segments', 'NSelect'])
    expect(nodes.indexOf(filters.at(-1)!)).toBeLessThan(nodes.findIndex((n) => n.type === 'li'))
    expect(nodes.indexOf(nodes.filter((n) => n.type === 'li').at(-1)!)).toBeLessThan(
      nodes.indexOf(f.chart())
    )
    expect(nodes.some((n) => n.type === 'h3')).toBe(false)
  } finally {
    f.dispose()
  }
})

test.each([
  {
    name: 'promotion',
    ranks: [
      { status: 'ranked', rank: { tier: 'BRONZE', division: 'I', leaguePoints: 99 } },
      { status: 'ranked', rank: { tier: 'SILVER', division: 'IV', leaguePoints: 10 } }
    ],
    values: [799, 810]
  },
  {
    name: 'stable high master',
    ranks: [
      { status: 'ranked', rank: { tier: 'MASTER', division: null, leaguePoints: 1420 } },
      { status: 'ranked', rank: { tier: 'MASTER', division: null, leaguePoints: 1420 } }
    ],
    values: [4220, 4220]
  },
  {
    name: 'zero with missing middle',
    ranks: [
      rank(0),
      { status: 'ranked', rank: { tier: 'GOLD', division: 'IV', leaguePoints: null } },
      rank(10)
    ],
    values: [1200, Number.NaN, 1210]
  }
])(
  'selected $name uses its own time extent and padded rank extent, without changing coordinates',
  async ({ ranks, values }) => {
    const f = harness({
      reader: async (request) =>
        page(
          request,
          request.memberSlot === 1
            ? ranks.map((queueRank, index) => ({
                fetchedAt: new Date(Date.UTC(2026, 9, 13, 1 + index)).toISOString(),
                queueRank: queueRank as QueueRank
              }))
            : [
                {
                  fetchedAt: '2025-01-01T00:00:00Z',
                  queueRank: {
                    status: 'ranked',
                    rank: { tier: 'IRON', division: 'IV', leaguePoints: 0 }
                  }
                },
                {
                  fetchedAt: '2027-01-01T00:00:00Z',
                  queueRank: {
                    status: 'ranked',
                    rank: { tier: 'MASTER', division: null, leaguePoints: 9999 }
                  }
                }
              ]
        )
    })
    try {
      await settle()
      const common = f.chart().props.options.scales
      f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](1)
      await settle()
      const { data, options } = f.chart().props
      expect(data.datasets[0].data.map((point: { y: number }) => point.y)).toEqual(values)
      expect(options.scales.x.min).toBe(Date.UTC(2026, 9, 13, 1))
      expect(options.scales.x.max).toBe(Date.UTC(2026, 9, 13, ranks.length))
      const finite = values.filter(Number.isFinite)
      expect(options.scales.y.min).toBeLessThanOrEqual(Math.min(...finite))
      expect(options.scales.y.max).toBeGreaterThanOrEqual(Math.max(...finite))
      expect(options.scales.y.max - options.scales.y.min).toBeGreaterThanOrEqual(100)
      expect(options.scales.y.max - options.scales.y.min).toBeLessThanOrEqual(150)
      expect(options.scales.y.ticks.callback(options.scales.y.min)).toContain('LP')
      f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](
        'all'
      )
      await settle()
      expect(f.chart().props.options.scales.x.min).toBe(common.x.min)
      expect(f.chart().props.options.scales.y.max).toBe(common.y.max)
      expect(io.read).toHaveBeenCalledTimes(5)
    } finally {
      f.dispose()
    }
  }
)

test('a single member with no drawable observations has no fabricated zero chart', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        {
          fetchedAt: '2026-10-13T01:00:00Z',
          queueRank:
            request.memberSlot === 1
              ? { status: 'ranked', rank: { tier: 'GOLD', division: 'IV', leaguePoints: null } }
              : rank(20)
        }
      ])
  })
  try {
    await settle()
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](1)
    await settle()
    expect(f.chart()).toBeUndefined()
    expect(f.all().some((n) => n.text.includes('尚无段位与胜点记录'))).toBe(true)
  } finally {
    f.dispose()
  }
})

test('real Chart.js tick generation for a broad unbounded LP range is snapped to readable integer rank ticks', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        {
          fetchedAt: '2026-10-13T01:00:00Z',
          queueRank: { status: 'ranked', rank: { tier: 'IRON', division: 'IV', leaguePoints: 0 } }
        },
        {
          fetchedAt: '2026-10-13T02:00:00Z',
          queueRank: {
            status: 'ranked',
            rank: { tier: 'MASTER', division: null, leaguePoints: 9999 }
          }
        }
      ])
  })
  try {
    await settle()
    const options = f.chart().props.options.scales.y
    const axis = {
      options,
      min: options.min,
      max: options.max,
      getTickLimit: () => 12,
      _maxDigits: () => 50,
      isHorizontal: () => false,
      ticks: [] as { value: number }[]
    }
    axis.ticks = Reflect.apply(LinearScale.prototype.buildTicks, axis, [])
    options.afterBuildTicks(axis)
    expect(axis.ticks.every((tick) => Number.isInteger(tick.value) && tick.value % 100 === 0)).toBe(
      true
    )
    expect(new Set(axis.ticks.map((tick) => tick.value)).size).toBe(axis.ticks.length)
    expect(
      axis.ticks
        .map((tick) => options.ticks.callback(tick.value))
        .every((label: string) => label.length > 0 && !label.includes('.'))
    ).toBe(true)
    expect(axis.ticks.at(-1)?.value).toBe(12800)
  } finally {
    f.dispose()
  }
})

test('formats distinct close-time and multi-year ticks without losing their distinguishing precision', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        { fetchedAt: '2025-10-13T01:00:05Z', queueRank: rank(20) },
        { fetchedAt: '2026-10-13T01:00:45Z', queueRank: rank(40) }
      ])
  })
  try {
    await settle()
    const tick = f.chart().props.options.scales.x.ticks.callback
    const alignment = Reflect.get(Scale.prototype, '_getXAxisLabelAlignment')
    expect(
      Reflect.apply(
        alignment,
        {
          options: { position: 'bottom', ticks: f.chart().props.options.scales.x.ticks },
          labelRotation: 0
        },
        []
      )
    ).toBe('inner')
    for (const values of [
      [Date.parse('2026-10-13T01:00:05Z'), Date.parse('2026-10-13T01:00:45Z')],
      [Date.parse('2026-10-13T01:00:05.100Z'), Date.parse('2026-10-13T01:00:05.200Z')],
      [Date.parse('2025-10-13T01:00:05Z'), Date.parse('2026-10-13T01:00:05Z')]
    ]) {
      const ticks = values.map((value) => ({ value }))
      expect(new Set(values.map((value, index) => tick(value, index, ticks))).size).toBe(2)
    }
  } finally {
    f.dispose()
  }
})

test('feeds real Chart.js object parsing safe time points for missing LP without bridging gaps', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        { fetchedAt: '2026-10-13T01:00:05Z', queueRank: rank(0) },
        {
          fetchedAt: '2026-10-13T01:00:25Z',
          queueRank: {
            status: 'ranked',
            rank: { tier: 'GOLD', division: 'IV', leaguePoints: null }
          }
        },
        { fetchedAt: '2026-10-13T01:00:45Z', queueRank: rank(40) }
      ])
  })
  try {
    await settle()
    const data = f.chart().props.data.datasets[0].data
    const parse = Reflect.get(DatasetController.prototype, 'parseObjectData')
    const scale = {
      parse: (value: unknown, index: number) =>
        Reflect.apply(LinearScale.prototype.parse, {}, [value, index])
    }
    const parsed = Reflect.apply(parse, { _parsing: {} }, [
      { xScale: scale, yScale: scale },
      data,
      0,
      data.length
    ])
    expect(parsed).toEqual([
      { x: Date.parse('2026-10-13T01:00:05Z'), y: 1200 },
      { x: Date.parse('2026-10-13T01:00:25Z'), y: null },
      { x: Date.parse('2026-10-13T01:00:45Z'), y: 1240 }
    ])
    expect(f.chart().props.data.datasets[0].spanGaps).toBe(false)
  } finally {
    f.dispose()
  }
})

test('time axis preserves all real observations without requiring patch metadata', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [
        { fetchedAt: '2026-10-13T03:00:00Z', queueRank: rank(40) },
        { fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(10) }
      ])
  })
  try {
    await settle()
    expect(f.chart().props.options.scales.x.type).toBe('linear')
    expect(f.chart().props.data.labels).toBeUndefined()
    expect(f.chart().props.data.datasets[0].data).toEqual([
      { x: Date.parse('2026-10-13T01:00:00Z'), y: 1210 },
      { x: Date.parse('2026-10-13T03:00:00Z'), y: 1240 }
    ])
    expect(
      f.chart().props.options.plugins.tooltip.callbacks.title([{ datasetIndex: 0, dataIndex: 1 }])
    ).toBe(new Date('2026-10-13T03:00:00Z').toLocaleString('zh-CN'))
    expect(f.chart().props.options.plugins.tooltip.callbacks.footer).toBeUndefined()
    expect(io.read).toHaveBeenCalledTimes(5)
  } finally {
    f.dispose()
  }
})

test('current history refresh replaces a repeated timestamp atomically without duplicate time points', async () => {
  let refreshed = false
  const f = harness({
    reader: async (request) => {
      const reply = page(request, [
        { fetchedAt: '2026-10-13T03:00:00Z', queueRank: rank(refreshed ? 40 : 30) },
        { fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(10) }
      ])
      if (reply.ok) reply.value.identityKey = 'a'.repeat(64)
      return reply
    }
  })
  try {
    f.store.loading = false
    await settle()
    expect(f.chart().props.data.datasets[0].data.map((p: { y: number }) => p.y)).toEqual([
      1210, 1230
    ])
    io.refresh.mockImplementation(async () => {
      refreshed = true
      return { ok: true, value: { status: 'completed', members: [] } }
    })
    await f.control('NButton', (n) => n.props['aria-label'] === '更新当前段位').props.onClick()
    await settle()
    expect(f.chart().props.data.datasets[0].data).toEqual([
      { x: Date.parse('2026-10-13T01:00:00Z'), y: 1210 },
      { x: Date.parse('2026-10-13T03:00:00Z'), y: 1240 }
    ])
    expect(io.read).toHaveBeenCalledTimes(10)
  } finally {
    f.dispose()
  }
})

test('chart typography uses the app UI family with distinct axis and tooltip hierarchy', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
  })
  try {
    await settle()
    const o = f.chart().props.options
    // CSSOM supplies resolved paints: Canvas must not receive var()/light-dark() expressions.
    expect(f.chart().props.data.datasets.map((dataset: any) => dataset.borderColor)).toEqual(
      Array.from({ length: 5 }, (_, index) => 'rgb(' + (index + 1) + ',120,160)')
    )
    expect(o.font.family).toBe('system-ui, sans-serif')
    expect(o.scales.x.ticks.font).toMatchObject({
      family: 'system-ui, sans-serif',
      size: 12,
      weight: 400
    })
    // Axis text and the tooltip's time are secondary (12); the tooltip's values are body text (14).
    expect(o.scales.y.ticks.font).toMatchObject({ size: 12, weight: 400 })
    expect(o.scales.y.title.font).toMatchObject({ size: 12, weight: 400 })
    expect(o.plugins.tooltip.titleFont).toMatchObject({ size: 12, weight: 400 })
    expect(o.plugins.tooltip.bodyFont).toMatchObject({ size: 14, weight: 400 })
    expect(o.scales.x.title.display).toBe(false)
    expect(o.scales.y.title.display).toBe(false)
    const xTitle = Object.assign(
      f.all().find((n) => n.type === 'span' && n.text === '时间')!,
      { style: { left: '', width: '' } }
    )
    const yTitle = Object.assign(
      f.all().find((n) => n.type === 'span' && n.text === '段位')!,
      { style: { top: '' } }
    )
    f.chart().props.plugins[1].afterLayout({
      chartArea: { left: 100.2, right: 500.2, top: 10, bottom: 300 }
    })
    expect(xTitle.style).toEqual({ left: '100px', width: '400px' })
    expect(yTitle.style.top).toBe('155px')
    // Lines 2; points are filled dots in the line color, radius 3 (selected and hovered 4).
    const plotted = f.chart().props.data.datasets[0]
    expect(markerRadii(plotted)).toEqual([3])
    expect(plotted).toMatchObject({
      borderWidth: 2,
      borderCapStyle: 'round',
      borderJoinStyle: 'round',
      pointStyle: 'circle',
      pointBorderWidth: 0,
      pointBackgroundColor: plotted.borderColor,
      pointHoverRadius: 4,
      pointHoverBackgroundColor: plotted.borderColor,
      pointHitRadius: 5,
      tension: 0,
      spanGaps: false
    })
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value'](1)
    await settle()
    const selected = f.chart().props.data.datasets[0]
    expect(markerRadii(selected)).toEqual([4])
    expect(selected).toMatchObject({
      borderWidth: 2,
      pointBorderWidth: 0,
      pointBackgroundColor: selected.borderColor,
      pointHoverRadius: 4,
      spanGaps: false,
      tension: 0
    })
    f.control('NSelect', (n) => n.props['aria-label'] === '全部成员').props['onUpdate:value']('all')
    await settle()
    expect(markerRadii(f.chart().props.data.datasets[0])).toEqual([3])
    // Axis ticks and titles are secondary text: both axes use the theme's resolved muted paint.
    expect(o.scales.y.ticks.color).toBe('rgb(120,120,120)')
    expect(o.scales.y.title.color).toBe(o.scales.x.ticks.color)
    expect(o.scales.x.title.color).toBe(o.scales.x.ticks.color)
  } finally {
    f.dispose()
  }
})

test('chart budgets ancestor padding, wrapped content and scroll offsets without outer overflow until minimum height', async () => {
  const f = harness({
    reader: async (request) =>
      page(request, [{ fetchedAt: '2026-10-13T01:00:00Z', queueRank: rank(0) }])
  })
  const frames = new Map<number, FrameRequestCallback>()
  let sequence = 0,
    resize = () => {},
    disconnected = 0
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++sequence, callback)
    return sequence
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {}
      disconnect() {
        disconnected++
      }
    }
  )
  const flush = async () => {
    for (const [id, callback] of [...frames]) {
      frames.delete(id)
      callback(0)
    }
    await settle()
  }
  try {
    await settle()
    let region = f.all().find((n) => n.props.role === 'img')!,
      top = 180,
      tail = 64
    const section = f.all().find((n) => n.type === 'section')!
    const height = () => parseFloat(region.props.style.height)
    const viewport = {
      clientHeight: 780,
      clientTop: 0,
      scrollTop: 0,
      get scrollHeight() {
        return Math.max(this.clientHeight, Math.ceil(top + height() + tail))
      },
      getBoundingClientRect: () => ({ top: 0 })
    }
    const wrapper = {
      parentElement: viewport,
      getBoundingClientRect: () => ({ bottom: top + height() + tail - viewport.scrollTop })
    }
    Vue.markRaw(viewport)
    Vue.markRaw(wrapper)
    Object.assign(section, {
      parentElement: wrapper,
      closest: () => viewport,
      getBoundingClientRect: () => ({ bottom: top + height() + 40 - viewport.scrollTop })
    })
    f.active.value = false
    await settle()
    f.active.value = true
    await settle()
    region = f.all().find((n) => n.props.role === 'img')!
    Object.assign(region, {
      getBoundingClientRect: () => ({
        top: top - viewport.scrollTop,
        bottom: top + height() - viewport.scrollTop,
        height: height()
      })
    })
    await flush()
    expect(region.props.style.height).toBe('535px')
    top = 180.4
    tail = 64.4
    resize()
    await flush()
    expect(region.props.style.height).toBe('534px')
    expect(viewport.scrollHeight).toBe(viewport.clientHeight)
    top = 180
    tail = 64
    resize()
    await flush()
    expect(viewport.scrollHeight).toBe(viewport.clientHeight)
    // A multiline legend/status adds height above the chart; older-history controls add tail.
    top += 40
    tail += 52
    resize()
    await flush()
    expect(region.props.style.height).toBe('443px')
    expect(viewport.scrollHeight).toBe(viewport.clientHeight)
    viewport.scrollTop = 24
    resize()
    await flush()
    expect(region.props.style.height).toBe('443px')
    viewport.clientHeight = 1400
    resize()
    await flush()
    expect(region.props.style.height).toBe('760px')
    expect(viewport.scrollHeight).toBe(viewport.clientHeight)
    viewport.clientHeight = 500
    resize()
    await flush()
    expect(region.props.style.height).toBe('320px')
    expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight)
    viewport.clientHeight = 780
    viewport.scrollTop = 0
    resize()
    await flush()
    resize()
    await flush()
    expect(viewport.scrollHeight).toBe(viewport.clientHeight)
    const before = disconnected
    f.active.value = false
    await settle()
    expect(disconnected).toBeGreaterThan(before)
    expect(frames.size).toBe(0)
  } finally {
    f.dispose()
    vi.unstubAllGlobals()
  }
})

test('uses only elapsed time across members and retains missing ranks', async () => {
  const from = '2026-11-01T01:00:00Z'
  const before = '2026-12-01T19:18:09Z'
  const after = '2026-12-01T19:18:15Z'
  const f = harness({
    reader: async (request) =>
      page(
        request,
        request.memberSlot === 1
          ? [
              { fetchedAt: from, queueRank: rank(10) },
              { fetchedAt: '2026-11-15T01:00:00Z', queueRank: rank(120) },
              { fetchedAt: before, queueRank: rank(40) }
            ]
          : [{ fetchedAt: after, queueRank: rank(20) }]
      )
  })
  try {
    await settle()
    const { data, options } = f.chart().props
    expect(
      f
        .all()
        .filter((n) => ['Segments', 'NSelect'].includes(n.props.kind))
        .map((n) => n.props.ariaLabel ?? n.props['aria-label'])
    ).toEqual(['排位相关模式', '全部成员'])
    expect(options.scales.x).toMatchObject({
      type: 'linear',
      min: Date.parse(from),
      max: Date.parse(after)
    })
    expect(data.datasets[0].data).toEqual([
      { x: Date.parse(from), y: 1210 },
      { x: Date.parse('2026-11-15T01:00:00Z'), y: NaN },
      { x: Date.parse(before), y: 1240 }
    ])
    expect(data.datasets[1].data[0].x - data.datasets[0].data[2].x).toBe(6000)
    expect(f.chart().props.data.datasets[0].spanGaps).toBe(false)
    expect(
      f.chart().props.options.plugins.tooltip.callbacks.title([{ datasetIndex: 0, dataIndex: 2 }])
    ).toBe(new Date(before).toLocaleString('zh-CN'))
    expect(io.read).toHaveBeenCalledTimes(5)
  } finally {
    f.dispose()
  }
})
