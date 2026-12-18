import { describe, expect, it, vi } from 'vitest'
import { isProxy, ref } from 'vue'

import { ChampionPoolRenderer } from './index'

describe('champion pool renderer IPC boundary', () => {
  it('saves an edited reactive pool as a plain, cloneable request', async () => {
    const ipc = { call: vi.fn().mockResolvedValue({ status: 'ready', data: {} }) }
    const renderer = new ChampionPoolRenderer(ipc as any, {} as any)
    const pending = ref([266, 103, 84])

    await renderer.savePool('MID', pending.value)

    const request = ipc.call.mock.calls[0][2]
    expect(isProxy(request.championIds)).toBe(false)
    expect(() => structuredClone(request)).not.toThrow()
    expect(request).toEqual({ role: 'MID', championIds: [266, 103, 84] })
  })
})
