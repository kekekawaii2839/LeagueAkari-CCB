import type { DraftRole } from '../member-analysis/champion-pool/scoring'

// Saved per-role champion pools, shared by the BP page and the OP.GG window.
export const CHAMPION_POOL_NAMESPACE = 'champion-pool-main'
export interface PoolPreferences {
  lastRole: DraftRole
  pools: Record<DraftRole, number[]>
}
export type PoolErrorCode = 'storage'
export type PoolResult<T> = { status: 'ready'; data: T } | { status: 'error'; code: PoolErrorCode }
