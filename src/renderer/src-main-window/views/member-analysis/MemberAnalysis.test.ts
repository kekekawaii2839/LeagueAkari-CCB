// sort-imports-ignore
// Register locale mocks before importing renderer components.
import './test-i18n'

import I18nextVue from 'i18next-vue'
import { i18next } from '@renderer-shared/i18n'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createSSRApp, defineComponent, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'

import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'

import { MEMBER_ANALYSIS_DATA_VERSION } from '@shared/shards/member-analysis'
import MemberAnalysis from './MemberAnalysis.vue'

const renderer = vi.hoisted(() => ({
  reload: vi.fn(),
  updateSettings: vi.fn(),
  route: { params: { section: 'roles' } },
  replace: vi.fn(),
  activeTab: ''
}))

// Decorative icon barrels are outside this shell-layout test boundary.
vi.mock('@vicons/carbon', () => ({ Close: () => null, ErrorFilled: () => null }))
vi.mock('@vicons/fluent', () => ({
  ChevronDown20Regular: () => null,
  ChevronRight20Regular: () => null
}))
vi.mock('./MetricHelp.vue', () => ({ default: () => null }))
// Match the LP view's focused harness: decorative icon barrels are outside
// shell SSR assertions; real panes, Chart components and original checks stay live.
vi.mock('@vicons/material', () => ({ RefreshRound: () => null, CloseRound: () => null }))

vi.mock('@renderer-shared/shards', () => ({
  useInstance: () => renderer
}))

vi.mock('vue-router', () => ({
  RouterLink: (_: unknown, { slots }: { slots: Record<string, Function> }) => slots.default?.(),
  useRoute: () => renderer.route,
  useRouter: () => ({ replace: renderer.replace })
}))

vi.mock('./MemberAnalysisHeader.vue', () => ({
  default: defineComponent({
    props: {
      showRefresh: { type: Boolean, default: true },
      showDataTimestamp: { type: Boolean, default: true },
      refreshDisabled: Boolean
    },
    setup:
      (props, { slots }) =>
      () =>
        h(
          'header',
          {
            'data-refresh-visible': String(props.showRefresh),
            'data-refresh-disabled': String(props.refreshDisabled),
            'data-timestamp-visible': String(props.showDataTimestamp)
          },
          slots.filters?.()
        )
  })
}))
vi.mock('./MemberAnalysisFilters.vue', () => ({
  default: defineComponent({
    props: { disabled: Boolean },
    setup: (props) => () =>
      h('input', {
        'aria-label': '复盘筛选测试入口',
        disabled: props.disabled
      })
  })
}))
vi.mock('./MemberAnalysisSettingsDrawer.vue', () => ({
  default: { setup: () => () => null }
}))
vi.mock('./ChampionTierView.vue', () => ({ default: () => null }))
vi.mock('./version-trend/PatchNotesPanel.vue', () => ({ default: () => null }))
vi.mock('./ChampionView.vue', () => ({ default: { setup: () => () => null } }))
// The upstream match-card graph is outside this page-shell test's boundary.
vi.mock('@renderer-shared/components/match-card/MatchCard.vue', () => ({ default: () => null }))
vi.mock('./MatchesView.vue', () => ({ default: { setup: () => () => null } }))
vi.mock('./teamfight/TeamfightPage.vue', () => ({
  default: defineComponent({
    props: { active: Boolean },
    setup: (props) => () => h('div', { 'data-teamfight-active': String(props.active) })
  })
}))
vi.mock('naive-ui', () => {
  const Stub = (props: Record<string, unknown>, { slots }: { slots: Record<string, Function> }) => [
    String(props.title ?? ''),
    String(props.description ?? ''),
    String(props.tab ?? ''),
    slots.default?.(),
    slots.footer?.()
  ]
  return {
    NAlert: Stub,
    NIcon: Stub,
    NButton: Stub,
    NInputNumber: Stub,
    NCheckbox: Stub,
    NPagination: Stub,
    useThemeVars: () => ref({ fontFamily: 'system-ui', primaryColor: '#587c66' }),
    useMessage: () => ({ error: vi.fn(), success: vi.fn() }),
    NDataTable: Stub,
    NEmpty: Stub,
    NProgress: Stub,
    NPopover: Stub,
    NRadioButton: Stub,
    NRadioGroup: Stub,
    NResult: Stub,
    NCard: Stub,
    NCollapse: Stub,
    NCollapseItem: Stub,
    NSelect: Stub,
    NSpin: Stub,
    NStatistic: Stub,
    NSwitch: Stub,
    NTab: Stub,
    NTabPane: Stub,
    NTable: Stub,
    NTabs: (props: Record<string, unknown>, context: { slots: Record<string, Function> }) => {
      if (props.type === 'line') renderer.activeTab = String(props.value)
      return Stub(props, context)
    }
  }
})

