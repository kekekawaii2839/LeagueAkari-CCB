// sort-imports-ignore
import '../test-i18n'

import { i18next } from '@renderer-shared/i18n'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import { createRenderer, h, nextTick, ssrContextKey } from 'vue'

import VersionTrendView, {
  calculateTrendPlotHeight,
  calculateTrendTableHeight
} from './VersionTrendView.vue'
import { type TrendRequest, type TrendResult, trendMetrics, trendRequestKey } from './domain'

const leagueState = Vue.reactive({
  gameData: { champions: {} as Record<string, { alias: string; name: string }> }
})
vi.mock('@renderer-shared/shards/league-client/store', () => ({
  useLeagueClientStore: () => leagueState
}))
vi.mock('naive-ui', () => ({
  useThemeVars: () => Vue.computed(() => ({ fontFamily: 'system-ui, sans-serif' })),
  ...Object.fromEntries(
    ['NButton', 'NInput', 'NInputNumber', 'NSelect', 'NPagination'].map((kind) => [
      kind,
      (props: any, { slots }: any) => h('control', { ...props, kind }, slots.default?.())
    ])
  )
}))
vi.mock('../MetricHelp.vue', () => ({
  default: ({ label }: { label: string }) => h('button', label)
}))
// Shared state templates: the notice keeps its summary and the page's action together.
vi.mock('../components/MemberAnalysisAlert.vue', () => ({
  default: {
    props: ['title'],
    setup:
      (props: any, { slots }: any) =>
      () =>
        h('control', { kind: 'StateAlert' }, [
          h('p', { role: 'alert' }, props.title),
          slots.action?.()
        ])
  }
}))
vi.mock('../components/MemberAnalysisEmpty.vue', () => ({
  default: ({ text }: { text: string }) => h('p', { role: 'status' }, text)
}))
vi.mock('../components/MemberAnalysisLoading.vue', () => ({
  default: {
    props: { page: Boolean },
    setup: (props: { page: boolean }) => () =>
      h('control', { kind: 'StateLoading', role: 'status', page: props.page })
  }
}))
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
const descriptor = parse(
  readFileSync(new URL('./VersionTrendView.vue', import.meta.url), 'utf8')
).descriptor
VersionTrendView.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'version-trend-view' }).bindings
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

