// sort-imports-ignore
import '../test-i18n'
import { describe, expect, test, vi } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import MemberAnalysisAlert from './MemberAnalysisAlert.vue'
import MemberAnalysisEmpty from './MemberAnalysisEmpty.vue'
import MemberAnalysisLoading from './MemberAnalysisLoading.vue'

vi.mock('naive-ui', () => ({
  NAlert: (
    props: { type: string; role?: string },
    { slots }: { slots: Record<string, () => unknown> }
  ) =>
    h('div', { role: props.role ?? 'alert', 'data-type': props.type }, slots.default?.() as never),
  NButton: (props: Record<string, unknown>, { slots }: { slots: Record<string, () => unknown> }) =>
    h('button', props, slots.default?.() as never),
  NSpin: () => h('svg', { 'data-spin': '' })
}))

const render = (component: object, props: Record<string, unknown> = {}) =>
  renderToString(createSSRApp({ render: () => h(component, props) }))

describe('shared status visuals', () => {
  test('loading is the one spinner with a screen-reader label', async () => {
    const html = await render(MemberAnalysisLoading)
    expect(html).toContain('data-spin')
    expect(html).toContain('role="status"')
    expect(html).toContain('正在加载')
  })

  test('an empty state is one sentence with at most one action', async () => {
    const plain = await render(MemberAnalysisEmpty, { text: '当前条件下没有对局' })
    expect(plain).toContain('当前条件下没有对局')
    expect(plain).not.toContain('<button')
    const action = await render(MemberAnalysisEmpty, {
      text: '当前条件下没有对局',
      action: '清除筛选'
    })
    expect(action.match(/<button/g)).toHaveLength(1)
    expect(action).toContain('清除筛选')
  })

  test('a failure notice shows a one-line summary, keeps the cause behind 详情, and retries only when it can', async () => {
    const summary = await render(MemberAnalysisAlert, { title: '刷新失败' })
    expect(summary).toContain('data-type="error"')
    expect(summary).toContain('刷新失败')
    expect(summary).not.toContain('<button')
    const detailed = await render(MemberAnalysisAlert, {
      title: '组排分析暂时不可用',
      detail: '无法读取分析数据',
      onRetry: () => {}
    })
    expect(detailed).toContain('详情')
    expect(detailed).toContain('aria-expanded="false"')
    expect(detailed).not.toContain('无法读取分析数据')
    expect(detailed).toContain('重试')
  })

  test('a reminder uses the same notice in its neutral tone, as a polite status, with its own action', async () => {
    const reminder = await render(MemberAnalysisAlert, {
      type: 'neutral',
      title: '数据需要刷新',
      retryLabel: '刷新',
      retryDisabled: true,
      onRetry: () => {}
    })
    expect(reminder).toContain('data-type="default"')
    expect(reminder).toContain('role="status"')
    expect(reminder).toContain('数据需要刷新')
    const buttons = reminder
      .replace(/<!--.*?-->/g, '')
      .match(/<button[^>]*>[^<]*</g)
      ?.map((button) => button.replace(/^.*>/, '').replace(/<$/, ''))
    expect(buttons).toEqual(['刷新'])
    expect(reminder).toMatch(/<button[^>]*disabled/)
  })
})
