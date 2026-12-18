// sort-imports-ignore
import '../test-i18n'
import { readFileSync } from 'node:fs'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import ts from 'typescript'
import I18NextVue, { TranslationComponent } from 'i18next-vue'
import { i18next } from '@renderer-shared/i18n'
import { expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import { createRenderer, h, nextTick, ssrContextKey } from 'vue'
import { uiText } from '../ui-text'
import ConditionClause from './ConditionClause.vue'
import ConditionTreeEditor from './ConditionTreeEditor.vue'
import ConditionTreeGroup from './ConditionTreeGroup.vue'
import ConditionTreeRow from './ConditionTreeRow.vue'
import ConditionalMetricsView from './ConditionalMetricsView.vue'

const { games } = vi.hoisted(() => ({
  games: [
    { gameId: 1, duration: 1800, tower20Diff: 1, gold20Diff: 500, dragon15Diff: 0, win: true },
    { gameId: 2, duration: 1800, tower20Diff: 0, gold20Diff: 600, dragon15Diff: 1, win: false },
    { gameId: 3, duration: 1800, tower20Diff: 2, gold20Diff: 100, dragon15Diff: 2, win: false },
    { gameId: 4, duration: 1800, tower20Diff: null, gold20Diff: 800, dragon15Diff: 0, win: true }
  ].map((game, index) => ({
    ...game,
    players: [
      [{ player: 'Member A', champion: 'Ahri' }],
      [{ player: 'Member A', champion: 'Garen' }],
      [{ player: 'Member B', champion: 'Ahri' }],
      [{ player: 'Member A', champion: '-1' }]
    ][index].map((pick) => ({ ...pick, role: 'MIDDLE' }))
  }))
}))
vi.mock('../useMemberAnalysisData', () => ({
  useMemberAnalysisData: () => ({ games: Vue.ref(games) })
}))
vi.mock('../useMemberAnalysisChampionMatch', () => ({
  useMemberAnalysisChampionMatch: () => ({
    championId: () => null,
    championName: (name: string) => name,
    championOption: (name: string) => ({ value: name, label: name, championId: -1 })
  })
}))
vi.mock('@main-window/shards/member-analysis/store', () => ({
  useMemberAnalysisStore: () => ({ overviewGeneration: 1 })
}))
vi.mock('../MetricHelp.vue', () => ({ default: () => h('metric-help') }))
// Shared state templates render their sentence as plain text here.
vi.mock('../components/MemberAnalysisEmpty.vue', () => ({
  default: (props: any) => h('state-empty', { action: props.action }, props.text)
}))
vi.mock('../components/MemberAnalysisLoading.vue', () => ({
  default: () => h('state-loading')
}))
vi.mock('@vicons/fluent', () => ({
  Delete20Regular: () => h('delete-icon'),
  MoreHorizontal20Regular: () => h('more-icon'),
  ReOrderDotsVertical20Regular: () => h('handle-icon')
}))
// The shared champion picker: `champions` lists the values it offers.
vi.mock('../components/ChampionSelect.vue', () => ({
  __esModule: true,
  default: Vue.defineComponent({
    inheritAttrs: false,
    props: {
      options: { type: Array as Vue.PropType<{ value: string }[]>, required: true },
      multiple: Boolean
    },
    setup(props, { attrs, expose }) {
      expose({ focus: () => {} })
      return () =>
        h('control', {
          ...attrs,
          control: 'ChampionSelect',
          multiple: props.multiple,
          champions: props.options.map((option) => option.value)
        })
    }
  })
}))
vi.mock('../MemberAnalysisEvidenceTable.vue', () => ({
  default: Vue.defineComponent({
    props: { games: { type: Array, required: true } },
    setup: (props) => () =>
      h('evidence', { ids: props.games.map((g) => (g as MemberAnalysisGame).gameId) })
  })
}))
vi.mock('naive-ui', () => ({
  ...Object.fromEntries(
    [
      'NButton',
      'NDropdown',
      'NIcon',
      'NInputNumber',
      'NRadioButton',
      'NRadioGroup',
      'NSelect',
      'NCollapse',
      'NCollapseItem',
      'NTable'
    ].map((name) => [
      name,
      Vue.defineComponent({
        setup(_, { attrs, slots, expose }) {
          // Naive selects and inputs expose focus(); new rows focus their field.
          expose({ focus: () => {} })
          return () => h('control', { ...attrs, control: name }, slots.default?.())
        }
      })
    ])
  )
}))

for (const [component, filename] of [
  [ConditionalMetricsView, 'ConditionalMetricsView.vue'],
  [ConditionTreeEditor, 'ConditionTreeEditor.vue'],
  [ConditionTreeGroup, 'ConditionTreeGroup.vue'],
  [ConditionTreeRow, 'ConditionTreeRow.vue'],
  [ConditionClause, 'ConditionClause.vue']
] as const) {
  const descriptor = parse(readFileSync(new URL(filename, import.meta.url), 'utf8')).descriptor
  component.render = new Function(
    'Vue',
    ts.transpileModule(
      compile(descriptor.template!.content, {
        mode: 'function',
        prefixIdentifiers: true,
        isTS: true,
        bindingMetadata: compileScript(descriptor, { id: filename }).bindings
      }).code,
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }
    ).outputText
  )(Vue)
}

