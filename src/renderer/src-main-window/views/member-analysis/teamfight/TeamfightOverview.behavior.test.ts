// sort-imports-ignore
import '../test-i18n'
import { readFileSync } from 'node:fs'
import { i18next } from '@renderer-shared/i18n'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { afterEach, expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import TeamfightOverview from './TeamfightOverview.vue'
import {
  TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS,
  buildTeamfightOverview,
  type TeamfightOverviewEntry,
  type TeamfightOverviewFilters
} from './overview-domain'

vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({ champions: { name: (id: number) => `Hero ${id}` } })
}))
const { control } = vi.hoisted(() => ({
  control: (kind: string) => ({
    inheritAttrs: false,
    setup:
      (_props: unknown, { attrs, slots }: { attrs: Record<string, unknown>; slots: Vue.Slots }) =>
      () =>
        Vue.h('control', { ...attrs, kind }, slots.default?.())
  })
}))
vi.mock('@renderer-shared/components/match-card/icons/Atakhan.vue', () => ({
  default: () => Vue.h('svg')
}))
vi.mock('@renderer-shared/components/match-card/icons/Baron.vue', () => ({
  default: () => Vue.h('svg')
}))
vi.mock('@renderer-shared/components/match-card/icons/Dragon.vue', () => ({
  default: () => Vue.h('svg')
}))
vi.mock('@renderer-shared/components/match-card/icons/RiftHerald.vue', () => ({
  default: () => Vue.h('svg')
}))
vi.mock('@renderer-shared/components/match-card/icons/Tower.vue', () => ({
  default: () => Vue.h('svg')
}))
vi.mock('@renderer-shared/components/match-card/icons/VoidGrub.vue', () => ({
  default: () => Vue.h('svg')
}))
vi.mock('@renderer-shared/components/widgets/ChampionIcon.vue', () => ({
  default: Vue.defineComponent({
    props: { championId: Number },
    setup: (props) => () => Vue.h('champion-portrait', { championId: props.championId })
  })
}))
vi.mock('@renderer-shared/shards/extra-assets/store', () => ({
  useExtraAssetsStore: () => ({ heroListMap: {} })
}))
vi.mock('@renderer-shared/shards/league-client/store', () => ({
  useLeagueClientStore: () => ({
    gameData: { champions: { 64: { alias: 'LeeSin', name: 'Lee Sin' } } }
  })
}))
vi.mock('naive-ui', () =>
  Object.fromEntries(['NButton', 'NEmpty', 'NIcon', 'NSelect'].map((kind) => [kind, control(kind)]))
)
vi.mock('../components/MemberAnalysisSegments.vue', () => ({ default: control('segments') }))
vi.mock('../MetricHelp.vue', () => ({ default: control('help') }))
// The member cell's avatar needs the app store; here it shows the row's own label.
vi.mock('../MemberTableIdentity.vue', () => ({
  default: {
    props: ['player', 'name'],
    setup: (props: { player: string; name?: string }) => () =>
      Vue.h('span', { title: props.player }, props.name ?? props.player)
  }
}))
vi.mock('./TeamfightRowDetails.vue', () => ({ default: control('row-details') }))

const { descriptor } = parse(
  readFileSync(new URL('./TeamfightOverview.vue', import.meta.url), 'utf8')
)
TeamfightOverview.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'teamfight-overview-behavior' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)

// A minimal host exercises the real handlers without claiming browser layout acceptance.
class Host {
  attrs: Record<string, any> = {}
  text = ''
  parent: Host | null = null
  children: Host[] = []
  isConnected = true
  focus = vi.fn()
  scrollIntoView = vi.fn()
  constructor(public kind: string) {
    Vue.markRaw(this)
  }
  contains(target: Host): boolean {
    return this === target || this.children.some((child) => child.contains(target))
  }
}
const renderer = Vue.createRenderer<Host, Host>({
  createElement: (kind) => new Host(kind),
  createComment: (text) => Object.assign(new Host('comment'), { text }),
  createText: (text) => Object.assign(new Host('text'), { text }),
  setText: (node, text) => {
    node.text = text
  },
  setElementText: (node, text) => {
    node.text = text
    node.children = []
  },
  patchProp: (node, key, _previous, next) => {
    node.attrs[key] = next
  },
  parentNode: (node) => node.parent,
  nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  insert(node, parent, anchor) {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, node)
    node.parent = parent
  },
  remove(node) {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    node.parent = null
    node.isConnected = false
  }
})
const walk = (node: Host): Host[] => [node, ...node.children.flatMap(walk)]
const text = (node: Host): string =>
  [node.text, ...node.children.map(text)].filter(Boolean).join(' ')

