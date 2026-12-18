// sort-imports-ignore
import '../test-i18n'
import { describe, expect, test, vi } from 'vitest'
import { createSSRApp, defineComponent, h } from 'vue'
import { renderToString } from 'vue/server-renderer'

import MetricSelect from './MetricSelect.vue'
import { metricIds, metricLaneDisabled, metricById } from '../metrics'

type Option = {
  type?: string
  value?: string
  label: string
  disabled?: boolean
  children?: Option[]
}
const select = vi.hoisted(() => ({ props: {} as Record<string, any> }))

// The menu as a list of group headers and options, as the real menu lists them.
vi.mock('naive-ui', () => ({
  NSelect: defineComponent({
    inheritAttrs: false,
    props: ['options', 'filter', 'size', 'filterable', 'menuProps', 'virtualScroll'],
    setup(props, { attrs }) {
      return () => {
        select.props = { ...attrs, ...props }
        const row = (option: Option) =>
          h('div', { role: 'option', 'aria-disabled': String(!!option.disabled) }, option.label)
        return h(
          'div',
          { role: 'listbox', 'aria-label': attrs['aria-label'] },
          (props.options as Option[]).flatMap((option) =>
            option.type === 'group'
              ? [h('div', { role: 'group' }, option.label), ...option.children!.map(row)]
              : [row(option)]
          )
        )
      }
    }
  })
}))

const render = (props: Record<string, unknown>) =>
  renderToString(createSSRApp({ render: () => h(MetricSelect, props as never) }))
const text = (html: string) => html.replace(/<!--[^>]*-->/g, '')
const options = () => (select.props.options as Option[]).flatMap((o) => o.children ?? [o])
const find = (pattern: string) =>
  options()
    .filter((option) => select.props.filter(pattern, option))
    .map((option) => option.value)

describe('metric picker', () => {
  test('puts 胜率 on top, then the groups in the one catalog order, whatever order is passed', async () => {
    const html = text(
      await render({ metrics: ['upperGold15', 'kda', 'winRate', 'pingsPG', 'killsPG'] })
    )
    const order = [...html.matchAll(/role="(option|group)"[^>]*>([^<]*)</g)].map((m) => m[2])
    expect(order).toEqual([
      '胜率',
      '核心表现',
      'KDA',
      '击杀与死亡',
      '场均击杀',
      '前期差值',
      '上半区经济差@15',
      '信号',
      '场均信号'
    ])
    // Long names wrap: the menu is not a fixed-height virtual list.
    expect(select.props.virtualScroll).toBe(false)
    expect(select.props.filterable).toBe(true)
  })

  test('greys out what the chosen lane rules out, without hiding it', async () => {
    const metrics = metricIds('member')
    const disabled = metrics.filter((id) => metricLaneDisabled(metricById(id)!, 'TOP', 'member'))
    const html = await render({ metrics, disabled })
    expect(html).toContain('aria-disabled="true">红开率<')
    expect(html).toContain('aria-disabled="false">场均被抓死亡<')
    expect(options()).toHaveLength(112)
  })

  test.each([
    ['对位', ['gd15', 'gd10']],
    ['dwjjc', ['gd15', 'gd10']],
    ['duiweijingjicha', ['gd15', 'gd10']],
    ['KDA', ['kda']],
    ['gd15', ['gd15', 'gold15']],
    ['Lane gold', ['gd15', 'gd10']]
  ])(
    'finds %s by Chinese, pinyin, initials, abbreviation or English name',
    async (pattern, ids) => {
      await render({ metrics: metricIds('member') })
      expect(find(pattern)).toEqual(expect.arrayContaining(ids))
    }
  )

  test('a group name lists the whole group', async () => {
    await render({ metrics: metricIds('member') })
    expect(find('视野')).toEqual(expect.arrayContaining(['vspm', 'wpm', 'wcpm', 'cwpm']))
  })
})
