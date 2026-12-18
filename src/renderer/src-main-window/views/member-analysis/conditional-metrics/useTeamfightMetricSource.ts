import type { MemberAnalysisGame } from '@shared/shards/member-analysis'
import { type Ref, computed, getCurrentInstance } from 'vue'

import { MemberAnalysisRenderer } from '@main-window/shards/member-analysis'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'

import { teamfightOverviewMatchIds } from '../teamfight/overview-domain'
import { useTeamfightOverviewScan } from '../teamfight/useTeamfightOverviewScan'

/** Consume the same read-only publication cache as TeamfightPage. Never run a
 * scan for other targets, or while this lazy analysis pane is hidden. */
export function useTeamfightMetricSource(games: Ref<MemberAnalysisGame[]>, enabled: () => boolean) {
  const store = useMemberAnalysisStore()
  const api = getCurrentInstance()?.appContext.config.globalProperties.$akariManager?.getInstance(
    MemberAnalysisRenderer
  ) as MemberAnalysisRenderer | undefined
  const supported = computed(
    () => !!api && !!store.capabilities?.methods.includes('getTeamfightOverviewMatch')
  )
  const ids = computed(() => (enabled() ? teamfightOverviewMatchIds(games.value) : []))
  const { entries } = useTeamfightOverviewScan(
    () => ids.value,
    () => store.overviewGeneration,
    () => enabled() && supported.value,
    (id) => api!.getTeamfightOverviewMatch(id)
  )
  const loading = computed(() => supported.value && ids.value.some((id) => !entries.value.has(id)))
  return { entries, supported, loading }
}
