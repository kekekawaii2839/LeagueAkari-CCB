import { AkariIpcRenderer } from '@renderer-shared/shards/ipc'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { SetupInAppScopeRenderer } from '@renderer-shared/shards/setup-in-app-scope'
import { Dep, IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import {
  CHAMPION_POOL_NAMESPACE,
  type PoolPreferences,
  type PoolResult
} from '@shared/shards/champion-pool/preferences'
import type { DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import { watch } from 'vue'

import { keepDraft, useChampionPoolStore } from './store'

@Shard(ChampionPoolRenderer.id)
export class ChampionPoolRenderer implements IAkariShardInitDispose {
  static id = 'champion-pool-renderer'
  constructor(
    @Dep(AkariIpcRenderer) private readonly _ipc: AkariIpcRenderer,
    @Dep(SetupInAppScopeRenderer) private readonly _setupInAppScope: SetupInAppScopeRenderer
  ) {}

  async onInit() {
    // Watched app-wide, so the draft is kept even when the BP page was not open during it.
    this._setupInAppScope.addSetupFn(() => {
      const league = useLeagueClientStore()
      const store = useChampionPoolStore()
      watch(
        [() => league.champSelect.session, () => league.summoner.me?.puuid],
        ([live, account]) => {
          store.draftSession = keepDraft(store.draftSession, live, account)
        },
        { immediate: true, flush: 'sync' }
      )
    })
  }

  async onDispose() {}

  getPreferences() {
    return this._ipc.call<PoolResult<PoolPreferences>>(CHAMPION_POOL_NAMESPACE, 'getPreferences')
  }
  savePool(role: DraftRole, championIds: readonly number[]) {
    // Editors pass a reactive array; IPC cannot clone a Vue proxy, so send a plain copy.
    return this._ipc.call<PoolResult<PoolPreferences>>(CHAMPION_POOL_NAMESPACE, 'savePool', {
      role,
      championIds: [...championIds]
    })
  }
}
