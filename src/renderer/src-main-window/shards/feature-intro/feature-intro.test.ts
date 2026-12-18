import { existsSync, readFileSync } from 'node:fs'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { type Ref, createRenderer, defineComponent, effectScope, nextTick, ref } from 'vue'
import { parse } from 'yaml'

import { analysisGroups } from '@main-window/views/member-analysis/analysis-navigation'

import {
  FEATURE_INTRO_CARDS,
  FEATURE_INTRO_IMAGE_IDS,
  FEATURE_INTRO_SECTION_CARD_IDS,
  composeFeatureIntroSession
} from './cards'
import { otherDialogOpen } from './other-dialogs'
import { watchFeatureIntroOverview } from './overview'
import { useFeatureIntroStore } from './store'
import { usePageFeatureIntro } from './usePageFeatureIntro'

// Stands in for the DOM watch: tests open and close another dialog (设置, a notice) by hand.
vi.mock('./other-dialogs', async () => {
  const { shallowRef } = await import('vue')
  return { otherDialogOpen: shallowRef(false), watchOtherDialogs: () => {} }
})
const anotherDialog = otherDialogOpen as Ref<boolean>

const copy = parse(readFileSync(new URL('./copy.yaml', import.meta.url), 'utf8')) as Record<
  'zh-CN' | 'en',
  Record<string, any>
>

describe('cards', () => {
  test('every 组排分析 sub-page has its own card', () => {
    const sections = analysisGroups.flatMap((group) => [...group.sections])
    expect([...FEATURE_INTRO_SECTION_CARD_IDS].sort()).toEqual(sections.sort())
  })

  test('each card has 1–3 pages of its own; the overview opens the three pages', () => {
    for (const [id, pages] of Object.entries(FEATURE_INTRO_CARDS)) {
      if (id === 'overview' || id === 'member-analysis') continue
      expect(pages.length, id).toBeGreaterThanOrEqual(1)
      expect(pages.length, id).toBeLessThanOrEqual(3)
    }
    expect(FEATURE_INTRO_CARDS.overview.map((page) => page.open)).toEqual([
      'member-analysis',
      'bp',
      'patch-notes'
    ])
  })

  test('both languages have every sentence, heading and button the cards use', () => {
    for (const language of ['zh-CN', 'en'] as const) {
      const strings = copy[language]
      for (const pages of Object.values(FEATURE_INTRO_CARDS)) {
        for (const page of pages) {
          expect(strings.text[page.id], `${language} text.${page.id}`).toBeTruthy()
          if (page.heading)
            expect(strings.heading[page.id], `${language} heading.${page.id}`).toBeTruthy()
          if (page.open)
            expect(strings.open[page.open], `${language} open.${page.open}`).toBeTruthy()
        }
      }
      for (const key of ['title', 'skip', 'next', 'done', 'pageOf'])
        expect(strings[key], `${language} ${key}`).toBeTruthy()
      expect(Object.keys(strings.hint).sort()).toEqual(['close', 'content', 'view'])
    }
  })

  test('every picture exists for the dark theme (light falls back to it)', () => {
    const missing = FEATURE_INTRO_IMAGE_IDS.filter(
      (image) => !existsSync(new URL('./images/dark/' + image + '.webp', import.meta.url))
    )
    expect(missing).toEqual([])
  })

  test('the first 组排分析 card also introduces the tabs and shared filters', () => {
    const first = composeFeatureIntroSession('jungle', new Set())
    expect(first.cardIds).toEqual(['member-analysis', 'jungle'])
    expect(first.pages.map((page) => page.id)).toEqual([
      'shell-tabs',
      'shell-filters',
      'jungle-groups',
      'jungle-rings'
    ])

    const later = composeFeatureIntroSession('jungle', new Set(['member-analysis']))
    expect(later.cardIds).toEqual(['jungle'])
    expect(composeFeatureIntroSession('bp', new Set()).cardIds).toEqual(['bp'])
  })
})

describe('store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  test('a card counts as seen when it opens, opens once, and never over another', () => {
    const store = useFeatureIntroStore()
    const saved: string[][] = []
    store.hydrate(['overview'], (ids) => saved.push(ids))

    expect(store.request('bp')).toBe(true)
    expect(saved.at(-1)?.sort()).toEqual(['bp', 'overview'])
    expect(store.request('patch-notes')).toBe(false)

    store.advance()
    expect(store.session?.index).toBe(1)
    store.advance()
    expect(store.session).toBeNull()
    expect(store.request('bp')).toBe(false)
  })

  test('nothing opens before what was seen is known', () => {
    const store = useFeatureIntroStore()
    expect(store.request('overview')).toBe(false)
  })

  test('重新显示 forgets every card', () => {
    const store = useFeatureIntroStore()
    const saved: string[][] = []
    store.hydrate(['overview', 'bp', 'member-analysis', 'roles'], (ids) => saved.push(ids))
    store.reset()
    expect(saved.at(-1)).toEqual([])
    expect(store.request('roles')).toBe(true)
    expect(store.session?.cardIds).toEqual(['member-analysis', 'roles'])
  })
})

