import {
  type MemberAnalysisCurrentRankRefreshRequest,
  MemberAnalysisCurrentRankRefreshRequestSchema,
  type MemberAnalysisCurrentRankRefreshResult,
  type MemberAnalysisPublishedMemberIdentitiesPage,
  type MemberAnalysisPublishedMemberIdentitiesRequest,
  MemberAnalysisPublishedMemberIdentitiesRequestSchema
} from '@shared/shards/member-analysis'
import {
  type MemberAnalysisRankObservationHistoryPage,
  MemberAnalysisRankObservationHistoryPageSchema,
  type MemberAnalysisRankObservationHistoryRequest,
  MemberAnalysisRankObservationHistoryRequestSchema
} from '@shared/shards/member-analysis'
import {
  MEMBER_ANALYSIS_CONTRACT_VERSION,
  MEMBER_ANALYSIS_DATA_VERSION,
  type MemberAnalysisCapabilities,
  type MemberAnalysisCleanupPreview,
  type MemberAnalysisErrorCode,
  type MemberAnalysisFilters,
  type MemberAnalysisJob,
  type MemberAnalysisMatchDetails,
  type MemberAnalysisMatchOverview,
  type MemberAnalysisOverview,
  type MemberAnalysisResult,
  type MemberAnalysisSettings,
  type MemberAnalysisSettingsUpdate,
  type MemberAnalysisStorageStatus
} from '@shared/shards/member-analysis'
import {
  type PatchNotes,
  type PatchNotesRequest,
  PatchNotesRequestSchema
} from '@shared/shards/member-analysis/patch-notes'
import type {
  TeamfightDiagnostics,
  TeamfightOverviewMatch
} from '@shared/shards/member-analysis/teamfight'
import { toJS } from 'mobx'
import { createHash } from 'node:crypto'

import { accountBindingFingerprint } from './account-bindings'
import { CachedMatchStatisticsLoader } from './cached-match-statistics-loader'
import type { MemberAnalysisMainContext } from './context'
import { PatchNotesLoader } from './patch-notes-loader'
import { PublishedIdentitiesLoader } from './published-identities-loader'
import { buildTeamfightDiagnostics, buildTeamfightOverviewMatch } from './teamfight-diagnostics'

const METHODS: MemberAnalysisCapabilities['methods'] = [
  'getCapabilities',
  'getOverview',
  'getMatchDetails',
  'getMatchOverview',
  'getTeamfightDiagnostics',
  'getTeamfightOverviewMatch',
  'getRankObservationHistory',
  'refreshCurrentRanks',
  'cancelCurrentRankRefresh',
  'getPublishedMemberIdentities',
  'getPatchNotes',
  'getSettings',
  'updateSettings',
  'startRefresh',
  'getJob',
  'cancelJob',
  'getStorageStatus',
  'previewCleanup',
  'confirmCleanup'
]

export class MemberAnalysisController {
  private readonly _patchNotes: PatchNotesLoader
  private readonly _publishedIdentities: PublishedIdentitiesLoader
  private readonly _cachedStatistics: CachedMatchStatisticsLoader
  constructor(private readonly _context: MemberAnalysisMainContext) {
    this._cachedStatistics = new CachedMatchStatisticsLoader(_context.repository)
    this._patchNotes = new PatchNotesLoader(_context.repository.dataRoot)
    this._publishedIdentities = new PublishedIdentitiesLoader(
      _context.repository,
      () => {
        if (!_context.settings.enabled || !_context.runtime.initialized)
          throw new Error('Stale published identities request')
        return _context.settings.configuredMembers
      },
      undefined,
      _context.currentProfileIcons
    )
  }

  async dispose() {
    this._cachedStatistics.dispose()
    this._patchNotes.dispose()
    await this._context.currentRankRefresh?.dispose()
    this._context.currentProfileIcons?.dispose()
    await this._publishedIdentities.dispose()
  }

  async getPatchNotes(request: PatchNotesRequest): Promise<MemberAnalysisResult<PatchNotes>> {
    // Public patch notes remain available independently of member-analysis settings.
    const parsed = PatchNotesRequestSchema.safeParse(request)
    if (!parsed.success) return this._failure('INVALID_ARGUMENT', 'Invalid patch selection', false)
    try {
      const value = await this._patchNotes.read(
        parsed.data.patch,
        parsed.data.refresh,
        parsed.data.latest,
        parsed.data.cacheOnly
      )
      return this._success(value)
    } catch {
      return this._failure('INTERNAL_ERROR', 'Official patch notes could not be read', true)
    }
  }

