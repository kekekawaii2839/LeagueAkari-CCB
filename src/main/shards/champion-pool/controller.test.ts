import { describe, expect, it, vi } from 'vitest'

import { ChampionPoolController } from './controller'
import { type PoolPersistence, emptyPreferences } from './persistence'

describe('champion pool preferences', () => {
  it('keeps pools per role in memory when no storage is given', async () => {
    const controller = new ChampionPoolController()
    expect(await controller.preferences()).toEqual({ status: 'ready', data: emptyPreferences() })
    const ids = [1, 2, 3]
    await controller.savePool('TOP', ids)
    ids.push(4)
    expect(await controller.savePool('SUP', [5])).toEqual({
      status: 'ready',
      data: {
        lastRole: 'SUP',
        pools: { TOP: [1, 2, 3], JUNGLE: [], MID: [], ADC: [], SUP: [5] }
      }
    })
  })

  it('reports storage failures as a result instead of throwing', async () => {
    const storage: PoolPersistence = {
      getPreferences: vi.fn(async () => {
        throw new Error('storage')
      }),
      savePool: vi.fn(async () => {
        throw new Error('storage')
      })
    }
    const controller = new ChampionPoolController(storage)
    expect(await controller.preferences()).toEqual({ status: 'error', code: 'storage' })
    expect(await controller.savePool('MID', [1])).toEqual({ status: 'error', code: 'storage' })
  })
})