describe('page cards', () => {
  const { createApp } = createRenderer<object, object>({
    insert: () => {},
    remove: () => {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText: () => {},
    setElementText: () => {},
    parentNode: () => null,
    nextSibling: () => null,
    patchProp: () => {}
  })

  function mountPage(initialView: string, initialReady = true) {
    const view = ref(initialView)
    const ready = ref(initialReady)
    const app = createApp(
      defineComponent({
        setup() {
          usePageFeatureIntro(
            () => view.value,
            () => ready.value
          )
          return () => null
        }
      })
    )
    app.mount({})
    unmount = () => app.unmount()
    return { view, ready }
  }

  let unmount: (() => void) | undefined
  beforeEach(() => {
    setActivePinia(createPinia())
    anotherDialog.value = false
    vi.useFakeTimers()
  })
  afterEach(() => {
    unmount?.()
    unmount = undefined
    vi.useRealTimers()
  })

  async function settle() {
    await nextTick()
    vi.advanceTimersByTime(600)
    await nextTick()
  }

  test('no card until the page has data, then its card once', async () => {
    const store = useFeatureIntroStore()
    store.hydrate(['overview'], () => {})
    const page = mountPage('roles', false)

    await settle()
    expect(store.session).toBeNull()

    page.ready.value = true
    await settle()
    expect(store.session?.cardIds).toEqual(['member-analysis', 'roles'])
  })

  test('tabs passed through quickly do not open their cards', async () => {
    const store = useFeatureIntroStore()
    store.hydrate(['overview', 'member-analysis'], () => {})
    const page = mountPage('roles')

    await nextTick()
    vi.advanceTimersByTime(200)
    page.view.value = 'champions'
    await settle()
    expect(store.session?.cardIds).toEqual(['champions'])
    expect(store.hasSeen('roles')).toBe(false)
  })

  test('the overview comes first, and the page it covered waits for the next visit', async () => {
    const store = useFeatureIntroStore()
    store.hydrate([], () => {})
    const page = mountPage('roles', false)

    await settle()
    expect(store.session).toBeNull()

    store.request('overview')
    await nextTick()
    store.close()
    await settle()
    // Data arriving after the overview closed is still the same visit.
    page.ready.value = true
    await settle()
    expect(store.session).toBeNull()

    page.view.value = 'champions'
    await settle()
    expect(store.session?.cardIds).toEqual(['member-analysis', 'champions'])
  })

  test('never over another dialog (设置), nor right after it on the same page', async () => {
    const store = useFeatureIntroStore()
    store.hydrate(['overview'], () => {})
    anotherDialog.value = true
    const page = mountPage('roles', false)

    page.ready.value = true
    await settle()
    expect(store.session).toBeNull()

    anotherDialog.value = false
    await settle()
    expect(store.session).toBeNull()

    page.view.value = 'jungle'
    await settle()
    expect(store.session?.cardIds).toEqual(['member-analysis', 'jungle'])
  })

  test('a seen card stays closed until 重新显示, then the overview comes first', async () => {
    const store = useFeatureIntroStore()
    store.hydrate(['overview', 'member-analysis', 'roles'], () => {})
    const page = mountPage('roles')

    await settle()
    expect(store.session).toBeNull()

    store.reset()
    page.view.value = 'champions'
    await settle()
    expect(store.session).toBeNull()

    store.request('overview')
    await nextTick()
    store.close()
    await settle()
    page.view.value = 'roles'
    await settle()
    expect(store.session?.cardIds).toEqual(['member-analysis', 'roles'])
  })
})

describe('overview', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    anotherDialog.value = false
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  test('waits for the startup dialogs, then shows once; 重新显示 brings it back after 设置', async () => {
    const store = useFeatureIntroStore()
    const scope = effectScope()
    anotherDialog.value = true
    store.hydrate([], () => {})
    scope.run(watchFeatureIntroOverview)

    vi.advanceTimersByTime(5000)
    await nextTick()
    expect(store.session).toBeNull()

    anotherDialog.value = false
    await nextTick()
    vi.advanceTimersByTime(0)
    expect(store.session?.cardIds).toEqual(['overview'])
    store.close()
    await nextTick()
    vi.advanceTimersByTime(5000)
    expect(store.session).toBeNull()

    // 设置 is open while 重新显示 is clicked; the overview follows when it closes.
    anotherDialog.value = true
    store.reset()
    await nextTick()
    vi.advanceTimersByTime(5000)
    expect(store.session).toBeNull()
    anotherDialog.value = false
    await nextTick()
    vi.advanceTimersByTime(0)
    expect(store.session?.cardIds).toEqual(['overview'])
    scope.stop()
  })
})