const optionValues = (select: { props: Record<string, unknown> }) =>
  (select.props.options as { value?: string; children?: { value: string }[] }[]).flatMap(
    (option) => option.children?.map((child) => child.value) ?? [option.value]
  )

type HostNode = {
  type: string
  text: string
  props: Record<string, unknown>
  children: HostNode[]
  parent: HostNode | null
  querySelectorAll: () => []
  focus: () => void
}
const node = (type: string, text = ''): HostNode => ({
  type,
  text,
  props: {},
  children: [],
  parent: null,
  querySelectorAll: () => [],
  focus: () => {}
})
const walk = (n: HostNode): HostNode[] => [n, ...n.children.flatMap(walk)]
const contents = (n: HostNode): string => [n.text, ...n.children.map(contents)].join('')

function harness(before?: Vue.Component) {
  const root = node('root')
  const renderer = createRenderer<HostNode, HostNode>({
    createElement: node,
    createComment: (text) => node('comment', text),
    createText: (text) => node('text', text),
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
      parent.children.splice(
        anchor ? parent.children.indexOf(anchor) : parent.children.length,
        0,
        n
      )
    },
    remove(n) {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
      n.parent = null
    }
  })
  const app = renderer.createApp(
    before ? () => [h(before), h(ConditionalMetricsView)] : ConditionalMetricsView
  )
  // The preceding component may fail on purpose; any other error still fails the test.
  if (before)
    app.config.errorHandler = (error) => {
      if (!(error instanceof Error && error.message === 'render failed')) throw error
    }
  app.component('ConditionTreeGroup', ConditionTreeGroup)
  app.use(I18NextVue, { i18next })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  const all = (within = root) => walk(within)
  function control(name: string, predicate: (el: HostNode) => boolean, within?: HostNode, at = 0) {
    return all(within).filter((el) => el.props.control === name && predicate(el))[at]!
  }
  const findButton = (label: string, within?: HostNode, at = 0) =>
    control('NButton', (el) => contents(el) === label, within, at)
  const click = async (label: string, within?: HostNode, at = 0) => {
    ;(findButton(label, within, at).props.onClick as () => void)()
    await nextTick()
  }
  /** Icon-only buttons are found by their accessible name. */
  const press = async (label: string) => {
    ;(control('NButton', (el) => el.props['aria-label'] === label).props.onClick as () => void)()
    await nextTick()
  }
  const set = async (el: HostNode, value: unknown) => {
    ;(el.props['onUpdate:value'] as (value: unknown) => void)(value)
    await nextTick()
  }
  const input = (label: string, within?: HostNode, at = 0) =>
    control(
      'NInputNumber',
      (el) => (el.props['input-props'] as Record<string, unknown>)['aria-label'] === label,
      within,
      at
    )
  const select = (label: string, within?: HostNode, at = 0) =>
    control('NSelect', (el) => el.props['aria-label'] === label, within, at)
  const championSelect = () => control('ChampionSelect', (el) => el.props.multiple === true)
  const radio = (label: string, at = 0) =>
    control('NRadioGroup', (el) => el.props['aria-label'] === label, undefined, at)
  const menu = async (label: string, key: string, at = 0) => {
    const dropdown = all().filter(
      (el) =>
        el.props.control === 'NDropdown' &&
        el.children.some((child) => child.props['aria-label'] === label)
    )[at]!
    expect((dropdown.props.options as { key: string }[]).map((option) => option.key)).toContain(key)
    ;(dropdown.props.onSelect as (key: string) => void)(key)
    await nextTick()
  }
  const target = (value: string) =>
    set(
      control('NSelect', (el) => el.props.class === 'cm-target'),
      value
    )
  return {
    all,
    click,
    press,
    set,
    select,
    input,
    radio,
    menu,
    target,
    championSelect,
    text: () => contents(root),
    evidence: () => all().find((n) => n.type === 'evidence')?.props.ids,
    dispose: () => app.unmount()
  }
}

