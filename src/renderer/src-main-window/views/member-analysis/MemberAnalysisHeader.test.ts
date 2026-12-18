// sort-imports-ignore
import './test-i18n'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { expect, test, vi } from 'vitest'
import MemberAnalysisHeader from './MemberAnalysisHeader.vue'

vi.mock('@vicons/material', () => ({
  GroupsRound: () => null,
  RefreshRound: () => null,
  ScheduleRound: () => null
}))
// Render the popover's trigger and its content, so both can be asserted.
vi.mock('naive-ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('naive-ui')>()),
  NPopover: (_: unknown, { slots }: { slots: Record<string, Function> }) => [
    slots.trigger?.(),
    slots.default?.()
  ]
}))

const renderHeader = (
  announcement: boolean,
  extra: Partial<{
    sampleComposition: string | null
    refreshReason: { kind: 'closed' | 'members' | 'service'; text: string }
  }> = {}
) =>
  renderToString(
    createSSRApp({
      render: () =>
        h(MemberAnalysisHeader, {
          generatedAt: '2026-10-26T12:00:00Z',
          loading: false,
          refreshDisabled: false,
          ...(announcement ? { showRefresh: false, showDataTimestamp: false } : {}),
          refreshReason: { kind: 'service', text: '合成采集服务提示' },
          ...extra
        })
    })
  )
const count = (html: string, text: string) => html.split(text).length - 1

test('announcement context omits collection action, timestamp and collection service notice', async () => {
  const html = await renderHeader(true)
  expect(html).not.toContain('aria-label="刷新"')
  expect(html).not.toContain('<time')
  expect(html).not.toContain('合成采集服务提示')
  // Settings live in the global settings shell, not in this page header.
  expect(html).not.toContain('aria-label="设置"')
})

test('existing analysis pages retain collection controls and timestamp by default', async () => {
  const html = await renderHeader(false)
  expect(html).toContain('aria-label="刷新"')
  expect(html).toContain('<time')
  expect(html).toContain('合成采集服务提示')
})

test('update time, sample composition and refresh reason share one data information entry', async () => {
  const html = await renderHeader(false, {
    sampleComposition: '五人 25 场 · 四人 3 场 · 三人 2 场',
    refreshReason: { kind: 'members', text: '当前已配置 3 名成员，至少需要 5 名。' }
  })
  expect(count(html, 'aria-label="数据信息"')).toBe(1)
  expect(html).toContain('datetime="2026-10-26T12:00:00Z"')
  expect(html).toContain('五人 25 场 · 四人 3 场 · 三人 2 场')
  expect(html).toContain('当前已配置 3 名成员，至少需要 5 名。')
  // The title row carries no update line of its own.
  const title = html.indexOf('member-analysis-title')
  expect(html.indexOf('<time')).toBeGreaterThan(html.indexOf('aria-label="数据信息"'))
  expect(html.indexOf('<time')).toBeGreaterThan(title)
})
