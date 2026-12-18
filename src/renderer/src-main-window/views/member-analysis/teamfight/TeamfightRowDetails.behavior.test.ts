// sort-imports-ignore
import '../test-i18n'
import { readFileSync } from 'node:fs'
import { i18next } from '@renderer-shared/i18n'
import type { MemberAnalysisResult } from '@shared/shards/member-analysis'
import type {
  TeamfightDiagnostics,
  TeamfightOverviewWave
} from '@shared/shards/member-analysis/teamfight'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import TeamfightRowDetails from './TeamfightRowDetails.vue'
import {
  TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS,
  buildTeamfightOverview,
  type TeamfightOverviewEntry
} from './overview-domain'

const { control } = vi.hoisted(() => ({
  control: (kind: string) => ({
    inheritAttrs: false,
    setup:
      (_props: unknown, { attrs, slots }: { attrs: Record<string, unknown>; slots: Vue.Slots }) =>
      () =>
        Vue.h('control', { ...attrs, kind }, slots.default?.())
  })
}))
vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({ champions: { name: (id: number) => `Hero ${id}` } })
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
vi.mock('naive-ui', () =>
  Object.fromEntries(['NButton', 'NPagination', 'NSelect'].map((kind) => [kind, control(kind)]))
)
// Shared state templates: the read failure keeps its summary and retry button.
vi.mock('../components/MemberAnalysisAlert.vue', () => ({
  default: Vue.defineComponent({
    props: { title: String, retryLabel: String, onRetry: Function },
    setup: (props) => () =>
      Vue.h('control', { kind: 'StateAlert' }, [
        props.title,
        Vue.h('control', { kind: 'NButton', onClick: () => props.onRetry?.() }, props.retryLabel)
      ])
  })
}))
vi.mock('../components/MemberAnalysisEmpty.vue', () => ({
  default: (props: { text: string }) => Vue.h('control', { kind: 'StateEmpty' }, props.text)
}))
vi.mock('../components/MemberAnalysisLoading.vue', () => ({
  default: () => Vue.h('control', { kind: 'StateLoading' })
}))

const { descriptor } = parse(
  readFileSync(new URL('./TeamfightRowDetails.vue', import.meta.url), 'utf8')
)
TeamfightRowDetails.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'teamfight-row-details' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)

type Host = {
  kind: string
  text: string
  attrs: Record<string, any>
  children: Host[]
  parent: Host | null
}
const host = (kind: string): Host => ({ kind, text: '', attrs: {}, children: [], parent: null })
const renderer = Vue.createRenderer<Host, Host>({
  createElement: host,
  createComment: host,
  createText: (text) => ({ ...host('text'), text }),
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
  }
})
const walk = (node: Host): Host[] => [node, ...node.children.flatMap(walk)]
const text = (node: Host): string =>
  [node.text, ...node.children.map(text)].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()

const wave = (props: Partial<TeamfightOverviewWave>): TeamfightOverviewWave => ({
  startMs: 950_000,
  zone: 'mid',
  participantIds: [1, 2, 6, 7, 8],
  blueKills: 0,
  redKills: 0,
  unattributedKills: 0,
  resources: [],
  ...props
})
const ready = (waves: TeamfightOverviewWave[]): TeamfightOverviewEntry => ({
  status: 'ready',
  blueParticipantIds: [1, 2, 3, 4, 5],
  redParticipantIds: [6, 7, 8, 9, 10],
  skippedKillEvents: 0,
  waves
})
const games = [
  {
    gameId: 71,
    timestamp: 100,
    date: '2026-12-01',
    win: true,
    side: 'Blue' as const,
    duration: 1800,
    players: []
  },
  {
    gameId: 72,
    timestamp: 200,
    date: '2026-12-02',
    win: false,
    side: 'Red' as const,
    duration: 1800,
    players: []
  },
  { gameId: 73, side: 'Blue' as const, duration: 1800, players: [] }
]
const entries = new Map<number, TeamfightOverviewEntry>([
  [
    71,
    ready([
      wave({
        startMs: 905_000,
        participantIds: [1, 2, 3, 6, 7],
        blueKills: 2,
        redKills: 1,
        resources: [{ timestampMs: 930_000, kind: 'dragon', team: 100 }]
      })
    ])
  ],
  [
    72,
    ready([
      wave({
        blueKills: 3,
        redKills: 1,
        resources: [{ timestampMs: 962_400, kind: 'tower', team: 100 }]
      }),
      wave({ startMs: 1_000_000, unattributedKills: 1, zone: 'bottom-side' })
    ])
  ],
  [73, { status: 'error' }]
])
const middle = buildTeamfightOverview(games, entries, TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS).rows.find(
  (row) => row.key === 'middle'
)!

beforeEach(() => i18next.changeLanguage('en'))
afterEach(() => i18next.changeLanguage('zh-CN'))