test('asks whom a condition is about first, then applies each finished condition at once', async () => {
  const fixture = harness()
  const field = uiText('conditionalFilterMetric')
  const subject = uiText('conditionalTreeRowSubject')
  try {
    expect(fixture.text()).toContain(uiText('conditionalTreeEmpty'))
    await fixture.click(uiText('conditionalAdd'))
    // A new row opens its subject menu and offers no condition until it has one.
    expect(fixture.select(subject).props).toMatchObject({ value: null, show: true })
    expect(fixture.select(field)).toBeUndefined()
    expect(fixture.text()).toContain(uiText('conditionalTreeIncomplete'))
    await fixture.set(fixture.select(subject), '@game')
    await nextTick()
    // The match offers match data only, and the field menu opens next.
    expect(fixture.select(field).props.show).toBe(true)
    expect(optionValues(fixture.select(field))).toContain('tower20Diff')
    expect(optionValues(fixture.select(field))).not.toContain('member:dpm')
    await fixture.set(fixture.select(field), 'tower20Diff')
    expect(fixture.evidence()).toEqual([1, 2, 3, 4])
    await fixture.set(fixture.input(uiText('conditionalValue')), 1)
    expect(fixture.evidence()).toEqual([1, 3])
    expect(fixture.text()).toContain(uiText('conditionalTreeHits', { count: 2 }))
    await fixture.set(fixture.select(uiText('conditionalOperator')), 'gt')
    expect(fixture.evidence()).toEqual([3])
    await fixture.set(fixture.select(uiText('conditionalOperator')), 'outside')
    expect(fixture.evidence()).toEqual([1, 2, 3, 4])
    await fixture.set(fixture.input(uiText('conditionalHigh')), 1)
    expect(fixture.evidence()).toEqual([2, 3])

    // Observing the same metric pauses the row instead of deleting it.
    await fixture.target('tower20Diff')
    expect(fixture.evidence()).toEqual([1, 2, 3, 4])
    expect(fixture.text()).toContain(uiText('conditionalTreeTargetConflict'))
    await fixture.target('winRate')
    expect(fixture.evidence()).toEqual([2, 3])

    await fixture.click(uiText('conditionalTreeClear'))
    expect(fixture.evidence()).toEqual([1, 2, 3, 4])
    expect(fixture.text()).not.toContain(uiText('conditionalTreeSummary', { conditions: '' }))
  } finally {
    fixture.dispose()
  }
})

