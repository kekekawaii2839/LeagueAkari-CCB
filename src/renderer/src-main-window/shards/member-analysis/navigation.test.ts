import { describe, expect, test, vi } from 'vitest'

import { router } from '@main-window/routes'

import { MEMBER_ANALYSIS_NAVIGATION, MEMBER_ANALYSIS_ROUTE } from './navigation'

vi.mock('@main-window/views/champion-pool/DraftPage.vue', () => ({ default: {} }))
vi.mock('@main-window/views/patch-notes/PatchNotes.vue', () => ({ default: {} }))
vi.mock('@main-window/views/automation/Automation.vue', () => ({ default: {} }))
vi.mock('@main-window/views/member-analysis/MemberAnalysis.vue', () => ({ default: {} }))
vi.mock('@main-window/views/ongoing-game/OngoingGame.vue', () => ({ default: {} }))
vi.mock('@main-window/views/player-tabs/PlayerTabs.vue', () => ({ default: {} }))
vi.mock('@main-window/views/test/Test.vue', () => ({ default: {} }))
vi.mock('@main-window/views/toolkit/Toolkit.vue', () => ({ default: {} }))
vi.mock('vue-router', async () => {
  const actual = await vi.importActual<typeof import('vue-router')>('vue-router')
  return { ...actual, createWebHashHistory: actual.createMemoryHistory }
})

describe('member analysis navigation contract', () => {
  test('uses the stable route and sidebar entry', () => {
    expect(MEMBER_ANALYSIS_ROUTE).toEqual({
      name: 'member-analysis',
      path: '/member-analysis/:section?'
    })
    expect(MEMBER_ANALYSIS_NAVIGATION).toEqual({
      key: 'member-analysis',
      labelKey: 'shellTitle'
    })
  })

  test('is registered in the real main-window router', () => {
    const route = router.getRoutes().find((candidate) => candidate.name === 'member-analysis')
    expect(route?.path).toBe('/member-analysis/:section?')
  })
})

test('patch notes is top-level and legacy links redirect', async () => {
  await router.push('/patch-notes')
  expect(router.currentRoute.value.name).toBe('patch-notes')
  expect(router.currentRoute.value.matched).toHaveLength(1)
  await router.push('/member-analysis/patch-notes')
  expect(router.currentRoute.value.path).toBe('/patch-notes')
  expect(router.currentRoute.value.name).toBe('patch-notes')
})

test('legacy named navigation redirects too', async () => {
  await router.push('/')
  await router.push({ name: 'member-analysis', params: { section: 'patch-notes' } })
  expect(router.currentRoute.value.name).toBe('patch-notes')
})
