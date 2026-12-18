import { LoggerRenderer } from '@renderer-shared/shards/logger'
import { SettingUtilsRenderer } from '@renderer-shared/shards/setting-utils'
import { SetupInAppScopeRenderer } from '@renderer-shared/shards/setup-in-app-scope'
import { Dep, IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import { h } from 'vue'

import FeatureIntroDialog from './FeatureIntroDialog.vue'
import { FeatureIntroChampSelectHint } from './champ-select-hint'
import { watchOtherDialogs } from './other-dialogs'
import { watchFeatureIntroOverview } from './overview'
import { useFeatureIntroStore } from './store'

const SEEN_SETTING_KEY = 'seenIntroIds'

/** 功能介绍: the startup overview, each page's card and the champ-select hint (design-spec §8). */
@Shard(FeatureIntroRenderer.id)
export class FeatureIntroRenderer implements IAkariShardInitDispose {
  static id = 'feature-intro-renderer'

  constructor(
    @Dep(SettingUtilsRenderer) private readonly _settingUtils: SettingUtilsRenderer,
    @Dep(SetupInAppScopeRenderer) private readonly _setupInAppScope: SetupInAppScopeRenderer,
    @Dep(LoggerRenderer) private readonly _logger: LoggerRenderer
  ) {}

  async onInit() {
    const store = useFeatureIntroStore()
    try {
      const saved: unknown = await this._settingUtils.get(FeatureIntroRenderer.id, SEEN_SETTING_KEY)
      const seenIds = Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []
      store.hydrate(seenIds, (ids) => this._save(ids))
    } catch (error) {
      // Unknown what was seen: show nothing rather than everything again.
      this._logger.warn(FeatureIntroRenderer.id, 'Could not read seen feature intros', error)
      return
    }

    this._setupInAppScope.addRenderVNode(() => h(FeatureIntroDialog))
    this._setupInAppScope.addRenderVNode(() => h(FeatureIntroChampSelectHint))
    this._setupInAppScope.addSetupFn(() => {
      watchOtherDialogs()
      watchFeatureIntroOverview()
    })
  }

  async onDispose() {}

  private _save(seenIds: string[]) {
    this._settingUtils.set(FeatureIntroRenderer.id, SEEN_SETTING_KEY, seenIds).catch((error) => {
      this._logger.warn(FeatureIntroRenderer.id, 'Could not save seen feature intros', error)
    })
  }
}
