// sort-imports-ignore
import './test-i18n'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import { compile } from '@vue/compiler-dom'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import {
  createRenderer,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  ref,
  ssrContextKey
} from 'vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import { i18next } from '@renderer-shared/i18n'
import {
  MEMBER_ANALYSIS_CONTRACT_VERSION,
  MEMBER_ANALYSIS_DATA_VERSION
} from '@shared/shards/member-analysis'
import MemberAnalysis from './MemberAnalysis.vue'

// Keep decorative icon-barrel initialization outside lifecycle assertions.
vi.mock('@vicons/carbon', () => ({ Close: () => null, ErrorFilled: () => null }))

const fixture = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
  alertMounts: 0,
  success: vi.fn(),
  error: vi.fn(),
  reload: vi.fn(),
  startRefresh: vi.fn(),
  routeSection: 'roles',
  routerReplace: vi.fn()
}))
vi.mock('@renderer-shared/shards', () => ({ useInstance: () => fixture }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { section: fixture.routeSection } }),
  useRouter: () => ({ replace: fixture.routerReplace })
}))
vi.mock('./MemberAnalysisHeader.vue', () => ({
  default: (_props: unknown, { slots }: any) => h('analysis-header-probe', slots.filters?.())
}))
vi.mock('./MemberAnalysisFilters.vue', () => ({
  default: {
    props: { disabled: Boolean, embedded: Boolean },
    setup: (props: { disabled: boolean; embedded: boolean }) => () =>
      h('global-analysis-filters', {
        disabled: props.disabled,
        embedded: props.embedded
      })
  }
}))
vi.mock('./MemberAnalysisSettingsDrawer.vue', () => ({ default: () => null }))
// Shared state templates have their own tests; keep the shell probes this suite reads.
vi.mock('./components/MemberAnalysisLoading.vue', () => ({
  default: () => h('control', { kind: 'NSpin' })
}))
vi.mock('./components/MemberAnalysisEmpty.vue', () => ({
  default: defineComponent({
    props: { text: String, action: String, actionDisabled: Boolean },
    emits: ['action'],
    setup:
      (props, { emit }) =>
      () =>
        // `title`/`description` keep the older NEmpty probes this suite reads.
        h('control', { kind: 'NEmpty', title: props.text, description: props.text }, [
          props.text,
          props.action
            ? h(
                'control',
                { kind: 'NButton', disabled: props.actionDisabled, onClick: () => emit('action') },
                props.action
              )
            : null
        ])
  })
}))
vi.mock('./components/MemberAnalysisAlert.vue', () => ({
  default: defineComponent({
    props: {
      title: String,
      detail: String,
      type: String,
      retryLabel: String,
      retryDisabled: Boolean,
      onRetry: Function
    },
    setup: (props) => () =>
      h('control', { kind: 'NAlert', title: props.title, type: props.type }, [
        props.title,
        props.detail,
        props.onRetry
          ? h(
              'control',
              { kind: 'NButton', disabled: props.retryDisabled, onClick: props.onRetry },
              props.retryLabel ?? '重试'
            )
          : null
      ])
  })
}))
// This synthetic host has no DOM geometry/observers. The native rail observer
// has its own focused lifecycle tests; keep this suite on shell reading state.
vi.mock('./table-scrollbar-inset', () => ({
  observeTableScrollbarInsets: () => () => {}
}))
vi.mock('./MemberRoleView.vue', () => ({
  default: {
    props: { active: Boolean },
    setup(props: { active: boolean }) {
      fixture.mounts++
      const choice = ref('initial')
      onBeforeUnmount(() => fixture.unmounts++)
      return () =>
        h(
          'button',
          {
            'data-probe': true,
            'data-role-active': props.active,
            onClick: () => {
              choice.value = 'sorted-selected-expanded'
            }
          },
          choice.value
        )
    }
  }
}))
vi.mock('./ChampionTierView.vue', () => ({ default: () => null }))
vi.mock('./version-trend/PatchNotesPanel.vue', () => ({ default: () => h('patch-notes-probe') }))
vi.mock('./ChampionView.vue', () => ({ default: () => null }))
vi.mock('./TeamMetricsView.vue', () => ({ default: () => h('team-metrics-probe') }))
vi.mock('./EarlyConversionView.vue', () => ({ default: () => null }))
vi.mock('./JungleView.vue', () => ({ default: () => null }))
vi.mock('./MatchesView.vue', () => ({ default: () => null }))
vi.mock('./opponent-ranks/OpponentRanksView.vue', () => ({ default: () => null }))
vi.mock('./CombinationView.vue', () => ({ default: () => null }))
vi.mock('./ScatterView.vue', () => ({ default: () => null }))
vi.mock('./conditional-metrics/ConditionalMetricsView.vue', () => ({ default: () => null }))
vi.mock('./prediction', () => ({
  WinPrediction: (props: { active: boolean }) => h('prediction-probe', { active: props.active })
}))
vi.mock('./version-trend/VersionTrendPanel.vue', () => ({
  default: (props: { active: boolean }) => h('version-trend-probe', { active: props.active })
}))
vi.mock('./lp-trend/LpTrendView.vue', () => ({
  default: (props: { active: boolean }) =>
    h('lp-trend-probe', { active: props.active }, 'Synthetic own history empty state')
}))
vi.mock('naive-ui', () => {
  const stub =
    (kind: string) =>
    (props: any, { slots }: any) =>
      h('control', { ...props, kind }, [
        props.title,
        props.description,
        slots.default?.(),
        slots.footer?.()
      ])
  return {
    useMessage: () => ({ success: fixture.success, error: fixture.error }),
    ...Object.fromEntries(
      [
        'NAlert',
        'NButton',
        'NIcon',
        'NEmpty',
        'NProgress',
        'NResult',
        'NSpin',
        'NTab',
        'NTabPane',
        'NTabs'
      ].map((kind) => [kind, stub(kind)])
    ),
    NAlert: defineComponent({
      props: {
        title: String,
        type: String,
        closable: Boolean,
        onClose: Function
      },
      setup(props, { slots }) {
        const visible = ref(true)
        const instance = ++fixture.alertMounts
        return () =>
          visible.value
            ? h('control', { ...props, kind: 'NAlert', noticeInstance: instance }, [
                props.title,
                slots.default?.(),
                props.closable
                  ? h(
                      'button',
                      {
                        'aria-label': '关闭提示',
                        onClick: async () => {
                          if ((await props.onClose?.()) !== false) visible.value = false
                        }
                      },
                      '关闭'
                    )
                  : null
              ])
            : null
      }
    })
  }
})