test('excludes, names members and pairs rows with “or” without a separate group step', async () => {
  const fixture = harness()
  const subject = uiText('conditionalTreeRowSubject')
  const excluded = uiText('conditionalTreeExcluded')
  try {
    await fixture.click(uiText('conditionalAddNot'))
    await fixture.set(fixture.select(subject), '@any')
    await fixture.set(fixture.select(uiText('conditionalFilterMetric')), '@champion')
    expect(fixture.championSelect().props).toMatchObject({
      champions: ['Ahri', 'Garen'],
      show: true
    })
    // Unfinished: every game still matches.
    expect(fixture.evidence()).toEqual([1, 2, 3, 4])
    await fixture.set(fixture.championSelect(), ['Ahri'])
    // No member played Ahri; the unidentified pick leaves game 4 unknown.
    expect(fixture.evidence()).toEqual([2])
    expect(fixture.text()).toContain(uiText('conditionalTreeKept', { count: 1 }))
    expect(fixture.text()).toContain(
      uiText('conditionalTreeSummary', {
        conditions: uiText('conditionalTreeNot', {
          conditions: uiText('conditionalTreeRowText', {
            subject: uiText('conditionalTreeAnyMember'),
            condition: uiText('conditionalTreeChampionIs', { champions: 'Ahri' })
          })
        })
      })
    )

    // Member B is absent from games 1, 2 and 4: known not to have played Ahri, so they stay.
    await fixture.set(fixture.select(subject), 'member:Member B')
    expect(fixture.championSelect().props.champions).toEqual(['Ahri'])
    expect(fixture.evidence()).toEqual([1, 2, 4])
    await fixture.click(excluded)
    expect(fixture.evidence()).toEqual([3])

    // “+ or” copies the row into an “or” pair and asks whom the copy is about.
    await fixture.click(uiText('conditionalTreeBranch', { logic: uiText('conditionalTreeJoinOr') }))
    expect(fixture.select(subject, undefined, 1).props).toMatchObject({
      value: 'member:Member B',
      show: true
    })
    await fixture.set(fixture.select(subject, undefined, 1), 'member:Member A')
    expect(fixture.evidence()).toEqual([1, 3])
    expect(fixture.text()).toContain(uiText('conditionalTreeGroupHits', { count: 2 }))

    // Leaving the pair joins both rows by the outer “and”; the join word switches it back.
    await fixture.menu(uiText('conditionalTreeMore'), 'out', 2)
    expect(fixture.evidence()).toBeUndefined()
    expect(fixture.text()).toContain(uiText('conditionalNoMatches'))
    await fixture.click(uiText('conditionalTreeJoinAnd'))
    expect(fixture.evidence()).toEqual([1, 3])
    await fixture.menu(uiText('conditionalTreeMore'), 'exclude', 0)
    expect(fixture.evidence()).toEqual([1, 2, 4])

    await fixture.press(uiText('conditionalRemove'))
    await fixture.press(uiText('conditionalRemove'))
    expect(fixture.evidence()).toEqual([1, 2, 3, 4])
  } finally {
    fixture.dispose()
  }
})

test('turns “any member is not” into “no member is” on request', async () => {
  const fixture = harness()
  try {
    await fixture.click(uiText('conditionalAdd'))
    await fixture.set(fixture.select(uiText('conditionalTreeRowSubject')), '@any')
    await fixture.set(fixture.select(uiText('conditionalFilterMetric')), '@champion')
    await fixture.set(fixture.championSelect(), ['Ahri'])
    expect(fixture.evidence()).toEqual([1, 3])
    await fixture.set(fixture.radio(uiText('conditionalTreeMatchLabel')), true)
    expect(fixture.evidence()).toEqual([2])
    expect(fixture.text()).toContain(uiText('conditionalTreeAnyNotHint'))
    await fixture.click(uiText('conditionalTreeAnyNotFix'))
    expect(fixture.radio(uiText('conditionalTreeMatchLabel')).props.value).toBe(false)
    expect(fixture.text()).toContain(uiText('conditionalTreeExcluded'))
    expect(fixture.text()).not.toContain(uiText('conditionalTreeAnyNotHint'))
    expect(fixture.evidence()).toEqual([2])
  } finally {
    fixture.dispose()
  }
})

