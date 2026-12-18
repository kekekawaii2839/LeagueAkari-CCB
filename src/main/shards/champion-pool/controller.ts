import type { PoolPreferences, PoolResult } from '@shared/shards/champion-pool/preferences'
import type { DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'

import { type PoolPersistence, emptyPreferences } from './persistence'

/** Saved per-role champion pools, shared by the BP page and the OP.GG window. */
export class ChampionPoolController {
  private _preferences = emptyPreferences()
  constructor(private readonly _storage?: PoolPersistence) {}
  async preferences(): Promise<PoolResult<PoolPreferences>> {
    try {
      return {
        status: 'ready',
        data: this._storage
          ? await this._storage.getPreferences()
          : structuredClone(this._preferences)
      }
    } catch {
      return { status: 'error', code: 'storage' }
    }
  }
  async savePool(role: DraftRole, championIds: number[]): Promise<PoolResult<PoolPreferences>> {
    try {
      this._preferences = this._storage
        ? await this._storage.savePool(role, championIds)
        : {
            ...this._preferences,
            lastRole: role,
            pools: { ...this._preferences.pools, [role]: [...championIds] }
          }
      return { status: 'ready', data: this._preferences }
    } catch {
      return { status: 'error', code: 'storage' }
    }
  }
}
