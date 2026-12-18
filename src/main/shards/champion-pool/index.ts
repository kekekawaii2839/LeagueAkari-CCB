import { IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import { CHAMPION_POOL_NAMESPACE } from '@shared/shards/champion-pool/preferences'
import { DRAFT_ROLES } from '@shared/shards/member-analysis/champion-pool/scoring'
import { app } from 'electron'
import { join } from 'node:path'
import { z } from 'zod'

import { AkariIpcMain } from '../ipc'
import { ChampionPoolController } from './controller'
import { ChampionPoolPersistence } from './persistence'

@Shard(ChampionPoolMain.id)
export class ChampionPoolMain implements IAkariShardInitDispose {
  static id = CHAMPION_POOL_NAMESPACE
  private readonly _controller: ChampionPoolController
  private readonly _storage: ChampionPoolPersistence
  constructor(private readonly _ipc: AkariIpcMain) {
    this._storage = new ChampionPoolPersistence(join(app.getPath('userData'), 'champion-pool'))
    this._controller = new ChampionPoolController(this._storage)
  }
  async onInit() {
    this._ipc.onCall(ChampionPoolMain.id, 'getPreferences', () => this._controller.preferences())
    this._ipc.onCall(ChampionPoolMain.id, 'savePool', async (_event, input: unknown) => {
      const value = z
        .object({
          role: z.enum(DRAFT_ROLES),
          championIds: z
            .array(z.number().int().positive())
            .refine((ids) => new Set(ids).size === ids.length)
        })
        .strict()
        .parse(input)
      const result = await this._controller.savePool(value.role, value.championIds)
      if (result.status === 'ready') {
        this._ipc.sendEvent(ChampionPoolMain.id, 'pool-changed')
      }
      return result
    })
  }
  async onDispose() {
    await this._storage.flush()
  }
}