const games = [
  {
    gameId: 41,
    side: 'Red' as const,
    duration: 1800,
    players: [{ player: 'member-A', role: 'JUNGLE' as const, champion: 'LeeSin', participantId: 6 }]
  },
  {
    gameId: 42,
    side: 'Red' as const,
    duration: 1200,
    players: [{ player: 'member-A', role: 'JUNGLE' as const, champion: '64' }]
  },
  {
    gameId: 43,
    side: 'Blue' as const,
    duration: 1050,
    players: [{ player: 'member-A', role: 'JUNGLE' as const, champion: '64', participantId: 1 }]
  },
  {
    gameId: 44,
    side: 'Red' as const,
    duration: 1240,
    players: [{ player: 'member-A', role: 'JUNGLE' as const, champion: '64', participantId: 6 }]
  },
  {
    gameId: 45,
    side: 'Red' as const,
    duration: 1240,
    players: [{ player: 'member-A', role: 'JUNGLE' as const, champion: '64', participantId: 6 }]
  }
]
const entries = new Map<number, TeamfightOverviewEntry>([
  [
    41,
    {
      status: 'ready',
      blueParticipantIds: [1, 2, 3, 4, 5],
      redParticipantIds: [6, 7, 8, 9, 10],
      skippedKillEvents: 1,
      waves: [
        {
          startMs: 805000,
          zone: 'mid',
          participantIds: [1, 2, 6, 7, 8],
          blueKills: 1,
          redKills: 3,
          unattributedKills: 0,
          resources: [{ timestampMs: 826000, kind: 'dragon', team: 100 }]
        },
        {
          startMs: 1210000,
          zone: 'top-side',
          participantIds: [1, 2, 6, 7, 8],
          blueKills: 1,
          redKills: 0,
          unattributedKills: 1,
          resources: [{ timestampMs: 1217000, kind: 'tower', team: null }]
        }
      ]
    }
  ],
  [
    42,
    {
      status: 'ready',
      blueParticipantIds: [1, 2, 3, 4, 5],
      redParticipantIds: [6, 7, 8, 9, 10],
      skippedKillEvents: 0,
      waves: []
    }
  ],
  [43, { status: 'unavailable', reason: 'timeline-missing' }],
  [44, { status: 'error' }]
])

let keydown: (event: { key: string; target: Host; preventDefault: () => void }) => void
function stubDocument() {
  vi.stubGlobal('HTMLElement', Host)
  vi.stubGlobal('document', {
    addEventListener: (_type: string, handler: typeof keydown) => {
      keydown = handler
    },
    removeEventListener: vi.fn()
  })
}
afterEach(async () => {
  vi.unstubAllGlobals()
  await i18next.changeLanguage('zh-CN')
})

async function mount(scopedGames: Parameters<typeof buildTeamfightOverview>[0] = games) {
  await i18next.changeLanguage('en')
  stubDocument()
  const root = new Host('root')
  const filters = Vue.ref({ ...TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS })
  const retry = vi.fn()
  const toggleDebug = vi.fn()
  const app = renderer.createApp({
    render: () =>
      Vue.h(TeamfightOverview, {
        filters: filters.value,
        model: buildTeamfightOverview(scopedGames, entries, filters.value),
        memberOptions: [{ value: 'member-A', label: 'Member A' }],
        supported: true,
        scanPaused: false,
        'onUpdate:filters': (value: TeamfightOverviewFilters) => {
          filters.value = value
        },
        onRetry: retry,
        onToggleDebug: toggleDebug
      })
  })
  app.provide(Vue.ssrContextKey, { modules: new Set() })
  app.mount(root)
  const all = () => walk(root)
  const field = (label: string) =>
    all().find((node) => node.attrs.kind === 'NSelect' && node.attrs['aria-label'] === label)
  const button = (label: string) =>
    all().find((node) => node.attrs.kind === 'NButton' && text(node) === label)
  const segments = () => all().find((node) => node.attrs.kind === 'segments')!
  const trigger = (label: string) =>
    all().find((node) => node.kind === 'button' && node.attrs['aria-label']?.includes(label))
  const details = () => all().find((node) => node.attrs.kind === 'row-details')
  const rowCells = (index: number) =>
    all()
      .find((node) => node.kind === 'tbody')!
      .children.filter((node) => node.kind === 'tr')
      [index].children.filter((node) => node.kind === 'td')
  return {
    root,
    filters,
    field,
    button,
    segments,
    trigger,
    details,
    rowCells,
    retry,
    toggleDebug,
    dispose: () => app.unmount(),
    groups: () => segments().attrs.options.map((option: { label: string }) => option.label),
    async group(label: string) {
      const option = segments().attrs.options.find(
        (item: { label: string }) => item.label === label
      )
      segments().attrs['onUpdate:modelValue'](option.value)
      await Vue.nextTick()
    },
    async choose(label: string, value: string) {
      field(label)!.attrs['onUpdate:value'](value)
      await Vue.nextTick()
    },
    async click(label: string) {
      button(label)!.attrs.onClick()
      await Vue.nextTick()
    }
  }
}