test('says whether a named member played, and keeps several conditions on one member', async () => {
  const fixture = harness()
  const field = uiText('conditionalFilterMetric')
  try {
    await fixture.click(uiText('conditionalAdd'))
    await fixture.set(fixture.select(uiText('conditionalTreeRowSubject')), 'member:Member B')
    await fixture.set(fixture.select(field), '@present')
    expect(fixture.evidence()).toEqual([3])
    expect(fixture.text()).toContain(uiText('conditionalTreePresentText', { member: 'Member B' }))
    await fixture.menu(uiText('conditionalTreeMore'), 'exclude')
    expect(fixture.evidence()).toEqual([1, 2, 4])

    await fixture.press(uiText('conditionalRemove'))
    await fixture.click(uiText('conditionalAdd'))
    await fixture.set(fixture.select(uiText('conditionalTreeRowSubject')), '@any')
    // Presence describes a named member only.
    expect(optionValues(fixture.select(field))).not.toContain('@present')
    await fixture.set(fixture.select(field), '@champion')
    await fixture.set(fixture.championSelect(), ['Ahri'])
    await fixture.click(uiText('conditionalTreeAddClauseAny'))
    expect(fixture.select(field, undefined, 1).props.show).toBe(true)
    await fixture.set(fixture.select(field, undefined, 1), '@position')
    await fixture.set(fixture.select(uiText('conditionalTreeRole')), 'MIDDLE')
    // Every Ahri here is in the middle lane; the same member must hold both.
    expect(fixture.evidence()).toEqual([1, 3])
    await fixture.set(fixture.select(uiText('conditionalTreeRole')), 'TOP')
    expect(fixture.evidence()).toBeUndefined()
    expect(fixture.text()).toContain(uiText('conditionalNoMatches'))
  } finally {
    fixture.dispose()
  }
})

test('keeps its sentence controls after another translated sentence fails to render', async () => {
  // i18next-vue shares one parser per app; a failing sentence elsewhere must not cost the
  // condition editor its controls.
  const failing = Vue.defineComponent(
    () => () =>
      h(
        TranslationComponent,
        { translation: '{part} …' },
        {
          part: () => {
            throw new Error('render failed')
          }
        }
      )
  )
  const fixture = harness(failing)
  try {
    await fixture.click(uiText('conditionalAdd'))
    await fixture.set(fixture.select(uiText('conditionalTreeRowSubject')), '@any')
    expect(fixture.select(uiText('conditionalTreeRowSubject')).props.value).toBe('@any')
    expect(fixture.select(uiText('conditionalFilterMetric'))).toBeDefined()
    expect(fixture.text()).not.toMatch(/\{[a-z-]+\}/i)
  } finally {
    fixture.dispose()
  }
})

test('reads a whole-team metric over all matches or over one role pair, named without prefixes', async () => {
  const fixture = harness()
  try {
    await fixture.target('gold15')
    const pair = fixture.select(uiText('conditionalSubjectRolePair'))
    const [all] = pair.props.options as { value: string; label: string }[]
    expect(all).toMatchObject({ label: uiText('conditionalSubjectAllMatches') })
    expect(pair.props.value).toBe(all.value)
    // Whose value it is comes from the selectors beside the picker, not from the name.
    expect(fixture.select(uiText('conditionalSubjectMember'))).toBeUndefined()
    expect(fixture.text()).toContain('团队经济差@15')
    expect(fixture.text()).not.toContain('仅观察')
  } finally {
    fixture.dispose()
  }
})