function mount(readDiagnostics = vi.fn()) {
  const root = host('root')
  const openMatch = vi.fn()
  const app = renderer.createApp({
    render: () =>
      Vue.h(TeamfightRowDetails, {
        row: middle,
        label: '15–25 min',
        resource: 'any',
        diagnosticsSupported: true,
        readDiagnostics,
        onOpenMatch: openMatch
      })
  })
  app.provide(Vue.ssrContextKey, { modules: new Set() })
  app.mount(root)
  const all = () => walk(root)
  const fightRows = () =>
    all()
      .filter((node) => node.kind === 'tbody')
      .at(-1)!
      .children.filter((node) => node.kind === 'tr' && !node.attrs.class?.includes('kills'))
  const buttons = (label: string, scope: Host = root) =>
    walk(scope).filter((node) => node.attrs.kind === 'NButton' && text(node) === label)
  return {
    root,
    openMatch,
    fightRows,
    buttons,
    dispose: () => app.unmount(),
    async press(node: Host) {
      await node.attrs.onClick()
      await Vue.nextTick()
    }
  }
}

test('lists the row’s fights newest first with side-relative counts and every core objective type', async () => {
  const view = mount()
  try {
    const rows = () => view.fightRows().map(text)
    expect(rows()).toHaveLength(3)
    expect(rows()[0]).toMatch(
      /^15:50 .*Loss · Red Middle 3 : 2 1 : 3 Behind Theirs · Turret 12 s after start/
    )
    expect(rows()[1]).toMatch(/^16:40 .*Bottom side 3 : 2 0 : 0 Incomplete No match/)
    expect(rows()[2]).toMatch(/^15:05 .*Win · Blue Middle 3 : 2 2 : 1 Ahead Ours · Dragon \/ Elder/)

    const types = walk(view.root).find((node) => node.kind === 'table')!
    const typeRows = walk(types)
      .find((node) => node.kind === 'tbody')!
      .children.filter((row) => row.kind === 'tr')
      .map((row) => text(row))
    expect(typeRows).toEqual([
      'Dragon / Elder 1 0',
      'Baron Nashor 0 0',
      'Turret 0 1',
      'Rift Herald 0 0',
      'Void Grubs 0 0',
      'Atakhan 0 0'
    ])
    expect(text(types)).toContain('No match 1 fights')

    const filter = walk(view.root).find((node) => node.attrs['aria-label'] === 'Filter fights')!
    filter.attrs['onUpdate:value']('behind')
    await Vue.nextTick()
    expect(rows()).toHaveLength(1)
    expect(rows()[0]).toContain('Behind')
    filter.attrs['onUpdate:value']('own')
    await Vue.nextTick()
    expect(rows()).toEqual([expect.stringContaining('Ours · Dragon / Elder')])
    await view.press(view.buttons('Open match', view.fightRows()[0])[0])
    expect(view.openMatch).toHaveBeenCalledWith(71)
  } finally {
    view.dispose()
  }
})

test('reads kill order only on request, names that match’s champions, and recovers from a failed read', async () => {
  const diagnostics: TeamfightDiagnostics = {
    status: 'ready',
    skippedKillEvents: 0,
    participants: [
      { id: 2, team: 100, championId: 22 },
      { id: 6, team: 200, championId: 64 },
      { id: 7, team: 200, championId: 77 }
    ],
    candidates: [
      {
        id: 1,
        startMs: 950_000,
        endMs: 960_000,
        zone: 'mid',
        accepted: true,
        rejectionReasons: [],
        blueParticipants: [1, 2],
        redParticipants: [6, 7, 8],
        blueKills: 1,
        redKills: 1,
        unattributedKills: 0,
        kills: [
          {
            timestampMs: 950_400,
            position: null,
            killerId: 6,
            victimId: 2,
            assistIds: [7],
            team: 200,
            gapMs: null,
            distance: null
          },
          {
            timestampMs: 953_000,
            position: null,
            killerId: 1,
            victimId: 7,
            assistIds: [],
            team: 100,
            gapMs: 2600,
            distance: 400
          }
        ],
        resources: []
      }
    ]
  }
  const read = vi
    .fn<(gameId: number) => Promise<MemberAnalysisResult<TeamfightDiagnostics>>>()
    .mockResolvedValueOnce({
      ok: false,
      error: { code: 'internal', message: 'synthetic' }
    } as never)
    .mockResolvedValue({ ok: true, value: diagnostics })
  const view = mount(read)
  const flush = async () => {
    for (let index = 0; index < 4; index++) await Vue.nextTick()
  }
  try {
    expect(read).not.toHaveBeenCalled()
    await view.press(view.buttons('Kill order', view.fightRows()[0])[0])
    await flush()
    expect(read).toHaveBeenCalledWith(72)
    expect(text(view.root)).toContain('The kill records could not be read.')
    await view.press(view.buttons('Retry').at(-1)!)
    await flush()
    const order = text(view.root)
    expect(order).toContain('15:50.4 Ours Hero 64 killed Hero 22 · Assists: Hero 77')
    expect(order).toContain('15:53.0 Theirs Unknown champion killed Hero 77 · No assists recorded')

    // Closing and reopening reuses the read; another fight has no matching candidate.
    await view.press(view.buttons('Kill order', view.fightRows()[0])[0])
    await view.press(view.buttons('Kill order', view.fightRows()[0])[0])
    await view.press(view.buttons('Kill order', view.fightRows()[1])[0])
    await flush()
    expect(read).toHaveBeenCalledTimes(3)
    expect(text(view.root)).toContain('No kill records were found for this fight.')
  } finally {
    view.dispose()
  }
})