test('compares time by default and makes only contextual member and role groupings available', async () => {
  const view = await mount()
  try {
    expect(view.groups()).toEqual(['By time', 'By zone'])
    expect(view.segments().attrs['model-value']).toBe('time')
    expect(view.field('Fight scope')).toBeUndefined()
    await view.group('By zone')
    expect(view.filters.value.group).toBe('zone')

    await view.choose('Member', 'member-A')
    expect(view.segments().attrs['model-value']).toBe('role')
    expect(view.groups()).toEqual(['By role', 'By champion', 'By time', 'By zone'])
    await view.choose('Fight scope', 'involved')
    await view.group('By champion')
    expect(text(view.root)).toContain('Hero 64')

    await view.choose('Role', 'JUNGLE')
    expect(view.segments().attrs['model-value']).toBe('champion')
    expect(view.groups()).not.toContain('By role')
    await view.choose('Member', 'all')
    expect(view.segments().attrs['model-value']).toBe('member')
    expect(view.filters.value.scope).toBe('all')
    expect(view.field('Fight scope')).toBeUndefined()
    expect(text(view.root)).toContain('Member A')
  } finally {
    view.dispose()
  }
})

test('adds decorative portraits only to champion rows, retaining names for unresolved portraits', async () => {
  const withUnknown = games.map((game) =>
    game.gameId === 42 ? { ...game, players: [{ ...game.players[0], champion: 'unknown' }] } : game
  )
  const view = await mount(withUnknown)
  const portraits = () => walk(view.root).filter((node) => node.kind === 'champion-portrait')
  try {
    expect(portraits()).toHaveLength(0)
    await view.choose('Member', 'member-A')
    expect(portraits()).toHaveLength(0)
    await view.group('By champion')
    for (const [label, championId] of [
      ['Hero 64', 64],
      ['Unknown champion', -1]
    ] as const) {
      const trigger = view.trigger(label)
      expect(trigger).toBeDefined()
      const portrait = walk(trigger!).find((node) => node.kind === 'champion-portrait')
      expect(portrait?.attrs).toMatchObject({ championId, 'aria-hidden': 'true' })
    }
    await view.group('By time')
    expect(portraits()).toHaveLength(0)
  } finally {
    view.dispose()
  }
})

test('shows fights counted from readable matches and changes only objective counts by type', async () => {
  const view = await mount()
  try {
    const current = () => text(view.root)
    // Unreadable or failed matches are left out without a count; only progress and a retry remain.
    expect(current()).toContain('Fights: 2')
    expect(current()).toContain('Analyzing 1 matches')
    expect(current()).not.toMatch(/Timelines|Not included|Incomplete timeline/)
    expect(text(view.rowCells(0)[0])).toBe('2 matches 1 fights')
    await view.click('Open diagnostics')
    expect(view.toggleDebug).toHaveBeenCalledOnce()

    const resources = (index: number) => text(view.rowCells(index).at(-1)!)
    expect(resources(0)).toContain(
      'First objective ours in 0, none in 0, unknown owner in 0, theirs in 1 fights'
    )
    expect(resources(0)).toContain('Theirs Dragon / Elder: 1')
    expect(resources(0)).not.toContain('Baron')
    expect(resources(1)).toContain('unknown owner in 1')
    expect(resources(2)).toBe('—')
    await view.choose('Objective type', 'baron')
    expect(current()).toContain('Fights: 2')
    expect(resources(0)).toContain('none in 1, unknown owner in 0, theirs in 0')
    expect(resources(0)).not.toContain('Dragon / Elder')
    expect(resources(1)).toContain('none in 1, unknown owner in 0')
    // Partly failed reads are simply not counted; there is no separate retry button.
    expect(view.button('Retry')).toBeUndefined()
  } finally {
    view.dispose()
  }
})

test('opens one row at a time below the table and Escape closes it', async () => {
  const view = await mount()
  try {
    expect(view.details()).toBeUndefined()
    const press = (node: Host) =>
      node.attrs.onClick({ currentTarget: node, detail: 1, stopPropagation: vi.fn() })
    const early = view.trigger('Before 15 min')!
    await press(early)
    await Vue.nextTick()
    expect(view.details()?.attrs).toMatchObject({ label: 'Before 15 min', resource: 'any' })
    expect(view.details()!.attrs.row).toMatchObject({ key: 'early', waves: 1 })
    expect(early.attrs['aria-expanded']).toBe(true)

    // A row click selects the next row; objective type keeps the open row.
    const rows = walk(view.root).filter((node) => node.kind === 'tr' && node.attrs.onClick)
    rows[1].attrs.onClick({ target: rows[1], detail: 1 })
    await Vue.nextTick()
    await Vue.nextTick()
    expect(view.details()?.attrs.label).toBe('15–25 min')
    await view.choose('Objective type', 'tower')
    expect(view.details()?.attrs).toMatchObject({ label: '15–25 min', resource: 'tower' })

    const middle = view.trigger('15–25 min')!
    keydown({ key: 'Escape', target: middle, preventDefault: vi.fn() })
    await Vue.nextTick()
    await Vue.nextTick()
    expect(view.details()).toBeUndefined()
    expect(middle.focus).toHaveBeenCalledWith({ preventScroll: true })

    // Changing the comparison closes details instead of carrying them to other rows.
    await press(early)
    await Vue.nextTick()
    expect(view.details()).toBeDefined()
    await view.group('By zone')
    expect(view.details()).toBeUndefined()
  } finally {
    view.dispose()
  }
})
