// sort-imports-ignore
import '../test-i18n'
import { readFileSync } from 'node:fs'
import type {
  TeamfightCandidate,
  TeamfightDiagnostics
} from '@shared/shards/member-analysis/teamfight'
import { i18next } from '@renderer-shared/i18n'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import TeamfightView from './TeamfightView.vue'

const fixtures = vi.hoisted(() => ({
  read: vi.fn(),
  open: vi.fn()
}))
vi.mock('@renderer-shared/shards', () => ({
  useInstance: () => ({ getTeamfightDiagnostics: fixtures.read })
}))
vi.mock('@main-window/shards/member-analysis', () => ({ MemberAnalysisRenderer: class {} }))
vi.mock('@main-window/shards/member-analysis/store', () => ({
  useMemberAnalysisStore: () => ({
    overviewGeneration: 1,
    capabilities: { methods: ['getTeamfightDiagnostics'] },
    navigateToMatch: fixtures.open
  })
}))
vi.mock('../useMemberAnalysisData', () => ({
  useMemberAnalysisData: () => ({
    games: Vue.ref([
      { gameId: 42, side: 'Red' },
      { gameId: 41, side: 'Blue' }
    ])
  })
}))
vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => ({ champions: { name: (id: number) => `Champion ${id}` } })
}))
vi.mock('naive-ui', () =>
  Object.fromEntries(
    ['NButton', 'NEmpty', 'NPagination', 'NSelect', 'NTag'].map((kind) => [
      kind,
      (props: Record<string, unknown>, { slots }: { slots: Vue.Slots }) =>
        Vue.h('control', { ...props, kind }, slots.default?.())
    ])
  )
)

const { descriptor } = parse(readFileSync(new URL('./TeamfightView.vue', import.meta.url), 'utf8'))
TeamfightView.render = new Function(
  'Vue',
  ts.transpileModule(
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      isTS: true,
      bindingMetadata: compileScript(descriptor, { id: 'teamfight-behavior' }).bindings
    }).code,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
  ).outputText
)(Vue)

type Host = {
  type: string
  text: string
  attrs: Record<string, unknown>
  parent: Host | null
  children: Host[]
  clientWidth: number
}
const host = (type: string): Host => ({
  type,
  text: '',
  attrs: {},
  parent: null,
  children: [],
  clientWidth: 1024
})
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
    parent.children.splice(
      anchor ? parent.children.indexOf(anchor) : parent.children.length,
      0,
      node
    )
    node.parent = parent
  },
  remove(node) {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    node.parent = null
  }
})
const walk = (node: Host): Host[] => [node, ...node.children.flatMap(walk)]
const text = (node: Host): string => [node.text, ...node.children.map(text)].join(' ')

const group = (id: number, startMs: number): TeamfightCandidate => ({
  id,
  startMs,
  endMs: startMs + 11000,
  zone: 'mid',
  accepted: true,
  rejectionReasons: [],
  blueParticipants: [1, 2],
  redParticipants: [6, 7, 8],
  blueKills: 1,
  redKills: 2,
  unattributedKills: 0,
  kills: [
    {
      timestampMs: startMs,
      position: { x: 4100, y: 6200 },
      team: 200,
      killerId: 6,
      victimId: 1,
      assistIds: [7, 8],
      gapMs: 16000,
      distance: 3100
    },
    {
      timestampMs: startMs + 5000,
      position: { x: 4160, y: 6260 },
      team: 100,
      killerId: 1,
      victimId: 6,
      assistIds: [2],
      gapMs: 5000,
      distance: 85
    },
    {
      timestampMs: startMs + 11000,
      position: { x: 4150, y: 6250 },
      team: 200,
      killerId: 8,
      victimId: 2,
      assistIds: [7],
      gapMs: 6000,
      distance: 14
    }
  ],
  resources: [
    {
      timestampMs: startMs + 15000,
      type: 'DRAGON',
      team: 100,
      position: { x: 4200, y: 6300 },
      distance: 57
    }
  ]
})

test('debug page separates red-side trade, opposite objective owner, rejection evidence, and missing timeline', async () => {
  const root = host('root')
  const visible = Vue.ref(false)
  const app = renderer.createApp({ render: () => Vue.h(TeamfightView, { active: visible.value }) })
  app.provide(Vue.ssrContextKey, { modules: new Set() })
  const diagnostics = {
    status: 'ready',
    participants: [1, 2, 6, 7, 8].map((id) => ({
      id,
      team: id < 6 ? (100 as const) : (200 as const),
      championId: 90 + id
    })),
    skippedKillEvents: 0,
    candidates: [
      group(1, 180000),
      {
        ...group(2, 205000),
        endMs: 205000,
        accepted: false,
        rejectionReasons: ['too-few-blue', 'too-few-red', 'too-few-total'],
        blueParticipants: [1],
        redParticipants: [6],
        blueKills: 0,
        redKills: 1,
        kills: [{ ...group(2, 205000).kills[0], assistIds: [], gapMs: 14000 }],
        resources: []
      }
    ]
  } satisfies TeamfightDiagnostics
  fixtures.read.mockResolvedValueOnce({ ok: true, value: diagnostics }).mockResolvedValueOnce({
    ok: true,
    value: { status: 'unavailable', reason: 'timeline-missing' }
  })
  await i18next.changeLanguage('en')
  app.mount(root)
  try {
    expect(fixtures.read).not.toHaveBeenCalled()
    visible.value = true
    await vi.waitFor(() => expect(text(root)).toContain('Usable timelines: 1 / 2 matches'))
    expect(text(root)).toContain('No cached timeline')
    expect(text(root)).toContain('Our team: 1 for 2')
    expect(text(root)).toContain('Dragon · Opponent')
    expect(text(root)).toContain('Champion 96 (#6) killed Champion 91 (#1)')
    expect(text(root)).toContain('gap exceeds cutoff')
    expect(text(root)).toContain('distance exceeds cutoff')
    expect(text(root)).not.toContain('Too few observed players on our team')

    const filter = walk(root).find((node) => node.attrs['aria-label'] === 'Filter combat episodes')!
    const chooseFilter = filter.attrs['onUpdate:value'] as (value: string) => void
    chooseFilter('rejected')
    await Vue.nextTick()
    expect(text(root)).toContain('Too few observed players on our team')
    expect(
      walk(root).some((node) => node.attrs['aria-label'] === 'Review the 3:00 episode in match 42')
    ).toBe(false)
    const open = walk(root).find(
      (node) => node.attrs.kind === 'NButton' && text(node).includes('Open match')
    )!
    const openMatch = open.attrs.onClick as () => void
    openMatch()
    expect(fixtures.open).toHaveBeenCalledWith(42, 'teamfight')
  } finally {
    app.unmount()
    await i18next.changeLanguage('zh-CN')
  }
})
