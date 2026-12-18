import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useNotification } from 'naive-ui'
import { defineComponent, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import WithActions from '../simple-notifications/parts/WithActions.vue'
import { FEATURE_INTRO_CHAMP_SELECT_HINT_ID } from './cards'
import { featureIntroPageName, featureIntroText } from './copy'
import { useFeatureIntroStore } from './store'

const BP_ROUTE_NAME = 'champion-pool'

/** The first champ select points at BP 推荐 once, in the original notification style. */
export const FeatureIntroChampSelectHint = defineComponent({
  name: 'FeatureIntroChampSelectHint',
  setup() {
    const store = useFeatureIntroStore()
    const leagueClientStore = useLeagueClientStore()
    const notification = useNotification()
    const router = useRouter()
    const route = useRoute()

    watch(
      () =>
        store.ready &&
        leagueClientStore.gameflow.phase === 'ChampSelect' &&
        !store.hasSeen(FEATURE_INTRO_CHAMP_SELECT_HINT_ID) &&
        // Nothing to point at: they are on the page, or have already been shown it.
        route.name !== BP_ROUTE_NAME &&
        !store.hasSeen('bp'),
      (show) => {
        if (!show) return
        store.markSeen([FEATURE_INTRO_CHAMP_SELECT_HINT_ID])
        const hint = notification.info({
          title: () => featureIntroPageName('bp'),
          content: () => (
            <WithActions
              buttons={[
                {
                  label: () => featureIntroText('hint.close'),
                  secondary: true,
                  onClick: () => hint.destroy()
                },
                {
                  label: () => featureIntroText('hint.view'),
                  type: 'primary',
                  onClick: () => {
                    hint.destroy()
                    router.replace({ name: BP_ROUTE_NAME }).catch(() => {})
                  }
                }
              ]}
            >
              <span>{featureIntroText('hint.content')}</span>
            </WithActions>
          ),
          duration: 0
        })
      },
      { immediate: true }
    )

    return () => null
  }
})