const emptyOverview = {
  contractVersion: 1 as const,
  dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
  firstRun: false,
  generatedAt: null,
  source: 'SGP 对局历史与详情',
  gameCount: 0,
  playerCount: 0,
  collectionAudit: null,
  games: [],
  pagination: { nextCursor: null }
}

async function renderState(
  state: 'feature-disabled' | 'first-run' | 'loading' | 'empty' | 'error' | 'ready',
  theme: { mode: 'light' | 'dark'; id: string } = { mode: 'light', id: 'light' },
  experimentalPredictionEnabled?: boolean,
  memberCount = 0
) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useMemberAnalysisStore()
  store.loading = state === 'loading'
  store.settings = {
    enabled: state !== 'feature-disabled',
    members: Array.from({ length: memberCount }, (_, index) => ({
      serverId: 'TEST',
      gameName: `Synthetic ${index + 1}`,
      tagLine: 'TEST_ONLY'
    })),
    historyDepth: 100,
    scanLimitPerMember: 2000,
    historyTag: 'ranked',
    storageLimitGiB: 10,
    opggEnabled: false,
    experimentalPredictionEnabled
  }
  store.capabilities = {
    contractVersion: 1,
    dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
    featureEnabled: state !== 'feature-disabled',
    workerAvailable: true,
    methods: [
      'getCapabilities',
      'getOverview',
      'getSettings',
      'updateSettings',
      'startRefresh',
      'getJob',
      'cancelJob',
      'getStorageStatus',
      'previewCleanup',
      'confirmCleanup'
    ]
  }
  store.overview =
    state === 'loading' || state === 'error'
      ? null
      : state === 'first-run'
        ? { ...emptyOverview, firstRun: true }
        : state === 'ready'
          ? { ...emptyOverview, gameCount: 1, playerCount: 1 }
          : emptyOverview
  store.error =
    state === 'error'
      ? { code: 'INTERNAL_ERROR', message: 'synthetic degraded state', retryable: true }
      : null

  const app = createSSRApp({
    render: () =>
      h('div', { 'data-theme': theme.mode, 'data-theme-id': theme.id }, h(MemberAnalysis))
  })
  app.use(pinia).use(I18nextVue, { i18next })
  return renderToString(app)
}