const request: TrendRequest = {
  axis: 'patch',
  timeBucket: 'day',
  memberId: 'SYNTHETIC_MEMBER_TEST_ONLY',
  role: 'TOP',
  metric: 'player:wcpm',
  champion: null,
  side: 'all',
  outcome: 'all',
  patchFrom: '',
  patchTo: '',
  dateFrom: '',
  dateTo: '',
  durationMin: null,
  durationMax: null,
  includeMemberIds: [],
  excludeMemberIds: [],
  completeness: 'all'
}
function harness(
  axis: TrendRequest['axis'],
  interval = false,
  status: {
    loading?: boolean
    error?: string
    stale?: boolean
    champion?: string
    role?: TrendRequest['role']
    metric?: string
    resultMetric?: TrendResult['metric']
    values?: (number | null)[]
    controlled?: boolean
    points?: TrendResult['points']
    withRetry?: boolean
    noResult?: boolean
  } = {}
) {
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

  const selectedRequest = {
    ...request,
    axis,
    champion: status.champion ?? null,
    role: status.role ?? request.role,
    metric: status.metric ?? request.metric
  }
  const result: TrendResult = {
    generation: 1,
    requestKey: status.stale ? 'stale-synthetic-test-only' : trendRequestKey(selectedRequest),
    metric: status.resultMetric ?? {
      key: 'player:wcpm',
      scope: 'player',
      teamContext: false,
      format: 'num'
    },
    axis,
    timeBucket: 'day',
    selectedGames: 3,
    unknownPatchGames: 0,
    unknownTimestampGames: 0,
    unresolvedIdentityGames: 0,
    legacyGames: 0,
    points: [
      {
        bucketKey: axis === 'patch' ? '15.15' : '2026-01-01',
        label: axis === 'patch' ? '15.15' : '2026-01-01',
        patch: '15.15',
        patches: ['15.15'],
        bucketStartMs: Date.UTC(2026, 0, 1),
        bucketEndMs: Date.UTC(2026, 0, 2),
        observedFromMs: Date.UTC(2026, 0, 1),
        observedToMs: Date.UTC(2026, 0, 1),
        value: 0.5,
        games: 2,
        validGames: 2,
        gameIds: [1, 2],
        validGameIds: [1, 2],
        numerator: 30,
        denominator: 60,
        denominatorUnit: 'minutes',
        wins: 1,
        interval: interval ? { low: 0.2, high: 0.8 } : null,
        connectPrevious: false
      },
      {
        bucketKey: axis === 'patch' ? '15.16' : '2026-01-02',
        label: axis === 'patch' ? '15.16' : '2026-01-02',
        patch: '15.16',
        patches: ['15.16'],
        bucketStartMs: Date.UTC(2026, 0, 2),
        bucketEndMs: Date.UTC(2026, 0, 3),
        observedFromMs: Date.UTC(2026, 0, 2),
        observedToMs: Date.UTC(2026, 0, 2),
        value: null,
        games: 1,
        validGames: 0,
        gameIds: [3],
        validGameIds: [],
        numerator: null,
        denominator: null,
        denominatorUnit: 'minutes',
        wins: 0,
        interval: null,
        connectPrevious: false
      }
    ]
  }
  if (status.points) result.points = status.points
  if (status.values)
    result.points = result.points.map((point, index) => ({
      ...point,
      value: status.values![index]
    }))
  const currentRequest = Vue.ref(selectedRequest)
  const updates = vi.fn(),
    matches = vi.fn(),
    root = node('root')
  const app = renderer.createApp({
    render: () =>
      h(
        VersionTrendView,
        {
          request: currentRequest.value,
          result: status.noResult ? null : result,
          loading: status.loading ?? false,
          error: status.error ?? null,
          members: [{ label: 'Synthetic member', value: selectedRequest.memberId }],
          roles: [
            { label: '上', value: 'TOP' },
            { label: '野', value: 'JUNGLE' }
          ],
          champions: [
            { label: 'Aatrox', value: 'Aatrox' },
            { label: 'Khazix', value: 'Khazix' },
            { label: 'UnknownSyntheticHero', value: 'UnknownSyntheticHero' }
          ],
          filterSummary: '',
          text: (key: string, values?: Record<string, string | number>) =>
            key === 'referenceLine' ? `Reference: ${values?.value}` : key,
          'onUpdate:request': (next: TrendRequest) => {
            updates(next)
            if (status.controlled) currentRequest.value = next
          },
          onMatches: matches
        },
        status.withRetry
          ? {
              'error-action': ({ loading }: { loading: boolean }) =>
                h('retry-action', { disabled: loading })
            }
          : undefined
      )
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  const walk = (n: HostNode): HostNode[] => [n, ...n.children.flatMap(walk)]
  return { all: () => walk(root), result, updates, matches, dispose: () => app.unmount() }
}

type MetricOption = { value: string; label: string; disabled?: boolean }
type MetricGroup = { type: 'group'; key: string; label: string; children: MetricOption[] }
type MetricEntry = MetricOption | MetricGroup
// 胜率 stands alone above the groups; every other metric sits in one group.
const metricLeaves = (options: MetricEntry[]) =>
  options.flatMap((option) => ('children' in option ? option.children : [option]))
const metricGroups = (options: MetricEntry[]) =>
  options.filter((option): option is MetricGroup => 'children' in option)
// The picker shows catalog metrics; the request keeps the trend computation's key.
const metricPicker = (all: HostNode[], value: string) =>
  all.find((node) => node.props.kind === 'NSelect' && node.props.value === value)!

test('translated trend groups and metrics update without changing the request', async () => {
  await i18next.changeLanguage('zh-CN')
  const f = harness('patch')
  const chart = () => f.all().find((node) => node.props.role === 'img')
  const groups = (): MetricGroup[] => metricGroups(metricPicker(f.all(), 'wcpm').props.options)
  const option = (value: string) =>
    metricLeaves(metricPicker(f.all(), 'wcpm').props.options).find((entry) => entry.value === value)
      ?.label
  try {
    expect(chart()?.props['aria-label']).toMatch(/\p{Script=Han}/u)
    expect(groups().every((group) => /\p{Script=Han}/u.test(group.label))).toBe(true)
    await i18next.changeLanguage('en')
    await nextTick()
    expect(groups().every((group) => !/\p{Script=Han}/u.test(group.label))).toBe(true)
    for (const metric of ['wcpm', 'ownStartRate', 'damageTakenPerDeath']) {
      const label = option(metric)
      expect(typeof label).toBe('string')
      expect(label).not.toMatch(/\p{Script=Han}/u)
    }
    expect(chart()?.props['aria-label']).toContain(option('wcpm'))
    expect(f.updates).not.toHaveBeenCalled()
  } finally {
    f.dispose()
    await i18next.changeLanguage('zh-CN')
  }
})

test.each(['patch', 'time'] as const)(
  'removes sample navigation while preserving %s point/table selection and counts',
  async (axis) => {
    const f = harness(axis)
    try {
      const table = f.all().find((node) => node.type === 'table')!
      const headers = table.children.find((node) => node.type === 'thead')!.children[0].children
      expect(headers).toHaveLength(3)
      const allText = f
        .all()
        .map((node) => node.text)
        .join(' ')
      expect(allText).not.toContain('allMatches')
      expect(allText).not.toContain('validMatches')
      // Games column: the games the value is computed from, no per-cell denominator.
      const gamesCells = table.children
        .find((node) => node.type === 'tbody')!
        .children.filter((row) => row.type === 'tr')
        .map((row) => row.children.filter((cell) => cell.type === 'td')[1]?.text.trim())
      expect(gamesCells).toEqual(['2', '0'])
      expect(allText).not.toContain('2/2')
      expect(allText).not.toContain('0/1')
      expect(allText).toContain('missing')
      const points = () =>
        f.all().filter((node) => node.type === 'g' && node.props.role === 'button')
      expect(points()).toHaveLength(2)
      points()[0].props.onClick()
      await nextTick()
      expect(points()[0].props['aria-pressed']).toBe(true)
      expect(
        f
          .all()
          .filter((node) => node.props.kind === 'NButton' && node.props['aria-pressed'] === true)
      ).toHaveLength(1)
      const keyHandlers = points()[0].props.onKeydown
      for (const handler of Array.isArray(keyHandlers) ? keyHandlers : [keyHandlers])
        handler({ key: 'Enter', preventDefault: vi.fn() })
      await nextTick()
      expect(points()[0].props['aria-pressed']).toBe(false)
      expect(f.matches).not.toHaveBeenCalled()
      expect(f.updates).not.toHaveBeenCalled()
      expect(f.result.points.map((point) => [point.gameIds, point.validGameIds])).toEqual([
        [
          [1, 2],
          [1, 2]
        ],
        [[3], []]
      ])
    } finally {
      f.dispose()
    }
  }
)

test('simplifies chart and summaries while retaining interval evidence and advanced filters', async () => {
  const f = harness('patch', true)
  try {
    const text = () =>
      f
        .all()
        .map((node) => node.text)
        .join(' ')
    expect(text()).not.toContain('coverage')
    expect(text()).not.toContain('population')
    expect(text()).not.toContain('uncertainty')
    expect(
      f
        .all()
        .filter((node) => node.props.kind === 'NButton')
        .some((node) => node.text === 'method')
    ).toBe(false)
    // Only four grid lines plus the zero line: no confidence whisker series.
    expect(f.all().filter((node) => node.type === 'line')).toHaveLength(5)
    const intervalCell = f.all().find((node) => node.type === 'td' && node.props.title)
    expect(intervalCell?.props.title).toContain('95%:')
    expect(intervalCell?.props.tabindex).toBe(0)
    expect(intervalCell?.props['aria-label']).toBe(intervalCell?.props.title)
    expect(f.result.points[0].interval).toEqual({ low: 0.2, high: 0.8 })
    const filters = f
      .all()
      .find((node) => node.props.kind === 'NButton' && node.props['aria-expanded'] === false)!
    filters.props.onClick()
    await nextTick()
    expect(f.all().filter((node) => node.props.kind === 'NInputNumber')).toHaveLength(2)
    expect(f.updates).not.toHaveBeenCalled()
  } finally {
    f.dispose()
  }
})

test.each([
  [850, 480, 16, 320],
  [720, 480, 16, 220],
  [420, 480, 16, 80],
  [610, 488, 24, 94],
  [Number.NaN, 480, 16, 240]
])(
  'secondary table budget preserves reachable rows: %s/%s/%s',
  (available, preceding, padding, expected) => {
    expect(calculateTrendTableHeight(available, preceding, padding)).toBe(expected)
  }
)

test.each([
  ['JUNGLE', 'jungle:topGanksPG', 'TOP', 'player:winRate'],
  ['TOP', 'player:laneGankDeathsPG', 'JUNGLE', 'player:winRate'],
  ['JUNGLE', 'player:wcpm', 'TOP', 'player:wcpm']
] as const)(
  'role transition %s/%s to %s retains only applicable metrics',
  async (role, metric, nextRole, expectedMetric) => {
    const f = harness('patch', false, { role, metric })
    try {
      const roleControl = f
        .all()
        .find((node) => node.props.kind === 'Segments' && node.props.ariaLabel === 'role')!
      expect(roleControl.props.modelValue).toBe(role)
      roleControl.props['onUpdate:modelValue'](nextRole)
      await nextTick()
      expect(f.updates).toHaveBeenCalledTimes(1)
      expect(f.updates).toHaveBeenLastCalledWith(
        expect.objectContaining({ role: nextRole, metric: expectedMetric })
      )
    } finally {
      f.dispose()
    }
  }
)

test.each([
  [1104, 684.85, 48, 280, 280],
  [835.2, 684.85, 48, 280, 280],
  [760, 705.6, 48, 280, 202.4],
  [760, 628, 48, 202.4, 202.4],
  [760, 1000, 48, 280, 180],
  [Number.NaN, 705.6, 48, 280, 280]
])(
  'plot budget repositions marks without clipping short-window axes: %s/%s/%s/%s',
  (available, preceding, padding, current, expected) => {
    expect(calculateTrendPlotHeight(available, preceding, padding, current)).toBeCloseTo(expected)
  }
)

test('short-window plot and table budgets leave the header and first row inside the page', () => {
  const plot = calculateTrendPlotHeight(760, 705.6, 48, 280)
  const preceding = 705.6 + plot - 280
  const table = calculateTrendTableHeight(760, preceding, 48)
  expect(table).toBeCloseTo(80)
  expect(preceding + table + 48).toBeLessThanOrEqual(760)
})

test.each(['patch', 'time'] as const)(
  'breaks the %s line at gaps and missing values without filling them',
  async (axis) => {
    const seed = harness(axis)
    const base = seed.result.points[0]
    seed.dispose()
    const points = [
      [0, 0, false],
      [1, 0.2, true],
      [4, 0.6, false],
      [5, null, false],
      [6, 0.8, false],
      [7, 0, true],
      [11, 0.4, false]
    ].map(([day, value, connect]) => ({
      ...base,
      bucketKey: String(day),
      label: String(day),
      bucketStartMs: Date.UTC(2026, 0, Number(day) + 1),
      value: value as number | null,
      connectPrevious: connect as boolean
    }))
    const f = harness(axis, false, { points })
    try {
      const buttons = () =>
        f.all().filter((node) => node.type === 'g' && node.props.role === 'button')
      const lines = () => f.all().filter((node) => node.type === 'line')
      const series = () => lines().filter((node) => node.props.class === 'series')
      expect(buttons()).toHaveLength(points.length)
      expect(f.all().filter((node) => node.type === 'circle')).toHaveLength(6)
      // Five grid lines and the two connected spans; gaps and missing values draw nothing.
      expect(lines()).toHaveLength(7)
      expect(lines().some((node) => node.props['stroke-dasharray'])).toBe(false)
      expect(f.all().find((node) => node.type === 'svg')?.props['aria-describedby']).toBeUndefined()
      for (const [line, from, to] of [
        [series()[0], 0, 1],
        [series()[1], 4, 5]
      ] as const) {
        const first = buttons()[from].children.find((node) => node.type === 'circle')!
        const last = buttons()[to].children.find((node) => node.type === 'circle')!
        expect([line.props.x1, line.props.y1, line.props.x2, line.props.y2]).toEqual([
          first.props.cx,
          first.props.cy,
          last.props.cx,
          last.props.cy
        ])
        expect(line.parent?.props['aria-hidden']).toBe('true')
        expect(line.parent?.props['pointer-events']).toBe('none')
      }
      expect(
        buttons().every((button) => button.children.every((node) => node.type !== 'line'))
      ).toBe(true)
      buttons()[2].props.onClick()
      await nextTick()
      expect(buttons()[2].props['aria-pressed']).toBe(true)
      expect(series()).toHaveLength(2)
      expect(f.result.points.map((point) => point.value)).toEqual([0, 0.2, 0.6, null, 0.8, 0, 0.4])
      expect(f.updates).not.toHaveBeenCalled()
    } finally {
      f.dispose()
    }
  }
)

test('a chosen metric becomes the matching trend of the member', () => {
  const f = harness('patch')
  try {
    const control = metricPicker(f.all(), 'wcpm')
    const options = metricLeaves(control.props.options)
    expect(options).toContainEqual(
      expect.objectContaining({ value: 'pingsPG', label: '场均信号', disabled: false })
    )
    expect(options).toContainEqual(
      expect.objectContaining({ value: 'allInPings', label: '场均开团信号', disabled: false })
    )
    // The member's own value, a whole-team value over the member's matches, or the member's
    // team's event results.
    for (const [id, metric] of [
      ['allInPings', 'player:allInPings'],
      ['damageTakenPerDeath', 'native:damageTakenPerDeath'],
      ['gold15', 'teamOf:gold15'],
      ['gameDuration', 'native:gameDuration'],
      ['killConversionRate', 'team:killConversionRate']
    ]) {
      control.props['onUpdate:value'](id)
      expect(f.updates).toHaveBeenLastCalledWith(expect.objectContaining({ metric }))
    }
  } finally {
    f.dispose()
  }
})

test.each(['TOP', 'JUNGLE'] as const)(
  'personal metrics are the member list of every picker, greyed out by lane for %s',
  (role) => {
    const f = harness('patch', false, { role })
    try {
      const options: MetricEntry[] = metricPicker(f.all(), 'wcpm').props.options
      expect(metricGroups(options).every((group) => group.children.length > 0)).toBe(true)
      expect(metricLeaves(options)).toHaveLength(112)
      const leaf = (value: string) => metricLeaves(options).find((entry) => entry.value === value)
      expect(options[0]).toMatchObject({ value: 'winRate', disabled: false })
      expect(leaf('damageTakenPerDeath')?.disabled).toBe(false)
      expect(leaf('ownStartRate')?.disabled).toBe(role !== 'JUNGLE')
      expect(leaf('laneGankDeathsPG')?.disabled).toBe(role === 'JUNGLE')
      // Match counts are context, not metrics.
      expect(leaf('games')).toBeUndefined()
    } finally {
      f.dispose()
    }
  }
)

test('team metrics are grouped and do not present player-only filters', async () => {
  const f = harness('patch', false, { metric: 'squad:teamGoldDiffEnd' })
  try {
    const selects = f.all().filter((n) => n.props.kind === 'NSelect')
    for (const value of [request.memberId, request.role, null])
      expect(selects.some((n) => n.props.value === value)).toBe(false)
    expect(f.all().some((n) => n.props.kind === 'Segments' && n.props.ariaLabel === 'role')).toBe(
      false
    )
    const metric = metricPicker(f.all(), 'teamGoldDiffEnd')
    expect(metricLeaves(metric.props.options)).toHaveLength(46)
    expect(metricGroups(metric.props.options).map((group) => group.label)).toEqual([
      '资源控制',
      '前期差值',
      '基础与资源',
      '击杀后的兑现',
      '死亡代价',
      '资源团',
      '跨图交换'
    ])
    expect(metricLeaves(metric.props.options).some((option) => option.disabled)).toBe(false)
    metric.props['onUpdate:value']('voidgrubsPG')
    expect(f.updates).toHaveBeenLastCalledWith(
      expect.objectContaining({ metric: 'squad:voidgrubsPG' })
    )
    f.all()
      .find((n) => n.props.kind === 'NButton' && n.children.some((c) => c.text === 'filters'))!
      .props.onClick()
    await nextTick()
    const lineup = f
      .all()
      .filter((n) => n.props.kind === 'NSelect' && Object.hasOwn(n.props, 'multiple'))
    expect(lineup).toHaveLength(2)
    for (const control of lineup)
      expect(control.props.options).toContainEqual(
        expect.objectContaining({
          value: request.memberId,
          disabled: false
        })
      )
  } finally {
    f.dispose()
  }
})

test('scope control switches both the metric catalog and request, and remembers each selection', async () => {
  const f = harness('time', false, { controlled: true })
  try {
    const group = () =>
      f.all().find((n) => n.props.kind === 'Segments' && n.props.ariaLabel === 'metricScope')!
    const picker = (value: string) => metricPicker(f.all(), value)
    expect(group().props.modelValue).toBe('personal')
    expect(group().props.options.map((option: { value: string }) => option.value)).toEqual([
      'personal',
      'team'
    ])
    // 个人 lists every member metric, whole-team ones included (over the member's matches).
    const personal = metricLeaves(picker('wcpm').props.options).map((option) => option.value)
    expect(personal).toEqual(expect.arrayContaining(['wcpm', 'gameDuration', 'killConversionRate']))
    // Single-member metrics have no one value for a whole team.
    group().props['onUpdate:modelValue']('team')
    await nextTick()
    expect(group().props.modelValue).toBe('team')
    expect(f.updates).toHaveBeenLastCalledWith(
      expect.objectContaining({ metric: 'squad:winRate', axis: 'time' })
    )
    expect(
      metricLeaves(picker('winRate').props.options).some((option) => option.value === 'wcpm')
    ).toBe(false)
    picker('winRate').props['onUpdate:value']('gameDuration')
    await nextTick()
    group().props['onUpdate:modelValue']('personal')
    await nextTick()
    expect(picker('wcpm')).toBeTruthy()
    group().props['onUpdate:modelValue']('team')
    await nextTick()
    expect(picker('gameDuration')).toBeTruthy()
    expect(f.updates).toHaveBeenLastCalledWith(
      expect.objectContaining({ metric: 'squad:gameDuration', axis: 'time' })
    )
  } finally {
    f.dispose()
  }
})

test('axis and time bucket switches update only offered values and show buckets for time', async () => {
  const f = harness('patch', false, { controlled: true })
  const segments = (label: string) =>
    f.all().find((n) => n.props.kind === 'Segments' && n.props.ariaLabel === label)
  try {
    expect(segments('axis')!.props.modelValue).toBe('patch')
    expect(segments('timeBucket')).toBeUndefined()
    segments('axis')!.props['onUpdate:modelValue']('patch')
    segments('axis')!.props['onUpdate:modelValue']('hour')
    expect(f.updates).not.toHaveBeenCalled()
    segments('axis')!.props['onUpdate:modelValue']('time')
    await nextTick()
    expect(f.updates).toHaveBeenLastCalledWith(expect.objectContaining({ axis: 'time' }))
    expect(segments('timeBucket')!.props.modelValue).toBe('day')
    expect(
      segments('timeBucket')!.props.options.map((option: { value: string }) => option.value)
    ).toEqual(['day', 'week', 'month'])
    segments('timeBucket')!.props['onUpdate:modelValue']('year')
    expect(f.updates).toHaveBeenCalledTimes(1)
    segments('timeBucket')!.props['onUpdate:modelValue']('month')
    await nextTick()
    expect(f.updates).toHaveBeenLastCalledWith(
      expect.objectContaining({ axis: 'time', timeBucket: 'month' })
    )
    expect(segments('timeBucket')!.props.modelValue).toBe('month')
  } finally {
    f.dispose()
  }
})

test.each([
  { key: 'squad:gameDuration', values: [32, 35], floor: 30, ceiling: 37, scaled: true },
  { key: 'squad:bloodiness', values: [1.4, 1.4], floor: 1, ceiling: 2, scaled: true },
  { key: 'squad:killConversionRate', values: [0.79, 0.8], floor: 78, ceiling: 82, scaled: true },
  { key: 'squad:killConversionRate', values: [1, 1], floor: 90, ceiling: 100, scaled: true },
  {
    key: 'squad:killConversionRate',
    values: [0.91, 0.910000000001],
    floor: 90,
    ceiling: 92,
    scaled: true
  },
  { key: 'jungle:redStartRate', values: [0.95, 1], floor: 0, ceiling: 100, scaled: false },
  { key: 'player:damageConversion', values: [1, 1.4], floor: 0, ceiling: 160, scaled: false },
  { key: 'player:counter', values: [-0.5, 0.5], floor: -50, ceiling: 50, scaled: false },
  { key: 'squad:teamDragonsPG', values: [0, null], floor: 0, ceiling: 1, scaled: false },
  { key: 'squad:gameDuration', values: [null, null], floor: 0, ceiling: 1, scaled: false },
  { key: 'squad:winRate', values: [0.79, 0.8], floor: 0, ceiling: 100, scaled: false },
  { key: 'squad:gold20', values: [500, 800], floor: 0, ceiling: 900, scaled: false }
])('uses meaningful chart bounds for $key with $values', ({ key, values, floor, ceiling }) => {
  const f = harness('patch', false, {
    metric: key,
    resultMetric: trendMetrics.find((metric) => metric.key === key)!,
    values
  })
  try {
    const ticks = f
      .all()
      .filter((node) => node.type === 'text' && node.props['text-anchor'] === 'end')
    expect(ticks).toHaveLength(5)
    // Negative ticks use U+2212 and durations read 分:秒; read them back as numbers.
    const labels = ticks.map((node) => {
      const [minutes, seconds] = node.text.trim().split(':')
      return seconds === undefined
        ? Number.parseFloat(node.text.replace('−', '-'))
        : Number(minutes) + Number(seconds) / 60
    })
    expect(labels[0]).toBeGreaterThanOrEqual(floor)
    expect(labels.at(-1)).toBeLessThanOrEqual(ceiling)
    expect(new Set(labels).size).toBe(labels.length)
  } finally {
    f.dispose()
  }
})

test('out-of-range percentage remains inspectable in the table without plotting a clamped point', () => {
  const key = 'jungle:redStartRate'
  const f = harness('patch', false, {
    metric: key,
    role: 'JUNGLE',
    resultMetric: trendMetrics.find((metric) => metric.key === key)!,
    values: [1, 1.25]
  })
  try {
    expect(f.all().filter((node) => node.type === 'circle')).toHaveLength(1)
    expect(f.all().some((node) => node.type === 'td' && node.text === '125.0%')).toBe(true)
    const labels = f
      .all()
      .filter((node) => node.type === 'text' && node.props['text-anchor'] === 'end')
    expect(labels.at(-1)?.text).toBe('100.0%')
  } finally {
    f.dispose()
  }
})

test.each([
  ['player:gd15', '0'],
  ['player:winRate', '50%'],
  ['team:objectiveFightWinRate', '50%'],
  ['team:killConversionRate', null]
])('plots only the semantic reference for %s', (key, value) => {
  const f = harness('patch', false, {
    metric: key,
    resultMetric: trendMetrics.find((metric) => metric.key === key)!
  })
  try {
    const chart = f.all().find((n) => n.props.role === 'img')!
    const line = chart.children.find((node) => node.type === 'line')
    if (value === null) {
      expect(line).toBeUndefined()
      expect(chart.props['aria-describedby']).toBeUndefined()
      return
    }
    expect(line?.props['stroke-dasharray']).toBeTruthy()
    expect(line?.props.x1).not.toBe(line?.props.x2)
    expect(line?.props.y1).toBe(line?.props.y2)
    const circle = f.all().find((n) => n.type === 'circle')!
    if (value === '0') expect(line?.props.y1).toBeGreaterThan(circle.props.cy)
    else expect(line?.props.y1).toBe(circle.props.cy) // The observation is exactly 0.5.
    const legend = f.all().find((n) => n.props.id === chart.props['aria-describedby'])
    expect(legend?.text).toBe(`Reference: ${value}`)
  } finally {
    f.dispose()
  }
})

test('preserves real loading, failure and retained-result status without coverage prose', () => {
  const f = harness('patch', false, {
    loading: true,
    error: 'Synthetic calculation failure',
    stale: true
  })
  try {
    // Loading and a retained, outdated result share the one spinner; no status prose.
    expect(f.all().filter((node) => node.props.kind === 'StateLoading')).toHaveLength(1)
    expect(f.all().some((node) => node.text === 'loading' || node.text === 'stale')).toBe(false)
    expect(f.all().find((node) => node.props.role === 'alert')?.text).toBe(
      'Synthetic calculation failure'
    )
    expect(f.all().some((node) => node.type === 'table')).toBe(true)
  } finally {
    f.dispose()
  }
})

test('with nothing to show the page-level spinner fills the page; a retained chart keeps its place', () => {
  const spinners = (f: ReturnType<typeof harness>) =>
    f.all().filter((node) => node.props.kind === 'StateLoading')
  const cold = harness('patch', false, { loading: true, noResult: true })
  try {
    expect(spinners(cold).map((node) => node.props.page)).toEqual([true])
  } finally {
    cold.dispose()
  }
  const retained = harness('patch', false, { loading: true, stale: true })
  try {
    // The chart and its table stay; the one spinner sits beside the chart's title.
    const [spinner] = spinners(retained)
    expect(spinner.props.page).toBe(false)
    expect(spinner.parent?.children.some((node) => node.type === 'h3')).toBe(true)
    expect(retained.all().some((node) => node.props.role === 'img')).toBe(true)
    expect(retained.all().some((node) => node.type === 'table')).toBe(true)
  } finally {
    retained.dispose()
  }
  // An earlier "no matches" is not shown under the spinner while the new result is read.
  const emptied = harness('patch', false, { loading: true, stale: true, points: [] })
  try {
    expect(spinners(emptied).map((node) => node.props.page)).toEqual([true])
    expect(emptied.all().some((node) => node.type === 'p' && node.props.role === 'status')).toBe(
      false
    )
  } finally {
    emptied.dispose()
  }
})

test('champion labels follow client resources while canonical filtering and selected values stay stable', async () => {
  leagueState.gameData.champions = {
    '266': { alias: 'Aatrox', name: '暗裔剑魔' },
    '121': { alias: 'Khazix', name: '虚空掠夺者' }
  }
  const f = harness('patch', false, { champion: 'Aatrox' })
  try {
    const select = () =>
      f.all().find((node) => node.props.kind === 'NSelect' && node.props.clearable !== undefined)!
    const options = () => select().props.options
    expect(
      options().map((option: { label: string; value: string }) => [option.label, option.value])
    ).toEqual([
      ['暗裔剑魔', 'Aatrox'],
      ['虚空掠夺者', 'Khazix'],
      ['UnknownSyntheticHero', 'UnknownSyntheticHero']
    ])
    // Each row shows its champion's avatar; an unknown champion shows the empty one.
    expect(options().map((option: { championId: number }) => option.championId)).toEqual([
      266, 121, -1
    ])
    expect(select().props.filter('剑魔', options()[0])).toBe(true)
    expect(select().props.filter('ayjm', options()[0])).toBe(true)
    expect(select().props.filter('测试昵称', options()[0])).toBe(true)
    expect(select().props.filter('aatROX', options()[0])).toBe(true)
    expect(select().props.filter("Kha'Zix", options()[1])).toBe(true)
    expect(select().props.filter('剑魔', options()[1])).toBe(false)
    select().props['onUpdate:value']('Aatrox')
    expect(f.updates).toHaveBeenLastCalledWith(expect.objectContaining({ champion: 'Aatrox' }))
    const updateCount = f.updates.mock.calls.length
    leagueState.gameData.champions = {
      '266': { alias: 'Aatrox', name: 'Aatrox' },
      '121': { alias: 'Khazix', name: 'Kha’Zix' }
    }
    await nextTick()
    expect(options()[0]).toMatchObject({ label: 'Aatrox', value: 'Aatrox' })
    expect(options()[1]).toMatchObject({ label: 'Kha’Zix', value: 'Khazix' })
    expect(f.updates).toHaveBeenCalledTimes(updateCount)
    expect(select().props.value).toBe('Aatrox')
    leagueState.gameData.champions = {}
    await nextTick()
    expect(options()[1]).toMatchObject({ label: 'Khazix', value: 'Khazix' })
    expect(select().props.value).toBe('Aatrox')
  } finally {
    f.dispose()
    leagueState.gameData.champions = {}
  }
})

test.each(['patch', 'time'] as const)(
  'axis and advanced filter remain in the same ordered toolbar for %s',
  async (axis) => {
    const f = harness(axis)
    try {
      const selects = f.all().filter((n) => n.props.kind === 'NSelect')
      const segments = f.all().filter((n) => n.props.kind === 'Segments')
      const member = selects.find((n) => n.props.value === request.memberId)!
      const axisControl = segments.find((n) => n.props.ariaLabel === 'axis')!
      expect(axisControl.props.modelValue).toBe(axis)
      const more = f
        .all()
        .find((n) => n.props.kind === 'NButton' && n.children.some((c) => c.text === 'filters'))!
      expect(axisControl.parent?.parent).toBe(member.parent?.parent)
      expect(more.parent).toBe(member.parent?.parent)
      if (axis === 'time')
        expect(segments.find((n) => n.props.modelValue === 'day')?.parent?.parent).toBe(more.parent)
      more.props.onClick()
      await nextTick()
      expect(f.all().some((n) => n.props.kind === 'NInput')).toBe(true)
      axisControl.props['onUpdate:modelValue'](axis === 'patch' ? 'time' : 'patch')
      expect(f.updates).toHaveBeenLastCalledWith(
        expect.objectContaining({ axis: axis === 'patch' ? 'time' : 'patch' })
      )
    } finally {
      f.dispose()
    }
  }
)

test('long failure copy and scoped retry action share one notice bar without losing loading/stale semantics', async () => {
  const message =
    'Synthetic TEST_ONLY: ' + 'Unavailable observation details with a long identifier. '.repeat(8)
  const state = Vue.reactive({ error: message, loading: true, stale: true, withRetry: true })
  const f = harness('patch', false, state)
  try {
    const alert = () => f.all().find((n) => n.props.role === 'alert')!
    const action = () => f.all().find((n) => n.type === 'retry-action')!
    expect(alert().text).toBe(message)
    // The page's retry action sits in the same notice bar as the summary.
    expect(action().parent).toBe(alert().parent)
    expect(alert().parent?.props.kind).toBe('StateAlert')
    expect(action().props.disabled).toBe(true)
    expect(f.all().some((n) => n.props.kind === 'StateLoading')).toBe(true)
    state.loading = false
    await nextTick()
    expect(action().props.disabled).toBe(false)
    expect(alert().text).toBe(message)
    // A retained result for older filters still shows the spinner.
    expect(f.all().some((n) => n.props.kind === 'StateLoading')).toBe(true)
    state.error = ''
    await nextTick()
    expect(f.all().some((n) => n.type === 'retry-action')).toBe(false)
  } finally {
    f.dispose()
  }
})

vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({
    champions: {
      // As in the app, a champion's name is the client's own.
      name: (id: number) => leagueState.gameData.champions[id]?.name ?? '',
      searchKeywords: (id: number) => (id === 1 || id === 266 ? ['合成别名', '测试昵称'] : [])
    }
  })
}))

vi.mock('@renderer-shared/shards/extra-assets/store', () => ({
  useExtraAssetsStore: () => ({ heroListMap: {} })
}))

test('the chart title is the metric name alone; the scope switch says whose value it is', () => {
  for (const key of ['squad:gold15', 'teamOf:gold15']) {
    const f = harness('patch', false, {
      metric: key,
      resultMetric: trendMetrics.find((metric) => metric.key === key)!
    })
    try {
      const heading = f.all().find((node) => node.type === 'h3')!
      const title = heading.children.map((node) => node.text || node.children[0]?.text).join('')
      expect(title).toBe('团队经济差@15')
    } finally {
      f.dispose()
    }
  }
})
