import {
  MEMBER_ANALYSIS_DEFAULT_HISTORY_TAG,
  type MemberAnalysisMember,
  MemberAnalysisSettingsSchema
} from '@shared/shards/member-analysis'
import { makeAutoObservable } from 'mobx'

export class MemberAnalysisSettingsState {
  enabled = false
  members: MemberAnalysisMember[] = []
  memberAccountBindings: MemberAnalysisMember[] = []
  historyDepth: 20 | 50 | 100 | 200 | 500 | 1000 | 'all' = 100
  scanLimitPerMember = 2000
  historyTag = MEMBER_ANALYSIS_DEFAULT_HISTORY_TAG
  storageLimitGiB = 10
  opggEnabled = false
  experimentalPredictionEnabled = false
  experimentalLpTrendEnabled = false
  experimentalVersionTrendEnabled = false

  get configuredMembers(): MemberAnalysisMember[] {
    if (!this.memberAccountBindings.length) return this.members
    const key = ({ serverId, gameName, tagLine }: MemberAnalysisMember) =>
      JSON.stringify([serverId, gameName.toLowerCase(), tagLine.toLowerCase()])
    const bindings = new Map(
      this.memberAccountBindings.map((member) => [key(member), member.alternateAccounts])
    )
    const merged = this.members.map((member) => {
      const alternateAccounts = bindings.get(key(member))
      return alternateAccounts?.length ? { ...member, alternateAccounts } : member
    })
    const valid = MemberAnalysisSettingsSchema.shape.members.safeParse(merged)
    return valid.success ? valid.data : this.members
  }

  constructor() {
    makeAutoObservable(this)
  }
}

export class MemberAnalysisRuntimeState {
  initialized = false
  degradedReason: string | null = null

  constructor() {
    makeAutoObservable(this)
  }

  setInitialized() {
    this.initialized = true
    this.degradedReason = null
  }

  setDegraded(reason: string) {
    this.initialized = false
    this.degradedReason = reason
  }
}
