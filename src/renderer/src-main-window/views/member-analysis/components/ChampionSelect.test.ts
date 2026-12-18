// sort-imports-ignore
import '../test-i18n'
import { describe, expect, test, vi } from 'vitest'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

import ChampionSelect, { type ChampionSelectOption } from './ChampionSelect.vue'

const select = vi.hoisted(() => ({ props: {} as Record<string, any> }))

// The menu as a list: every option drawn the way the real menu draws it.
vi.mock('naive-ui', () => ({
  NSelect: defineComponent({
    inheritAttrs: false,
    props: ['options', 'filter', 'renderLabel', 'multiple', 'size', 'filterable'],
    setup(props, { attrs }) {
      return () => {
        select.props = { ...attrs, ...props }
        return h(
          'div',
          { role: 'listbox', 'aria-label': attrs['aria-label'] },
          (props.options as ChampionSelectOption[]).map((option) =>
            h('div', { role: 'option' }, [props.renderLabel(option, false)])
          )
        )
      }
    }
  })
}))

// Synthetic client data: the Chinese client's search words for one champion.
const resources = vi.hoisted(() => ({
  champions: {
    name: (id: number) => String(id),
    icon: (id: number) => ({
      id,
      iconPath: `/lol-game-data/assets/v1/champion-icons/${id}.png`,
      source: 'lcu' as const
    }),
    searchKeywords: (id: number) => (id === 51 ? ['女警', '凯特琳', 'Caitlyn'] : [])
  },
  // An avatar the client cannot serve (the unknown champion) stays an empty box.
  assets: { resolve: (path: string) => (path.endsWith('/-1.png') ? null : `akari://test${path}`) }
}))
vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => resources
}))
vi.mock('@renderer-shared/providers/akari-resource/context', () => ({
  useAkariResourceProvider: () => resources
}))

const allChampions = { value: 'all', label: '全部英雄' }
const caitlyn = { value: 'Caitlyn', label: '皮城女警', championId: 51 }
const garen = { value: 'Garen', label: '德玛西亚之力', championId: 86 }
const unknown = { value: 'SyntheticNew_TEST_ONLY', label: 'SyntheticNew_TEST_ONLY', championId: -1 }

const render = (props: Record<string, unknown>) =>
  renderToString(createSSRApp({ render: () => h(ChampionSelect, props as never) }))
const rows = (html: string) => html.split('role="option">').slice(1)

describe('champion picker', () => {
  test('lists champions by name, each with its avatar; 「全部英雄」 stays first without one', async () => {
    const html = await render({ options: [unknown, caitlyn, allChampions, garen] })
    const [all, ...champions] = rows(html)
    expect(all).toContain('全部英雄')
    expect(all).not.toContain('aria-hidden')
    expect(champions.map((row) => row.replace(/<[^>]*>?/g, ''))).toEqual([
      '德玛西亚之力',
      '皮城女警',
      'SyntheticNew_TEST_ONLY'
    ])
    // The avatar is decoration: the option is read by its champion name only.
    for (const row of champions) expect(row).toContain('aria-hidden="true"')
    expect(champions[1]).toContain('champion-icons/51.png')
    // Without an image the avatar keeps its place, so the name does not move.
    expect(champions[2]).not.toContain('<img')
    expect(champions[2]).toContain('aria-hidden="true"')
  })

  test.each([
    ['Chinese name', '皮城女警'],
    ['part of the name', '女警'],
    ['title', '凯特琳'],
    ['English name', 'caitlyn'],
    ['full pinyin', 'pichengnvjing'],
    ['pinyin of the title', 'kaitelin'],
    ['initials', 'pcnj'],
    ['initials of the title', 'ktl']
  ])('search finds a champion by its %s', async (_, query) => {
    await render({ options: [allChampions, caitlyn, garen] })
    expect(select.props.filter(query, caitlyn)).toBe(true)
    expect(select.props.filter(query, garen)).toBe(false)
  })

  test("search also finds the match data's own name, ignores punctuation, and finds 「全部英雄」", async () => {
    const wukong = {
      value: 'MonkeyKing',
      label: '齐天大圣',
      championId: 62,
      keywords: ['MonkeyKing']
    }
    await render({ options: [allChampions, wukong] })
    expect(select.props.filter('monkeyking', wukong)).toBe(true)
    expect(select.props.filter('Monkey King', wukong)).toBe(true)
    expect(select.props.filter('qtds', wukong)).toBe(true)
    expect(select.props.filter('not-a-champion', wukong)).toBe(false)
    expect(select.props.filter('全部', allChampions)).toBe(true)
  })

  test('the page keeps its value, accessible name, size and choice handling', async () => {
    const chosen: unknown[] = []
    await render({
      options: [caitlyn, garen],
      value: ['Caitlyn'],
      multiple: true,
      size: 'small',
      clearable: true,
      'aria-label': '英雄',
      'onUpdate:value': (value: unknown) => chosen.push(value)
    })
    expect(select.props).toMatchObject({
      value: ['Caitlyn'],
      multiple: true,
      size: 'small',
      clearable: true,
      'aria-label': '英雄'
    })
    expect(select.props.filterable).not.toBe(false)
    select.props['onUpdate:value'](['Caitlyn', 'Garen'])
    expect(chosen).toEqual([['Caitlyn', 'Garen']])
  })
})