type HostNode = {
  type: string
  props: Record<string, any>
  children: HostNode[]
  parent: HostNode | null
  text: string
  scrollTop: number
}
const node = (type: string): HostNode => ({
  type,
  props: {},
  children: [],
  parent: null,
  text: '',
  scrollTop: 0
})
// Compile the actual SFC template for Vue's synthetic host; do not copy its
// branches into the test. Native scrolling/focus is separately runtime-tested.
const descriptor = parse(
  readFileSync(new URL('./MemberAnalysis.vue', import.meta.url), 'utf8')
).descriptor
MemberAnalysis.render = new Function(
  'Vue',
  compile(descriptor.template!.content, {
    mode: 'function',
    prefixIdentifiers: true,
    bindingMetadata: compileScript(descriptor, { id: 'reload-behavior' }).bindings
  }).code
)(Vue)

function harness(
  count = 1,
  options: {
    section?: string
    lpEnabled?: boolean
    versionEnabled?: boolean
    predictionEnabled?: boolean
    initialized?: boolean
    enabled?: boolean
    noOverview?: boolean
    // A current publication: no "needs refresh" notice; failures still use the in-page bar.
    currentScope?: boolean
  } = {}
) {
  setActivePinia(createPinia())
  const store = useMemberAnalysisStore()
  store.loading = options.initialized === false
  store.settings =
    options.initialized === false
      ? null
      : ({
          enabled: options.enabled ?? true,
          members: [],
          experimentalLpTrendEnabled: options.lpEnabled ?? false,
          experimentalPredictionEnabled: options.predictionEnabled ?? false,
          experimentalVersionTrendEnabled: options.versionEnabled ?? false
        } as any)
  fixture.routeSection = options.section ?? 'roles'
  fixture.routerReplace.mockReset()
  store.overview = {
    contractVersion: MEMBER_ANALYSIS_CONTRACT_VERSION,
    dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
    generatedAt: '2026-10-13T00:00:00Z',
    source: 'Synthetic',
    firstRun: false,
    gameCount: count,
    playerCount: 5,
    collectionAudit: options.currentScope ? ({ sameTeamScopeVersion: 1 } as any) : null,
    pagination: { nextCursor: null },
    games: count
      ? ([
          {
            gameId: 1,
            timestamp: 1,
            duration: 1800,
            date: '2026-10-13',
            patch: '26.1',
            win: true,
            side: 'Blue',
            players: []
          }
        ] as any)
      : []
  }
  fixture.mounts = fixture.unmounts = fixture.alertMounts = 0
  if (options.noOverview) store.overview = null
  fixture.success.mockReset()
  fixture.error.mockReset()
  fixture.reload.mockReset()
  fixture.startRefresh.mockReset()
  const renderer = createRenderer<HostNode, HostNode>({
    createElement: node,
    createText: (text) => ({ ...node('text'), text }),
    createComment: node,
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
  const root = node('root')
  const app = renderer.createApp({ render: () => h(MemberAnalysis) })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  const all = (): HostNode[] => {
    const walk = (n: HostNode): HostNode[] => [n, ...n.children.flatMap(walk)]
    return walk(root)
  }
  return { store, all, dispose: () => app.unmount() }
}

const descendants = (n: HostNode): HostNode[] => [n, ...n.children.flatMap(descendants)]

describe('published analysis background reload lifecycle', () => {
  test('switching to English updates the current navigation without remounting its pane', async () => {
    const host = harness()
    const tabs = () => host.all().filter((n) => n.props.kind === 'NTab' && n.props.role === 'tab')
    try {
      await nextTick()
      expect(tabs().find((n) => n.props.name === 'roles')?.props.tab).toBe('成员分路')
      const mounts = fixture.mounts
      const unmounts = fixture.unmounts
      await i18next.changeLanguage('en')
      await nextTick()
      expect(tabs().find((n) => n.props.name === 'roles')?.props.tab).toBe('Member roles')
      expect(tabs().find((n) => n.props.name === 'champions')?.props.tab).toBe('Champion pools')
      expect(tabs().find((n) => n.props.name === 'roles')?.props['aria-selected']).toBe(true)
      expect(fixture.routerReplace).not.toHaveBeenCalled()
      expect(fixture.mounts).toBe(mounts)
      expect(fixture.unmounts).toBe(unmounts)
    } finally {
      host.dispose()
      await i18next.changeLanguage('zh-CN')
    }
  })

  test('analysis groups preserve leaf routes and remember the previous group selection', async () => {
    const host = harness()
    try {
      await nextTick()
      const groups = () => host.all().find((n) => n.props.class === 'analysis-group-tabs')!
      const leaves = () =>
        host.all().find((n) => n.props.kind === 'NTabs' && n.props.class === 'analysis-pane-tabs')!
      expect(
        descendants(groups())
          .filter((n) => n.props.kind === 'NTab')
          .map((n) => n.props.name)
      ).toEqual(['personal', 'combination', 'team', 'metrics', 'matches'])
      leaves().props['onUpdate:value']('champions')
      await nextTick()
      groups().props['onUpdate:value']('metrics')
      await nextTick()
      expect(leaves().props.value).toBe('scatter')
      groups().props['onUpdate:value']('personal')
      await nextTick()
      expect(leaves().props.value).toBe('champions')
      expect(fixture.unmounts).toBe(0)
      expect(
        host.all().find((n) => n.props.kind === 'NTabPane' && n.props.name === 'prediction')
      ).toBeUndefined()
    } finally {
      host.dispose()
    }
  })
  test('primary navigation exposes one tab stop and keyboard activation with focus restoration', async () => {
    const host = harness()
    try {
      await nextTick()
      const focus = vi.fn(),
        scrollIntoView = vi.fn()
      const panels = host.all().find((n) => n.props.class === 'member-analysis-navigation')!
      Object.assign(panels, { querySelector: () => ({ focus, scrollIntoView }) })
      const tab = (name: string) =>
        host
          .all()
          .find((n) => n.props.kind === 'NTab' && n.props.name === name && n.props.role === 'tab')!
          .props
      const press = async (name: string, key: string) => {
        const preventDefault = vi.fn()
        tab(name).onKeydown({ key, preventDefault })
        await nextTick()
        await nextTick()
        expect(preventDefault).toHaveBeenCalledOnce()
      }
      expect(tab('roles')).toMatchObject({ role: 'tab', tabindex: 0, 'aria-selected': true })
      expect(tab('champions').tabindex).toBe(-1)
      await press('roles', 'ArrowRight')
      expect(tab('champions').tabindex).toBe(0)
      expect(focus).toHaveBeenCalledWith({ preventScroll: true })
      expect(scrollIntoView).not.toHaveBeenCalled()
      await press('champions', 'End')
      expect(tab('jungle').tabindex).toBe(0)
      await press('jungle', 'Home')
      expect(tab('roles').tabindex).toBe(0)
      await press('roles', 'ArrowLeft')
      expect(tab('jungle').tabindex).toBe(0)
      await press('jungle', ' ')
      await press('jungle', 'Enter')
      expect(tab('jungle')['aria-selected']).toBe(true)
    } finally {
      host.dispose()
    }
  })
  test('restores independent page scroll positions after rendering and rapid tab changes', async () => {
    const host = harness()
    try {
      await nextTick()
      const owner = host.all().find((n) => n.props.class === 'member-analysis-scroll')!
      const switchTab = (section: string) =>
        host
          .all()
          .find((n) => n.props.kind === 'NTabs' && n.props.class === 'analysis-pane-tabs')!
          .props['onUpdate:value'](section)
      owner.scrollTop = 1240
      owner.props.onScroll()
      switchTab('champions')
      // Simulate the browser clamping shared scrollTop for a shorter pane.
      owner.scrollTop = 0
      await nextTick()
      await nextTick()
      expect(owner.scrollTop).toBe(0)
      owner.scrollTop = 320
      owner.props.onScroll()
      switchTab('roles')
      await nextTick()
      await nextTick()
      expect(owner.scrollTop).toBe(1240)
      switchTab('champions')
      switchTab('roles')
      await nextTick()
      await nextTick()
      expect(owner.scrollTop).toBe(1240)
      switchTab('champions')
      await nextTick()
      await nextTick()
      expect(owner.scrollTop).toBe(320)
    } finally {
      host.dispose()
    }
  })

  test('waits for the layout frame and ignores clamped intermediate scroll events across rapid switches', async () => {
    const frames = new Map<number, FrameRequestCallback>()
    let sequence = 0
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(++sequence, callback)
      return sequence
    })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
    const frame = () => {
      const pending = [...frames.values()]
      frames.clear()
      pending.forEach((callback) => callback(0))
    }
    const host = harness()
    try {
      await nextTick()
      const owner = host.all().find((n) => n.props.class === 'member-analysis-scroll')!
      const style = { overflowAnchor: 'auto' }
      Object.assign(owner, { style })
      const switchTab = (section: string) =>
        host
          .all()
          .find((n) => n.props.kind === 'NTabs' && n.props.class === 'analysis-pane-tabs')!
          .props['onUpdate:value'](section)
      owner.scrollTop = 1240
      owner.props.onScroll()
      switchTab('champions')
      owner.scrollTop = 0
      owner.props.onScroll()
      await nextTick()
      expect(style.overflowAnchor).toBe('none')
      frame()
      frame()
      expect(style.overflowAnchor).toBe('auto')
      owner.scrollTop = 320
      owner.props.onScroll()
      switchTab('roles')
      await nextTick()
      // The child pane's layout is not ready at nextTick: the browser has
      // clamped to the outgoing short extent. Restore on the rendering frame.
      owner.scrollTop = 100
      owner.props.onScroll()
      expect(owner.scrollTop).toBe(100)
      frame()
      expect(owner.scrollTop).toBe(1240)
      switchTab('champions')
      switchTab('roles')
      owner.scrollTop = 0
      owner.props.onScroll()
      await nextTick()
      frame()
      frame()
      expect(owner.scrollTop).toBe(1240)
      expect(style.overflowAnchor).toBe('auto')
      switchTab('champions')
      await nextTick()
      frame()
      frame()
      expect(owner.scrollTop).toBe(320)
    } finally {
      host.dispose()
      expect(frames.size).toBe(0)
      vi.unstubAllGlobals()
    }
  })

  test('opens the independent LP pane without an overview and never instantiates legacy result panes', async () => {
    const host = harness(0, { section: 'lp-trend', lpEnabled: true, noOverview: true })
    try {
      await nextTick()
      expect(host.all().find((n) => n.type === 'lp-trend-probe')?.props.active).toBe(true)
      expect(fixture.mounts).toBe(0)
      expect(host.all().some((n) => n.props.title === '尚未配置成员')).toBe(false)
      expect(fixture.routerReplace).not.toHaveBeenCalled()
    } finally {
      host.dispose()
    }
  })

  test('keeps legacy empty, loading and error states protected while the LP tab is enabled', async () => {
    const host = harness(0, { lpEnabled: true, noOverview: true })
    try {
      expect(host.all().some((n) => n.props.title === '尚未配置成员')).toBe(true)
      expect(fixture.mounts).toBe(0)
      host.store.loading = true
      await nextTick()
      expect(host.all().some((n) => n.props.kind === 'NSpin')).toBe(true)
      expect(fixture.mounts).toBe(0)
      host.store.loading = false
      host.store.error = { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
      await nextTick()
      expect(host.all().some((n) => n.props.title === '无法读取分析数据')).toBe(true)
      expect(fixture.mounts).toBe(0)
    } finally {
      host.dispose()
    }
  })

  test.each([{ initialized: false }, { enabled: false }])(
    'retains the initialization/disabled boundary for an LP deep link: %j',
    async (options) => {
      const host = harness(0, {
        ...options,
        section: 'lp-trend',
        lpEnabled: true,
        noOverview: true
      })
      try {
        expect(host.all().some((n) => n.type === 'lp-trend-probe')).toBe(false)
        expect(fixture.mounts).toBe(0)
        expect(
          host
            .all()
            .some((n) =>
              options.initialized === false
                ? n.props.kind === 'NSpin'
                : n.props.title === '组排分析已关闭'
            )
        ).toBe(true)
        expect(fixture.routerReplace).not.toHaveBeenCalled()
      } finally {
        host.dispose()
      }
    }
  )

  test('closing the current LP experiment keeps the route and displays a closed state; enabling does not navigate', async () => {
    const host = harness(0, { section: 'lp-trend', lpEnabled: true, noOverview: true })
    try {
      host.store.settings!.experimentalLpTrendEnabled = false
      await nextTick()
      expect(host.all().some((n) => n.props.description === '段位变化已关闭')).toBe(true)
      expect(host.all().some((n) => n.type === 'lp-trend-probe')).toBe(false)
      expect(fixture.routerReplace).not.toHaveBeenCalled()
      host.store.settings!.experimentalLpTrendEnabled = true
      await nextTick()
      expect(host.all().find((n) => n.type === 'lp-trend-probe')?.props.active).toBe(true)
      expect(fixture.routerReplace).not.toHaveBeenCalled()
    } finally {
      host.dispose()
    }
  })

  test('enabling LP preserves an already-ready legacy component and its local reading state', async () => {
    const host = harness()
    try {
      const probe = host.all().find((n) => n.props['data-probe'])!
      probe.props.onClick()
      host.store.settings!.experimentalLpTrendEnabled = true
      await nextTick()
      expect(host.all().find((n) => n.props['data-probe'])).toBe(probe)
      expect(probe.text).toBe('sorted-selected-expanded')
      expect(fixture.mounts).toBe(1)
      expect(fixture.unmounts).toBe(0)
      expect(fixture.routerReplace).not.toHaveBeenCalled()
      expect(host.all().find((n) => n.type === 'lp-trend-probe')?.props.active).toBe(false)
    } finally {
      host.dispose()
    }
  })

  // Text inside the in-page failure bar (spec 4.6: failures stay in the page, no toast).
  function failureBar(host: ReturnType<typeof harness>) {
    // The neutral 「数据需要刷新」 reminder shares the notice component; skip it.
    const alert = host.all().find((n) => n.props.kind === 'NAlert' && n.props.type !== 'neutral')
    if (!alert) return null
    const inside = (n: HostNode) => {
      for (let at: HostNode | null = n; at; at = at.parent) if (at === alert) return true
      return false
    }
    return {
      title: alert.props.title as string,
      text: host
        .all()
        .filter(inside)
        .map((n) => n.text)
        .join(' ')
    }
  }

  test('a failure keeps retained data and reading state and shows only the in-page bar', async () => {
    const host = harness(1, { currentScope: true })
    try {
      expect(fixture.success).not.toHaveBeenCalled()
      expect(fixture.error).not.toHaveBeenCalled()
      const overview = host.store.overview
      const probe = host.all().find((n) => n.props['data-probe'])!
      probe.props.onClick()
      host.store.job = {
        jobId: 'synthetic-job-1',
        status: 'failed',
        error: { code: 'PIPELINE_FAILED', message: 'private diagnostic' }
      } as any
      host.store.error = { code: 'INTERNAL_ERROR', message: 'private error', retryable: true }
      await nextTick()
      expect(fixture.error).not.toHaveBeenCalled()
      const bar = failureBar(host)!
      expect(bar.title).toBe('无法读取分析数据')
      expect(bar.text).not.toContain('private')
      expect(host.store.overview).toBe(overview)
      expect(host.store.error?.code).toBe('INTERNAL_ERROR')
      expect(probe.text).toBe('sorted-selected-expanded')
    } finally {
      host.dispose()
    }
  })

  test('a generic refresh failure on current data shows only 刷新失败 and retry, never a toast', async () => {
    const host = harness(1, { currentScope: true })
    try {
      const failed = { jobId: 'synthetic-1', status: 'failed', error: { code: 'PIPELINE_FAILED' } }
      host.store.job = failed as any
      await nextTick()
      const bar = failureBar(host)!
      expect(bar.title).toBe('刷新失败')
      expect(bar.text.replace('刷新失败', '').replace('重试', '').trim()).toBe('')
      host.store.job = { ...failed, jobId: 'synthetic-2' } as any
      await nextTick()
      expect(failureBar(host)?.title).toBe('刷新失败')
      expect(fixture.error).not.toHaveBeenCalled()
    } finally {
      host.dispose()
    }
  })

  test('the 数据需要刷新 reminder is the shared notice in its neutral tone with the 刷新 action', async () => {
    const host = harness()
    try {
      await nextTick()
      const notice = host
        .all()
        .find((n) => n.props.kind === 'NAlert' && n.props.title === '数据需要刷新')!
      expect(notice.props.type).toBe('neutral')
      const action = host.all().find((n) => n.props.kind === 'NButton' && n.parent === notice)!
      expect(action.text).toBe('刷新')
      // Fewer than five configured members: refresh is unavailable and the action says so.
      expect(action.props.disabled).toBe(true)
      expect(failureBar(host)).toBeNull()
    } finally {
      host.dispose()
    }
  })

  test('an overview failure on current data shows the short cause in the bar', async () => {
    const host = harness(1, { currentScope: true })
    try {
      const error = { code: 'CLIENT_UNAVAILABLE' as const, message: 'Synthetic', retryable: true }
      host.store.error = error
      await nextTick()
      const bar = failureBar(host)!
      expect(bar.title).toBe('无法读取分析数据')
      expect(bar.text).toContain('未连接英雄联盟客户端')
      expect(bar.text).not.toContain('请')
      expect(fixture.error).not.toHaveBeenCalled()
      expect(fixture.reload).not.toHaveBeenCalled()
      expect(fixture.startRefresh).not.toHaveBeenCalled()
    } finally {
      host.dispose()
    }
  })

  test('same-tick multi-scope validation followed by single navigation keeps the final request', async () => {
    const host = harness()
    try {
      const generation = host.store.overviewGeneration
      expect(host.store.navigateToMatches([1], 'Synthetic support', generation)).toBe(true)
      host.store.navigateToMatch(1, 'Single synthetic support')
      const request = host.store.matchNavigation
      await nextTick()
      expect(host.store.matchListScope).toBeNull()
      expect(host.store.matchNavigation).toBe(request)
      expect(
        host.all().find((n) => n.props.kind === 'NTabs' && n.props.class === 'analysis-pane-tabs')!
          .props.value
      ).toBe('matches')
      host.store.overview = { ...host.store.overview! }
      expect(host.store.navigateToMatches([1], 'Old closure', generation)).toBe(false)
      expect(host.store.matchListScopeError).toBe('stale')
      await nextTick()
      expect(host.store.matchNavigation).toBe(request)
    } finally {
      host.dispose()
    }
  })
  test.each(['success', 'failure'] as const)(
    'preserves the actual pane instance and its reading state: %s',
    async (outcome) => {
      const host = harness(1, { currentScope: true })
      try {
        const probe = host.all().find((n) => n.props['data-probe'])!
        const scroll = host.all().find((n) => n.props.class === 'member-analysis-scroll')!
        probe.props.onClick()
        scroll.scrollTop = 350
        await nextTick()
        host.store.loading = true
        await nextTick()
        expect(host.store.viewState).toBe('ready')
        expect(host.all().find((n) => n.props['data-probe'])).toBe(probe)
        expect(host.all().some((n) => n.props.kind === 'NSpin')).toBe(false)
        if (outcome === 'failure')
          host.store.error = { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
        else host.store.overview = { ...host.store.overview!, generatedAt: '2026-10-13T01:00:00Z' }
        host.store.loading = false
        await nextTick()
        expect(host.all().find((n) => n.props['data-probe'])).toBe(probe)
        expect(probe.text).toBe('sorted-selected-expanded')
        expect(scroll.scrollTop).toBe(350)
        expect(fixture.mounts).toBe(1)
        expect(fixture.unmounts).toBe(0)
        expect(fixture.error).not.toHaveBeenCalled()
        expect(failureBar(host) !== null).toBe(outcome === 'failure')
      } finally {
        host.dispose()
      }
    }
  )

  test('keeps a published zero-result scope on background loading and failure', async () => {
    const host = harness(0, { currentScope: true })
    try {
      host.store.loading = true
      await nextTick()
      expect(host.store.viewState).toBe('empty')
      host.store.loading = false
      host.store.error = { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
      await nextTick()
      expect(host.store.viewState).toBe('empty')
      expect(host.all().some((n) => n.props.kind === 'NEmpty')).toBe(true)
      expect(fixture.error).not.toHaveBeenCalled()
      expect(failureBar(host)?.title).toBe('无法读取分析数据')
    } finally {
      host.dispose()
    }
  })

  test('uses actual legacy semantics and the fixed missing-summary message', async () => {
    const host = harness()
    const text = () =>
      host
        .all()
        .map((n) => n.text)
        .join(' ')
    try {
      host.store.overview!.games[0].metricSemantics = 'legacy-unknown'
      await nextTick()
      // Legacy data shares the one "needs refresh" notice; no derivation or cache wording.
      expect(text()).toContain('数据需要刷新')
      expect(text()).not.toContain('旧推导')
      host.store.job = {
        status: 'failed',
        error: { code: 'SUMMARY_STAT_UNAVAILABLE', message: 'private field diagnostic' }
      } as any
      await nextTick()
      // The in-page failure bar carries this failure; no duplicate toast.
      expect(text()).toContain('部分对局数据不完整')
      expect(text()).not.toContain('private field diagnostic')
      expect(fixture.error).not.toHaveBeenCalled()
      host.store.overview = null
      await nextTick()
      expect(text()).not.toContain('已保留上一版')
      expect(text()).toContain('刷新失败')
    } finally {
      host.dispose()
    }
  })

  test('shows the safe failure while keeping the previous publication readable', async () => {
    const host = harness()
    const text = () =>
      host
        .all()
        .map((node) => node.text)
        .join(' ')
    try {
      host.store.overview = { ...host.store.overview!, accountBindingsOutdated: true }
      await nextTick()
      // Changed bindings and a missing same-team scope share one notice.
      expect(text().split('数据需要刷新').length - 1).toBe(1)
      host.store.job = {
        status: 'failed',
        error: {
          code: 'PIPELINE_FAILED',
          diagnostic: 'identity-verification-failed',
          message: 'private field diagnostic'
        }
      } as any
      await nextTick()
      expect(
        host.all().some((node) => node.props.kind === 'NAlert' && node.props.title === '刷新失败')
      ).toBe(true)
      expect(text()).toContain('成员身份校验未通过')
      expect(text()).not.toContain('private field diagnostic')
      expect(text().split('数据需要刷新').length - 1).toBeLessThanOrEqual(1)
      expect(host.store.viewState).toBe('ready')
      host.store.job = { status: 'cancelled' } as any
      await nextTick()
      expect(host.all().some((node) => node.props.title === '刷新已取消')).toBe(true)
      host.store.job = { status: 'collecting', progress: 0.05, message: 'collecting' } as any
      await nextTick()
      expect(text()).not.toContain('成员身份校验未通过')
      expect(host.all().some((node) => node.props.title === '刷新已取消')).toBe(false)
    } finally {
      host.dispose()
    }
  })

  test.each([
    ['job', '刷新失败', 'startRefresh', false],
    ['reload', '无法读取分析数据', 'reload', false],
    ['job', '刷新失败', 'startRefresh', true],
    ['reload', '无法读取分析数据', 'reload', true]
  ] as const)(
    'the in-page %s failure bar «%s» retries with %s and replaces the toast (current data: %s)',
    async (kind, title, action, currentScope) => {
      const host = harness(1, { currentScope })
      try {
        if (kind === 'job')
          host.store.job = {
            jobId: 'synthetic-bar',
            status: 'failed',
            error: { code: 'PIPELINE_FAILED' }
          } as any
        else host.store.error = { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
        await nextTick()
        const alert = host
          .all()
          .find((n) => n.props.kind === 'NAlert' && n.props.type !== 'neutral')!
        expect(alert.props.title).toBe(title)
        expect(fixture.error).not.toHaveBeenCalled()
        const retry = host.all().find((n) => n.props.kind === 'NButton' && n.parent === alert)!
        retry.props.onClick()
        expect(fixture[action]).toHaveBeenCalledTimes(1)
        expect(fixture[action === 'reload' ? 'startRefresh' : 'reload']).not.toHaveBeenCalled()
      } finally {
        host.dispose()
      }
    }
  )

  test('notifies only for changed publications and never for a failed refresh', async () => {
    const host = harness(1, { currentScope: true })
    try {
      host.store.overview = { ...host.store.overview! }
      await nextTick()
      expect(fixture.success).not.toHaveBeenCalled()
      host.store.overview = { ...host.store.overview!, generatedAt: '2026-10-13T01:00:00Z' }
      await nextTick()
      expect(fixture.success).toHaveBeenCalledExactlyOnceWith('分析已更新', {
        closable: true,
        duration: 3000
      })
      host.store.loading = true
      await nextTick()
      host.store.overview = { ...host.store.overview! }
      host.store.loading = false
      await nextTick()
      expect(fixture.success).toHaveBeenCalledTimes(1)
      host.store.overview = { ...host.store.overview!, playerCount: 6 }
      await nextTick()
      expect(fixture.success).toHaveBeenCalledTimes(2)
      host.store.error = { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
      host.store.overview = { ...host.store.overview!, playerCount: 7 }
      await nextTick()
      expect(fixture.success).toHaveBeenCalledTimes(2)
      expect(fixture.error).not.toHaveBeenCalled()
      expect(failureBar(host)?.title).toBe('无法读取分析数据')
      expect(
        host
          .all()
          .map((n) => n.text)
          .join(' ')
      ).not.toContain('分析已更新')
    } finally {
      host.dispose()
    }
  })

  test('keeps the prediction tab label fixed across session-only statuses without recreating the other pane', async () => {
    const host = harness()
    try {
      host.store.settings!.experimentalPredictionEnabled = true
      for (const status of ['idle', 'running', 'completed', 'unavailable', 'failed'] as const) {
        host.store.predictionTaskStatus = status
        await nextTick()
        const tab = host
          .all()
          .find((n) => n.props.kind === 'NTabPane' && n.props.name === 'prediction')!
        expect(tab.props.tab).toBe('阵容胜率预测')
        expect(fixture.mounts).toBe(1)
        expect(fixture.unmounts).toBe(0)
      }
    } finally {
      host.dispose()
    }
  })

  test('keeps valid match selection through reload and only clears an excluded selection', async () => {
    const host = harness()
    try {
      host.store.navigateToMatch(1, 'Synthetic evidence')
      const request = host.store.matchNavigation
      host.store.loading = true
      host.store.job = { status: 'completed' } as any
      host.store.overview = { ...host.store.overview! }
      await nextTick()
      expect(host.store.matchNavigation).toBe(request)
      host.store.filters.query = 'excluded'
      await nextTick()
      expect(host.store.matchNavigation).toBeNull()
      expect(host.store.matchNavigationFeedback).not.toBe('')
    } finally {
      host.dispose()
    }
  })

  test('still initializes without published data and exits on explicit disable', async () => {
    const host = harness()
    try {
      host.store.overview = null
      host.store.loading = true
      await nextTick()
      expect(host.store.viewState).toBe('loading')
      expect(host.all().some((n) => n.props.kind === 'NSpin')).toBe(true)
      host.store.loading = false
      host.store.error = { code: 'INTERNAL_ERROR', message: 'Synthetic', retryable: true }
      await nextTick()
      expect(host.store.viewState).toBe('error')
      host.store.settings!.enabled = false
      host.store.loading = true
      await nextTick()
      expect(host.store.viewState).toBe('feature-disabled')
    } finally {
      host.dispose()
    }
  })
})

test('version experiment has its own empty-state entry and closing does not navigate', async () => {
  const host = harness(0, { section: 'version-trend', versionEnabled: true, noOverview: true })
  try {
    await nextTick()
    expect(host.all().some((n) => n.type === 'version-trend-probe')).toBe(true)
    expect(fixture.mounts).toBe(0)
    host.store.settings!.experimentalVersionTrendEnabled = false
    await nextTick()
    expect(host.all().some((n) => n.type === 'version-trend-probe')).toBe(false)
    expect(fixture.routerReplace).not.toHaveBeenCalled()
    host.store.settings!.experimentalVersionTrendEnabled = true
    await nextTick()
    expect(host.all().some((n) => n.type === 'version-trend-probe')).toBe(true)
    expect(fixture.routerReplace).not.toHaveBeenCalled()
  } finally {
    host.dispose()
  }
})

test.each([
  ['prediction', 'prediction-probe'],
  ['version-trend', 'version-trend-probe']
])(
  'the %s pane returns when refreshed data matches the merged account settings',
  async (section, probe) => {
    const host = harness(1, { section, versionEnabled: true, predictionEnabled: true })
    try {
      host.store.settings!.members = [
        {
          serverId: 'TEST',
          gameName: 'Primary',
          tagLine: 'TEST',
          alternateAccounts: [{ gameName: 'Alternate', tagLine: 'TEST' }]
        }
      ]
      const old = host.store.overview!
      host.store.overview = { ...old, accountBindingsOutdated: true }
      await nextTick()
      expect(host.all().some((n) => n.type === probe)).toBe(false)
      expect(host.all().some((n) => n.props.description === '数据需要刷新')).toBe(true)

      host.store.overview = {
        ...old,
        collectionAudit: { accountBindingFingerprint: 'a'.repeat(64) } as NonNullable<
          typeof old.collectionAudit
        >
      }
      await nextTick()
      expect(host.all().some((n) => n.type === probe)).toBe(true)
    } finally {
      host.dispose()
    }
  }
)
test.each([{ initialized: false }, { enabled: false }])(
  'version deep link respects initial/disabled boundary %j',
  async (options) => {
    const host = harness(0, {
      ...options,
      section: 'version-trend',
      versionEnabled: true,
      noOverview: true
    })
    try {
      await nextTick()
      expect(host.all().some((n) => n.type === 'version-trend-probe')).toBe(false)
    } finally {
      host.dispose()
    }
  }
)

test.each(['lp-trend', 'version-trend'])(
  'independent trends keep the shared filters mounted but disabled: %s',
  async (section) => {
    const host = harness(0, { section, lpEnabled: true, versionEnabled: true, noOverview: true })
    try {
      await nextTick()
      expect(host.all().find((n) => n.type === 'global-analysis-filters')?.props).toMatchObject({
        disabled: true,
        embedded: true
      })
      expect(fixture.routerReplace).not.toHaveBeenCalled()
    } finally {
      host.dispose()
    }
  }
)

test('global source/context explanation is removed while overview metadata and controls remain', async () => {
  const host = harness()
  try {
    await nextTick()
    expect(host.all().some((n) => n.props['aria-label'] === '当前分析范围')).toBe(false)
    expect(host.all().some((n) => n.type === 'global-analysis-filters')).toBe(true)
    expect(host.store.overview?.source).toBe('Synthetic')
  } finally {
    host.dispose()
  }
})

test('the one global filter set is inside the top header instead of an independent scroll row', async () => {
  const host = harness()
  try {
    await nextTick()
    const filters = host.all().filter((n) => n.type === 'global-analysis-filters')
    expect(filters).toHaveLength(1)
    expect(filters[0].props.embedded).toBe(true)
    expect(filters[0].parent?.type).toBe('analysis-header-probe')
  } finally {
    host.dispose()
  }
})

test('roles receives explicit false active state after leaving its lazy pane', async () => {
  const host = harness()
  try {
    await nextTick()
    expect(host.all().find((n) => n.props['data-probe'])?.props['data-role-active']).toBe(true)
    host
      .all()
      .find((n) => n.props.kind === 'NTabs' && n.props.class === 'analysis-pane-tabs')!
      .props['onUpdate:value']('matches')
    await nextTick()
    expect(host.all().find((n) => n.props['data-probe'])?.props['data-role-active']).toBe(false)
    expect(fixture.mounts).toBe(1)
  } finally {
    host.dispose()
  }
})

test('renders only the active group leaves, direct combination destinations, and no redundant singleton row', async () => {
  const host = harness()
  try {
    await nextTick()
    const groups = () => host.all().find((n) => n.props.class === 'analysis-group-tabs')!
    const secondary = () => host.all().find((n) => n.props.class === 'analysis-section-tabs')
    const destinations = () =>
      secondary()
        ? descendants(secondary()!)
            .filter((n) => n.props.kind === 'NTab')
            .map((n) => n.props.name)
        : []
    expect(destinations()).toEqual(['roles', 'champions', 'jungle'])
    groups().props['onUpdate:value']('combination')
    await nextTick()
    expect(destinations()).toEqual(['pairs', 'synergy'])
    secondary()!.props['onUpdate:value']('synergy')
    await nextTick()
    expect(secondary()!.props.value).toBe('synergy')
    expect(host.all().find((n) => n.props.class === 'analysis-pane-tabs')!.props.value).toBe(
      'pairs'
    )
    groups().props['onUpdate:value']('team')
    await nextTick()
    expect(secondary()!.props.value).toBe('team-metrics')
    expect(destinations()[0]).toBe('team-metrics')
    expect(host.all().some((n) => n.type === 'team-metrics-probe')).toBe(true)
    expect(destinations()).toContain('champion-tier')
    expect(destinations()).not.toContain('bans')
    expect(destinations()).not.toContain('synergy')
    groups().props['onUpdate:value']('combination')
    await nextTick()
    expect(secondary()!.props.value).toBe('synergy')
    groups().props['onUpdate:value']('matches')
    await nextTick()
    expect(secondary()).toBeUndefined()
    expect(host.all().find((n) => n.props.class === 'analysis-pane-tabs')!.props.value).toBe(
      'matches'
    )
    const navigation = host.all().find((n) => n.props.class === 'member-analysis-navigation')!
    expect(navigation.parent?.props.class).toBe('member-analysis-scroll')
    expect(descendants(navigation).filter((n) => n.props.kind === 'NTabs')).toHaveLength(1)
  } finally {
    host.dispose()
  }
})

test('redirects an old ban statistics deep link to team metrics', async () => {
  const host = harness(10, { section: 'bans' })
  try {
    await nextTick()
    expect(host.all().some((n) => n.type === 'team-metrics-probe')).toBe(true)
    expect(fixture.routerReplace).toHaveBeenCalledWith({
      name: 'member-analysis',
      params: { section: 'team-metrics' }
    })
  } finally {
    host.dispose()
  }
})

test.each([
  ['collection-failed', '读取对局失败'],
  ['worker-failed', '分析出错'],
  ['identity-worker-unavailable', '分析出错'],
  ['identity-worker-failed', '分析出错'],
  ['identity-verification-failed', '成员身份校验未通过'],
  ['publication-failed', '保存分析结果失败']
])(
  'job diagnostic %s shows a stable recovery stage without raw messages',
  async (diagnostic, message) => {
    const host = harness()
    try {
      host.store.job = {
        jobId: 'synthetic-diagnostic',
        status: 'failed',
        error: { code: 'PIPELINE_FAILED', diagnostic, message: 'SYNTHETIC_PRIVATE_DETAILS' }
      } as any
      await nextTick()
      const alert = host.all().find((n) => n.props.kind === 'NAlert' && n.props.type !== 'neutral')!
      const labels = host
        .all()
        .filter((n) => {
          for (let at: typeof n | null = n; at; at = at.parent) if (at === alert) return true
          return false
        })
        .map((n) => n.text)
        .join(' ')
      expect(fixture.error).not.toHaveBeenCalled()
      expect(labels).toContain(message)
      expect(labels).not.toContain('SYNTHETIC_PRIVATE_DETAILS')
      // Player-facing wording only: no worker, process or cache details.
      expect(labels).not.toMatch(/线程|主进程|开发版|清理/)
      // Spec 4.6: the short cause phrase only; the retry button carries the action.
      expect(labels).not.toMatch(/请|后重试/)
    } finally {
      host.dispose()
    }
  }
)

vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({
    champions: {
      name: () => '',
      searchKeywords: (id: number) => (id === 1 || id === 266 ? ['合成别名', '测试昵称'] : [])
    }
  })
}))