describe('member analysis native page', () => {
  test('removed event results cannot mount and team navigation keeps the metric table', async () => {
    renderer.route.params.section = 'conversion'
    expect(await renderState('ready')).toContain('data-active-section="roles"')
    renderer.route.params.section = 'team-metrics'
    const html = await renderState('ready')
    expect(html).toContain('团队指标')
    expect(html).not.toContain('事件结果')
  })
  test('activates the teamfight view only on its own team navigation destination', async () => {
    renderer.route.params.section = 'teamfight'
    const html = await renderState('ready')
    expect(html).toContain('团战分析')
    expect(html).toContain('data-teamfight-active="true"')
    renderer.route.params.section = 'team-metrics'
    expect(await renderState('ready')).not.toContain('data-teamfight-active="true"')
  })
  beforeEach(() => {
    vi.clearAllMocks()
    renderer.route.params.section = 'roles'
  })

  test('keeps history filters visible but disabled on both trend pages', async () => {
    for (const section of ['lp-trend', 'version-trend']) {
      renderer.route.params.section = section
      const header = (await renderState('ready')).match(/<header\b[^>]*>.*?<\/header>/s)?.[0]
      const filter = header?.match(/<input[^>]*aria-label="复盘筛选测试入口"[^>]*>/)?.[0]
      expect(filter).toBeDefined()
      expect(/\bdisabled(?:=|\s|>)/.test(filter!)).toBe(true)
      expect(header).toContain('data-refresh-visible="true"')
      expect(header).toContain('data-timestamp-visible="true"')
    }
    renderer.route.params.section = 'roles'
    const roleHtml = await renderState('ready')
    const roleFilter = roleHtml.match(/<input[^>]*aria-label="复盘筛选测试入口"[^>]*>/)?.[0]
    expect(roleFilter).toBeDefined()
    expect(/\bdisabled(?:=|\s|>)/.test(roleFilter!)).toBe(false)
    expect(roleHtml).toContain('data-refresh-visible="true"')
    expect(roleHtml).toContain('data-timestamp-visible="true"')
  })

  test.each([
    ['feature-disabled', '组排分析已关闭'],
    ['first-run', '尚未配置成员'],
    // The one shared spinner carries only a screen-reader label.
    ['loading', '正在加载'],
    ['empty', '当前条件下没有对局'],
    // The notice bar shows a one-line summary; the cause is behind 「详情」.
    ['error', '无法读取分析数据'],
    ['ready', '成员分路']
  ] as const)('renders the %s state', async (state, expectedText) => {
    expect(await renderState(state)).toContain(expectedText)
  })

  test('first use asks to configure members until five exist, then to refresh', async () => {
    const unconfigured = await renderState('first-run')
    expect(unconfigured).toContain('尚未配置成员')
    expect(unconfigured).not.toContain('数据需要刷新')
    const configured = await renderState('first-run', undefined, undefined, 5)
    expect(configured).toContain('数据需要刷新')
    expect(configured).not.toContain('尚未配置成员')
  })

  test('read failure and disabled states follow the spec 4.6 templates', async () => {
    const failed = await renderState('error')
    expect(failed).toContain('重试')
    expect(failed).not.toContain('请稍后重试')
    const disabled = await renderState('feature-disabled')
    expect(disabled).toContain('打开设置')
    expect(disabled).not.toContain('请在设置中启用')
  })

  test('a page with no matching games shows one empty state instead of chart and table', async () => {
    const html = await renderState('ready')
    // Spec 4.6: 「当前条件下没有对局 ［清除筛选］」 once, not separately for the chart and the table.
    const roleView = html.slice(html.indexOf('data-member-pane="roles"'))
    const roleEmpty = roleView.slice(0, roleView.indexOf('</div>', roleView.indexOf('清除筛选')))
    expect(roleEmpty.match(/当前条件下没有对局/g)).toHaveLength(1)
    expect(html).not.toContain('当前筛选下没有分路数据')
    expect(html).toContain('清除筛选')
    expect(html).not.toContain('aria-label="完整指标"')
    // Spec 4.7: units live in the i definition, not as a name suffix such as 「（金币）」.
    expect(html).not.toContain('（金币')
    expect(html).not.toContain('aria-label="阵容胜率预测"')
    expect(html).not.toContain('预测方位')
    expect(html).toContain('对局列表')
    expect(html).not.toContain('逐场对手快照')
    expect(html).not.toContain('对局明细')
  })

  test('does not expose internal error codes or service messages in the error state', async () => {
    const html = await renderState('error')
    expect(html).not.toContain('INTERNAL_ERROR')
    expect(html).not.toContain('synthetic degraded state')
    expect(html).toContain('重试')
  })

  test.each([undefined, false])(
    'rejects a prediction deep link while the experiment is %s',
    async (enabled) => {
      renderer.route.params.section = 'prediction'
      const html = await renderState('ready', undefined, enabled)
      expect(renderer.activeTab).toBe('roles')
      expect(html).not.toContain('aria-label="阵容胜率预测"')
      expect(renderer.replace).toHaveBeenCalledWith({
        name: 'member-analysis',
        params: { section: 'roles' }
      })
    }
  )

  test('shows the prediction page only after opting in', async () => {
    renderer.route.params.section = 'prediction'
    const html = await renderState('ready', undefined, true)
    expect(renderer.activeTab).toBe('prediction')
    expect(html.match(/aria-label="阵容胜率预测"/g)).toHaveLength(1)
    expect(html).toContain('预测方位')
    expect(renderer.replace).not.toHaveBeenCalled()
  })

  test('opens the rank summary as an independent page without redirecting to matches', async () => {
    renderer.route.params.section = 'opponent-ranks'
    const html = await renderState('ready')
    expect(renderer.activeTab).toBe('opponent-ranks')
    expect(renderer.replace).not.toHaveBeenCalled()
    // This fixture has no member games or captured ranks: the rank summary shows its
    // empty state in place of the table.
    expect(html).toMatch(/当前条件下没有对局|还没有对手段位/)
  })

  test('opens conditional filters within metric analysis and keeps the shared match scope', async () => {
    renderer.route.params.section = 'conditional-metrics'
    const html = await renderState('ready')
    expect(renderer.activeTab).toBe('conditional-metrics')
    expect(renderer.replace).not.toHaveBeenCalled()
    expect(html).toContain('指标对比')
    // CM-T10: the label is 「观察指标」 (no leftover 「A」).
    expect(html).toContain('观察指标')
    expect(html).not.toContain('观察指标 A')
    // Conditions apply as they are edited: the page shows the condition editor, not an apply step.
    expect(html).toContain('清除筛选')
    expect(html).not.toContain('应用筛选')
    const filter = html.match(/<input[^>]*aria-label="复盘筛选测试入口"[^>]*>/)?.[0]
    expect(filter).toBeDefined()
    expect(filter).not.toMatch(/\bdisabled(?:=|\s|>)/)
  })

  test.each(['pairs', 'synergy'])(
    'keeps the legacy %s route in the single combination entry without redirecting',
    async (section) => {
      renderer.route.params.section = section
      const html = await renderState('ready')
      expect(renderer.activeTab).toBe('pairs')
      expect(renderer.replace).not.toHaveBeenCalled()
      expect(html).toContain('分路组合')
      expect(html).toContain('成员同队偏差')
      // The combination workspace no longer carries a scope explanation.
      expect(html).not.toContain('按分路搭配统计')
      expect(html).not.toContain('二人全部共同出场')
    }
  )

  test.each(['roles', 'prediction', 'matches', 'opponent-ranks'])(
    'preserves the single header toolbar on %s',
    async (section) => {
      renderer.route.params.section = section
      const html = await renderState('ready', undefined, section === 'prediction')
      const filter = html.match(/<input[^>]*aria-label="复盘筛选测试入口"[^>]*>/)?.[0]
      expect(filter).toBeDefined()
      expect(/\bdisabled(?:=|\s|>)/.test(filter!)).toBe(section === 'prediction')
      expect(html.match(/aria-label="复盘筛选测试入口"/g)).toHaveLength(1)
    }
  )

  test.each([
    ['light', 'light'],
    ['light', 'butter'],
    ['dark', 'dark'],
    ['dark', 'graphite'],
    ['dark', 'cyber'],
    ['light', 'sakura'],
    ['light', 'mint'],
    ['dark', 'aurora']
  ] as const)('renders under %s/%s theme attributes', async (mode, id) => {
    const html = await renderState('first-run', { mode, id })
    expect(html).toContain(`data-theme=\"${mode}\"`)
    expect(html).toContain(`data-theme-id=\"${id}\"`)
  })
})

test('exposes only the current primary section for feature-local layout scoping', async () => {
  renderer.route.params.section = 'scatter'
  expect(await renderState('ready')).toContain('data-active-section="scatter"')
  renderer.route.params.section = 'roles'
  expect(await renderState('ready')).toContain('data-active-section="roles"')
})

vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({
    champions: {
      name: () => '',
      searchKeywords: (id: number) => (id === 1 || id === 266 ? ['合成别名', '测试昵称'] : [])
    }
  })
}))