  getCapabilities(): MemberAnalysisResult<MemberAnalysisCapabilities> {
    return this._success({
      contractVersion: MEMBER_ANALYSIS_CONTRACT_VERSION,
      dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
      featureEnabled: this._context.settings.enabled,
      workerAvailable: this._context.pipeline.workerAvailable,
      methods: METHODS
    })
  }

  getSettings(): MemberAnalysisResult<MemberAnalysisSettings> {
    if (!this._context.runtime.initialized) {
      return this._failure('NOT_INITIALIZED', 'Member analysis is not initialized', true)
    }
    return this._success(this._settings())
  }

  async refreshCurrentRanks(
    input: MemberAnalysisCurrentRankRefreshRequest
  ): Promise<MemberAnalysisResult<MemberAnalysisCurrentRankRefreshResult>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    const parsed = MemberAnalysisCurrentRankRefreshRequestSchema.safeParse(input)
    if (!parsed.success)
      return this._failure('INVALID_ARGUMENT', 'Invalid current rank refresh request', false)
    const job = this._context.pipeline.get()
    if (job && !['completed', 'failed', 'cancelled'].includes(job.status))
      return this._failure(
        'JOB_ALREADY_RUNNING',
        'Wait for the analysis refresh before updating current ranks',
        true
      )
    if (!this._context.currentRankRefresh)
      return this._failure('INTERNAL_ERROR', 'Current rank collection is unavailable', true)
    return this._context.currentRankRefresh.start(parsed.data.requestId)
  }

  cancelCurrentRankRefresh(
    input: MemberAnalysisCurrentRankRefreshRequest
  ): MemberAnalysisResult<{ cancelled: boolean }> {
    const parsed = MemberAnalysisCurrentRankRefreshRequestSchema.safeParse(input)
    if (!parsed.success)
      return this._failure('INVALID_ARGUMENT', 'Invalid current rank cancellation request', false)
    return this._success({
      cancelled: this._context.currentRankRefresh?.cancel(parsed.data.requestId) ?? false
    })
  }

  async getMatchOverview(
    gameId: number
  ): Promise<MemberAnalysisResult<MemberAnalysisMatchOverview | null>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      return this._success(this._context.repository.readMatchOverview(gameId))
    } catch {
      return this._failure('INTERNAL_ERROR', 'Cached match overview could not be read', true)
    }
  }

  async getMatchDetails(
    gameId: number
  ): Promise<MemberAnalysisResult<MemberAnalysisMatchDetails | null>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      return this._success(this._context.repository.readMatchDetails(gameId))
    } catch {
      return this._failure('INTERNAL_ERROR', 'Cached match details could not be read', true)
    }
  }

  async getTeamfightDiagnostics(
    gameId: number
  ): Promise<MemberAnalysisResult<TeamfightDiagnostics>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      return this._success(
        buildTeamfightDiagnostics(this._context.repository.readMatchDetails(gameId))
      )
    } catch {
      return this._failure('INTERNAL_ERROR', 'Cached teamfight timeline could not be read', true)
    }
  }

  async getTeamfightOverviewMatch(
    gameId: number
  ): Promise<MemberAnalysisResult<TeamfightOverviewMatch>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      return this._success(
        buildTeamfightOverviewMatch(
          this._context.repository.readMatchDetails(gameId, { includeParticipantRanks: false })
        )
      )
    } catch {
      return this._failure('INTERNAL_ERROR', 'Cached teamfight timeline could not be read', true)
    }
  }

  async getPublishedMemberIdentities(
    input: MemberAnalysisPublishedMemberIdentitiesRequest
  ): Promise<MemberAnalysisResult<MemberAnalysisPublishedMemberIdentitiesPage>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    const parsed = MemberAnalysisPublishedMemberIdentitiesRequestSchema.safeParse(input)
    if (!parsed.success)
      return this._failure('INVALID_ARGUMENT', 'Invalid published identities request', false)
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      return this._success(await this._publishedIdentities.read(parsed.data))
    } catch (error) {
      if (
        error instanceof Error &&
        ['Invalid published identities request', 'Stale published identities request'].includes(
          error.message
        )
      )
        return this._failure(
          'INVALID_ARGUMENT',
          'Published identity snapshot changed; reload analysis',
          true
        )
      return this._failure('INTERNAL_ERROR', 'Published member identities could not be read', true)
    }
  }

  async getRankObservationHistory(
    input: MemberAnalysisRankObservationHistoryRequest
  ): Promise<MemberAnalysisResult<MemberAnalysisRankObservationHistoryPage>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    const parsed = MemberAnalysisRankObservationHistoryRequestSchema.safeParse(input)
    if (!parsed.success)
      return this._failure('INVALID_ARGUMENT', 'Invalid rank history request', false)
    const request = parsed.data
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      const members = this._context.settings.configuredMembers
      const member = members[request.memberSlot - 1]
      const accountIndex = request.accountIndex ?? 0
      const account = accountIndex ? member?.alternateAccounts?.[accountIndex - 1] : member
      if (!member || !account)
        return this._failure('INVALID_ARGUMENT', 'Configured account is unavailable', false)
      const resolved = this._context.repository.resolveConfiguredMember(
        member.serverId,
        account.gameName,
        account.tagLine
      )
      const base = {
        memberSlot: request.memberSlot,
        ...(request.accountIndex !== undefined ? { accountIndex } : {}),
        identityKey: resolved
          ? createHash('sha256')
              .update(JSON.stringify([member.serverId.toUpperCase(), resolved.puuid]))
              .digest('hex')
          : null,
        serverId: member.serverId,
        queue: request.queue,
        source: 'SGP leagues-ledge query-time observations' as const,
        coverage: 'successful-query-observations-only' as const
      }
      if (!resolved) {
        if (request.cursor !== null)
          return this._failure('INVALID_ARGUMENT', 'Rank history cursor is unavailable', false)
        return this._success(
          MemberAnalysisRankObservationHistoryPageSchema.parse({
            ...base,
            status: 'identity-unresolved',
            identityResolvedAt: null,
            points: [],
            pagination: { nextCursor: null }
          })
        )
      }
      const scope = createHash('sha256')
        .update(
          JSON.stringify({
            members,
            memberSlot: request.memberSlot,
            accountIndex
          })
        )
        .digest('hex')
      const page = this._context.repository.opponentRanks.readPlayerHistoryPage(
        member.serverId,
        resolved.puuid,
        request.queue,
        request.pageSize,
        request.cursor,
        scope
      )
      return this._success(
        MemberAnalysisRankObservationHistoryPageSchema.parse({
          ...base,
          status: 'available',
          identityResolvedAt: resolved.resolvedAt,
          ...page
        })
      )
    } catch (error) {
      if (error instanceof Error && error.message === 'Invalid rank history cursor')
        return this._failure('INVALID_ARGUMENT', 'Rank history cursor is unavailable', false)
      return this._failure('INTERNAL_ERROR', 'Rank observation history could not be read', true)
    }
  }

  async updateSettings(
    settings: MemberAnalysisSettingsUpdate
  ): Promise<MemberAnalysisResult<MemberAnalysisSettings>> {
    if (!this._context.runtime.initialized) {
      return this._failure('NOT_INITIALIZED', 'Member analysis is not initialized', true)
    }
    const job = this._context.pipeline.get()
    if (job && !['completed', 'failed', 'cancelled'].includes(job.status)) {
      if (settings.enabled === false) this._context.pipeline.cancel(job.jobId)
      else
        return this._failure(
          'JOB_ALREADY_RUNNING',
          'Cancel the refresh before changing settings',
          false
        )
    }
    if (settings.enabled !== undefined)
      await this._context.settingService.set('enabled', settings.enabled)
    if (settings.members !== undefined) {
      await this._context.settingService.set(
        'members',
        settings.members.map(({ serverId, gameName, tagLine }) => ({ serverId, gameName, tagLine }))
      )
      const bindings = settings.members.filter((member) => member.alternateAccounts?.length)
      if (bindings.length || this._context.settings.memberAccountBindings.length)
        await this._context.settingService.set('memberAccountBindings', bindings)
    }
    if (settings.historyDepth !== undefined)
      await this._context.settingService.set('historyDepth', settings.historyDepth)
    if (settings.scanLimitPerMember !== undefined)
      await this._context.settingService.set('scanLimitPerMember', settings.scanLimitPerMember)
    if (settings.historyTag !== undefined)
      await this._context.settingService.set('historyTag', settings.historyTag)
    if (settings.storageLimitGiB !== undefined)
      await this._context.settingService.set('storageLimitGiB', settings.storageLimitGiB)
    if (settings.opggEnabled !== undefined)
      await this._context.settingService.set('opggEnabled', settings.opggEnabled)
    if (settings.experimentalPredictionEnabled !== undefined)
      await this._context.settingService.set(
        'experimentalPredictionEnabled',
        settings.experimentalPredictionEnabled
      )
    if (settings.experimentalLpTrendEnabled !== undefined)
      await this._context.settingService.set(
        'experimentalLpTrendEnabled',
        settings.experimentalLpTrendEnabled
      )
    if (settings.experimentalVersionTrendEnabled !== undefined)
      await this._context.settingService.set(
        'experimentalVersionTrendEnabled',
        settings.experimentalVersionTrendEnabled
      )
    return this._success(this._settings())
  }

  async getOverview(request?: {
    publicationToken?: string
    filters?: MemberAnalysisFilters
    pagination?: { cursor: string | null; pageSize: number }
  }): Promise<MemberAnalysisResult<MemberAnalysisOverview>> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable

    let snapshot
    try {
      await this._context.repository.waitForPublication()
      const unavailableAfterWait = this._requireEnabled()
      if (unavailableAfterWait) return unavailableAfterWait
      snapshot = this._context.repository.readGames({
        filters: request?.filters,
        cursor: request?.pagination?.cursor,
        pageSize: request?.pagination?.pageSize
      })
    } catch (error) {
      if (error instanceof Error && error.message === 'invalid member analysis cursor')
        return this._failure('INVALID_ARGUMENT', 'Invalid overview cursor', false)
      return this._failure('INTERNAL_ERROR', 'Stored member analysis data failed validation', true)
    }
    if (request?.publicationToken && request.publicationToken !== snapshot.publicationToken)
      return this._failure('INVALID_ARGUMENT', 'Published analysis changed; reload analysis', true)
    if (snapshot.publicationToken && snapshot.games.length) {
      try {
        snapshot.games = await this._cachedStatistics.enrich(
          snapshot.games,
          snapshot.publicationToken
        )
      } catch {
        // Optional cache enrichment never hides otherwise readable statistics.
        if (
          this._requireEnabled() ||
          this._context.repository.publicationToken() !== snapshot.publicationToken
        )
          return this._failure(
            'INVALID_ARGUMENT',
            'Published analysis changed; reload analysis',
            true
          )
      }
      try {
        snapshot.games = await this._publishedIdentities.enrichProfiles(
          snapshot.games,
          snapshot.publicationToken,
          snapshot.collectionAudit?.accountBindingFingerprint
        )
      } catch (error) {
        // Never return a page after its publication/lifecycle has changed.
        if (
          (error instanceof Error && error.message === 'Stale published identities request') ||
          this._requireEnabled() ||
          this._context.repository.publicationToken() !== snapshot.publicationToken
        )
          return this._failure(
            'INVALID_ARGUMENT',
            'Published analysis changed; reload analysis',
            true
          )
        // Avatar metadata is optional; its local read failure must not hide statistics.
        snapshot.games = snapshot.games.map((game) => ({
          ...game,
          players: game.players.map((player) => ({
            ...player,
            profileIdentity: null,
            profileIconId: null
          }))
        }))
      }
    }
    const bindingFingerprint = snapshot.collectionAudit?.accountBindingFingerprint
    let alternateProfileIcons: MemberAnalysisOverview['alternateProfileIcons']
    if (!request?.pagination?.cursor && snapshot.publicationToken && bindingFingerprint) {
      try {
        alternateProfileIcons = await this._publishedIdentities.readAlternateProfileIcons(
          snapshot.publicationToken,
          bindingFingerprint
        )
      } catch {
        // Optional live profile lookup must not hide otherwise readable statistics.
        if (
          this._requireEnabled() ||
          this._context.repository.publicationToken() !== snapshot.publicationToken
        )
          return this._failure(
            'INVALID_ARGUMENT',
            'Published analysis changed; reload analysis',
            true
          )
      }
    }
    const accountBindingsOutdated =
      snapshot.generatedAt &&
      bindingFingerprint !== accountBindingFingerprint(this._context.settings.configuredMembers)
    return this._success({
      contractVersion: MEMBER_ANALYSIS_CONTRACT_VERSION,
      dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
      firstRun: snapshot.total === 0,
      publicationToken: snapshot.publicationToken ?? null,
      generatedAt: snapshot.generatedAt,
      source: snapshot.source,
      gameCount: snapshot.total,
      playerCount: snapshot.playerCount,
      collectionAudit: snapshot.collectionAudit,
      ...(accountBindingsOutdated ? { accountBindingsOutdated: true } : {}),
      ...(!accountBindingsOutdated && alternateProfileIcons?.length
        ? { alternateProfileIcons }
        : {}),
      games: snapshot.games,
      pagination: { nextCursor: snapshot.nextCursor }
    })
  }

  startRefresh(): MemberAnalysisResult<MemberAnalysisJob> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    if (!this._context.pipeline.workerAvailable) {
      return this._failure('WORKER_UNAVAILABLE', 'The member analysis worker is unavailable', true)
    }
    if (this._context.settings.members.length < 5) {
      return this._failure('INVALID_ARGUMENT', 'At least five members must be configured', false)
    }
    // Without the client every Riot ID lookup fails; refuse before marking members unresolved.
    if (this._context.clientReady && !this._context.clientReady()) {
      return this._failure(
        'CLIENT_UNAVAILABLE',
        'Start and sign in to the League client before refreshing',
        true
      )
    }
    try {
      // The complete analysis has priority over the lightweight current-rank action.
      this._context.currentRankRefresh?.cancel()
      return this._success(this._context.pipeline.start())
    } catch (error) {
      return this._failure(
        'JOB_ALREADY_RUNNING',
        error instanceof Error ? error.message : 'A refresh job is already running',
        false
      )
    }
  }

  getJob(jobId?: string): MemberAnalysisResult<MemberAnalysisJob> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    const job = this._context.pipeline.get(jobId)
    return job
      ? this._success(job)
      : this._failure('JOB_NOT_FOUND', 'No member analysis job exists', false)
  }

  cancelJob(jobId?: string): MemberAnalysisResult<MemberAnalysisJob> {
    const unavailable = this._requireEnabled()
    if (unavailable) return unavailable
    const job = this._context.pipeline.cancel(jobId)
    return job
      ? this._success(job)
      : this._failure('JOB_NOT_FOUND', 'No member analysis job exists', false)
  }

  async getStorageStatus(): Promise<MemberAnalysisResult<MemberAnalysisStorageStatus>> {
    if (!this._context.runtime.initialized)
      return this._failure('NOT_INITIALIZED', 'Member analysis is not initialized', true)
    return this._success(
      await this._context.repository.storageStatusAsync(this._context.settings.storageLimitGiB)
    )
  }

  previewCleanup(): MemberAnalysisResult<MemberAnalysisCleanupPreview> {
    if (!this._context.runtime.initialized)
      return this._failure('NOT_INITIALIZED', 'Member analysis is not initialized', true)
    return this._success(
      this._context.repository.previewCleanup(this._context.settings.storageLimitGiB)
    )
  }

  confirmCleanup(previewId: string): MemberAnalysisResult<MemberAnalysisStorageStatus> {
    if (!this._context.runtime.initialized)
      return this._failure('NOT_INITIALIZED', 'Member analysis is not initialized', true)
    const job = this._context.pipeline.get()
    if (job && !['completed', 'failed', 'cancelled'].includes(job.status))
      return this._failure('JOB_ALREADY_RUNNING', 'Wait for the refresh before cleanup', true)
    try {
      return this._success(
        this._context.repository.confirmCleanup(previewId, this._context.settings.storageLimitGiB)
      )
    } catch {
      return this._failure(
        'INVALID_ARGUMENT',
        'Cleanup preview is stale or cleanup is already running',
        false
      )
    }
  }

  private _requireEnabled(): MemberAnalysisResult<never> | null {
    if (!this._context.runtime.initialized) {
      return this._failure('NOT_INITIALIZED', 'Member analysis is not initialized', true)
    }
    if (!this._context.settings.enabled) {
      return this._failure('FEATURE_DISABLED', 'Member analysis is disabled', false)
    }
    return null
  }

  private _success<T>(value: T): MemberAnalysisResult<T> {
    return { ok: true, value }
  }

  private _settings(): MemberAnalysisSettings {
    return {
      enabled: this._context.settings.enabled,
      members: toJS(this._context.settings.configuredMembers),
      historyDepth: this._context.settings.historyDepth,
      scanLimitPerMember: this._context.settings.scanLimitPerMember,
      historyTag: this._context.settings.historyTag,
      storageLimitGiB: this._context.settings.storageLimitGiB,
      opggEnabled: this._context.settings.opggEnabled,
      experimentalPredictionEnabled: this._context.settings.experimentalPredictionEnabled,
      experimentalLpTrendEnabled: this._context.settings.experimentalLpTrendEnabled,
      experimentalVersionTrendEnabled: this._context.settings.experimentalVersionTrendEnabled
    }
  }

  private _failure(
    code: MemberAnalysisErrorCode,
    message: string,
    retryable: boolean
  ): MemberAnalysisResult<never> {
    return { ok: false, error: { code, message, retryable } }
  }
}
