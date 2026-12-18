// sort-imports-ignore
import '../test-i18n'
import { i18next } from '@renderer-shared/i18n'
import { unavailableRank } from '@shared/shards/member-analysis/opponent-ranks'
import { expect, test } from 'vitest'
import { rankFailureText } from './format'

const time = '2026-10-13T12:05:00Z'

test('query failures read as a few player-facing states', () => {
  for (const reason of ['forbidden', 'rate-limited', 'network-error', 'invalid-response'] as const)
    expect(rankFailureText(unavailableRank(reason, time))).toBe('查询失败')
  expect(rankFailureText(unavailableRank('auth-unavailable', time))).toBe('客户端未连接')
  expect(rankFailureText(unavailableRank('disconnected', time))).toBe('客户端未连接')
  expect(rankFailureText(unavailableRank('network-paused', time))).toBe('暂未查询')
  expect(rankFailureText(unavailableRank('budget-exhausted', time))).toBe('暂未查询')
  expect(rankFailureText(unavailableRank('not-found', time))).toBe('未找到玩家')
})

test('failure states follow the selected language', async () => {
  try {
    await i18next.changeLanguage('en')
    expect(rankFailureText(unavailableRank('network-error', time))).toBe('Query failed')
    expect(rankFailureText(unavailableRank('network-paused', time))).toBe('Not queried yet')
  } finally {
    await i18next.changeLanguage('zh-CN')
  }
})
