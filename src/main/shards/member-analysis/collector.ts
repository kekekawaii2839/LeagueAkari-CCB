import type { RiotClientMain } from '@main/shards/riot-client'
import type { SgpMain } from '@main/shards/sgp'
import { EMPTY_PUUID } from '@shared/constants/common'
import type {
  MemberAnalysisCollectionAudit,
  MemberAnalysisMember
} from '@shared/shards/member-analysis'
import { isAxiosError } from 'axios'
import { setTimeout as delay, setImmediate as yieldToEventLoop } from 'node:timers/promises'

import { accountBindingFingerprint } from './account-bindings'
import { OpponentRankLoader, type RankGameTarget } from './opponent-ranks/loader'
import type { GameRankSnapshot } from './opponent-ranks/repository'
import type { AnalysisManifestItem, CatalogItem, MemberAnalysisRepository } from './repository'

export type MemberTarget = { serverId: string; gameName: string; tagLine: string }

export type CollectionOptions = {
  members: MemberAnalysisMember[]
  historyDepth: number | 'all'
  includePartialTeams?: boolean
  scanLimitPerMember?: number
  historyTag: string
  signal: AbortSignal
  onProgress: (processed: number, total: number, message: string) => void
}

export type CollectionResult = {
  rankSnapshots: GameRankSnapshot[]
  items: AnalysisManifestItem[]
  changed: CatalogItem[]
  skipped: number
  memberErrors: number
  audit: MemberAnalysisCollectionAudit
}

type RankedGameTarget = RankGameTarget & { memberCount: number }
type RawCollectionResult = Omit<CollectionResult, 'rankSnapshots'> & {
  rankTargets: RankedGameTarget[]
}

type ResolvedMember = {
  member: number
  target: MemberTarget
  primaryName: string
  accountRiotId?: string
  puuid: string
}
type HistoryScan = ResolvedMember & {
  games: any[]
  gameIds: Set<string>
  feedGameIds: Set<string>
  pages: number
  nextIndex: number
  stopReason: 'source-exhausted' | 'safety-limit' | null
}

const HISTORY_PAGE_SIZE = 100
const MAX_HISTORY_GAMES = 5_000
const MAX_HISTORY_REQUESTS = 250
const HISTORY_CONCURRENCY = 3
const DETAILS_CONCURRENCY = 3

export class MemberAnalysisCollector {
  constructor(
    private readonly _riotClient: RiotClientMain,
    private readonly _sgp: SgpMain,
    private readonly _repository: MemberAnalysisRepository
  ) {}

  async collect(options: CollectionOptions): Promise<CollectionResult> {
    const { rankTargets, ...raw } = await this.collectRaw(options)
    const rankSnapshots = await this.loadRanks(rankTargets, options.signal, options.onProgress)
    return { ...raw, rankSnapshots }
  }

  async collectRaw(options: CollectionOptions): Promise<RawCollectionResult> {
    const { resolved, memberScans } = await this._resolveMembers(options)
    const memberErrors = memberScans.filter((scan) => scan.status !== 'RESOLVED').length
    const bindingFingerprint = accountBindingFingerprint(options.members)
    if (
      memberErrors === 0 &&
      new Set(resolved.map((member) => JSON.stringify([member.target.serverId, member.puuid])))
        .size !== resolved.length
    ) {
      throw new Error('configured members must resolve to distinct identities')
    }
    const automaticScanLimit =
      options.historyDepth === 'all'
        ? MAX_HISTORY_GAMES
        : Math.max(1_000, options.historyDepth * 20)
    const scanLimitPerMember = Math.min(
      MAX_HISTORY_GAMES,
      Math.max(100, options.scanLimitPerMember ?? automaticScanLimit)
    )
    const histories: HistoryScan[] = resolved.map((member) => ({
      ...member,
      games: [],
      gameIds: new Set(),
      feedGameIds: new Set(),
      pages: 0,
      nextIndex: 0,
      stopReason: null
    }))

    let collectionStopReason: MemberAnalysisCollectionAudit['collectionStopReason'] = 'safety-limit'
    if (memberErrors === 0) {
      collectionStopReason = await this._scanHistories(histories, options, scanLimitPerMember)
    }

    if (memberErrors === 0) {
      for (const scan of memberScans) {
        const feeds = histories.filter((history) => history.member === scan.member)
        scan.historyGames = new Set(feeds.flatMap((history) => [...history.gameIds])).size
        scan.pages = feeds.reduce((total, history) => total + history.pages, 0)
        scan.stopReason = feeds.every((feed) => feed.stopReason === 'source-exhausted')
          ? 'source-exhausted'
          : feeds.some((feed) => feed.stopReason === 'safety-limit')
            ? 'safety-limit'
            : collectionStopReason
      }
    }

    const classified = this._classify(
      histories,
      resolved,
      options.historyTag,
      options.includePartialTeams
    )
    const eligible = classified.roleEligible.sort(
      (left, right) => this._recency(right.summary) - this._recency(left.summary)
    )
    // Retain the latest N of each cumulative scope, without letting newer
    // partial-team games displace the exact-five history.
    const selected =
      options.historyDepth === 'all'
        ? eligible
        : (() => {
            const depth = options.historyDepth
            const scopes = options.includePartialTeams ? [5, 4, 3] : [5]
            const retained = new Set(
              scopes.flatMap((min) =>
                eligible.filter((game) => game.memberCount >= min).slice(0, depth)
              )
            )
            return eligible.filter((game) => retained.has(game))
          })()
    const items = new Array<AnalysisManifestItem>(selected.length)
    const changed = new Array<CatalogItem | undefined>(selected.length)
    const pendingDetails: (() => Promise<void>)[] = []
    const detailsController = new AbortController()
    const detailsSignal = AbortSignal.any([options.signal, detailsController.signal])
    const rankTargets: RankedGameTarget[] = []
    const targetsByServer = new Map<string, Map<string, ResolvedMember>>()
    for (const member of resolved) {
      const { serverId } = member.target
      let targets = targetsByServer.get(serverId)
      if (!targets) targetsByServer.set(serverId, (targets = new Map()))
      targets.set(member.puuid, member)
    }
    let cacheHits = 0
    let processed = 0
    const itemCompleted = () => options.onProgress(++processed, selected.length, 'loading-details')
    for (const [index, { serverId, summary, teamId, memberCount }] of selected.entries()) {
      this._throwIfCancelled(options.signal)
      const gameId = summary.json.gameId as number
      const targets = targetsByServer.get(serverId)
      if (Number(summary.json.gameDuration) >= 900) {
        const normalizeRole = (value: unknown): RankGameTarget['opponents'][number]['role'] => {
          const role = String(value ?? '').toUpperCase()
          if (role === 'MID') return 'MIDDLE'
          if (role === 'SUPPORT') return 'UTILITY'
          return ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'].includes(role)
            ? (role as NonNullable<RankGameTarget['opponents'][number]['role']>)
            : null
        }
        rankTargets.push({
          memberCount,
          serverId,
          gameId,
          participants: (() => {
            const players = summary.json.participants ?? []
            if (
              players.length !== 10 ||
              players.some(
                (p: any) =>
                  typeof p.puuid !== 'string' ||
                  !p.puuid ||
                  p.puuid === EMPTY_PUUID ||
                  p.puuid.length > 256 ||
                  p.puuid.trim() !== p.puuid ||
                  ![100, 200].includes(p.teamId)
              ) ||
              new Set(players.map((p: any) => p.puuid)).size !== 10 ||
              players.filter((p: any) => p.teamId === 100).length !== 5 ||
              players.filter((p: any) => p.teamId === 200).length !== 5
            )
              return []
            return players.map((p: any) => ({
              puuid: p.puuid,
              role: normalizeRole(p.teamPosition ?? p.individualPosition ?? p.lane),
              champion:
                typeof p.championName === 'string' &&
                p.championName.length > 0 &&
                p.championName.length <= 64
                  ? p.championName
                  : null
            }))
          })(),
          opponents: (summary.json.participants ?? [])
            .filter((participant: any) => Number(participant.teamId) !== teamId)
            .map((participant: any) => ({
              puuid:
                typeof participant.puuid === 'string' && participant.puuid
                  ? participant.puuid
                  : null,
              role: normalizeRole(
                participant.teamPosition ?? participant.individualPosition ?? participant.lane
              ),
              champion:
                typeof participant.championName === 'string' &&
                participant.championName.length > 0 &&
                participant.championName.length <= 64
                  ? participant.championName
                  : null
            }))
        })
      }
      const checksum = this._repository.checksum(summary)
      if (this._repository.knownChecksum(serverId, gameId) === checksum) {
        const item = this._repository.catalogItem(serverId, gameId)
        if (!item) throw new Error('catalog watermark exists without a catalog item')
        const { normalizedSummary, attribution } = this._normalizeSummary(summary, teamId, targets)
        this._repository.updateRawSummary(item, normalizedSummary)
        items[index] = { ...item, ...attribution }
        cacheHits += 1
        itemCompleted()
        // Warm collection must remain interruptible between complete writes.
        await yieldToEventLoop(undefined, { signal: options.signal })
      } else {
        pendingDetails.push(async () => {
          const { normalizedSummary, attribution } = this._normalizeSummary(
            summary,
            teamId,
            targets
          )
          const details = await this._sgp.api.matchHistoryQuery.getGameDetailsByGameId(gameId, {
            __sgpServerId: serverId,
            signal: detailsSignal
          })
          detailsSignal.throwIfAborted()
          const item = this._repository.storeRaw(
            serverId,
            gameId,
            summary.json.queueId,
            checksum,
            normalizedSummary,
            details.data
          )
          changed[index] = item
          items[index] = { ...item, ...attribution }
          itemCompleted()
        })
        // No fetch is in flight yet while building the bounded queue.
        if (index % 16 === 15) await yieldToEventLoop(undefined, { signal: options.signal })
      }
    }

    const detailTasks = pendingDetails.values()
    const detailResults = await Promise.allSettled(
      Array.from({ length: Math.min(DETAILS_CONCURRENCY, pendingDetails.length) }, async () => {
        try {
          for (const fetchDetails of detailTasks) {
            detailsSignal.throwIfAborted()
            await fetchDetails()
            await yieldToEventLoop(undefined, { signal: detailsSignal })
          }
        } catch (error) {
          detailsController.abort(error)
          throw error
        }
      })
    )
    this._throwIfCancelled(options.signal)
    if (detailResults.some((result) => result.status === 'rejected'))
      throw detailsController.signal.reason
    const fetched = changed.filter((item): item is CatalogItem => item !== undefined)

    const audit: MemberAnalysisCollectionAudit = {
      requestedMembers: options.members.length,
      resolvedMembers: options.members.length - memberErrors,
      memberScans,
      targetHistoryDepth: options.historyDepth,
      scanLimitPerMember,
      collectionStopReason,
      sourceUnion: classified.sourceUnion,
      sourceIntersection: classified.sourceIntersection,
      fivePresent: classified.fivePresent,
      ...(bindingFingerprint
        ? {
            accountBindingFingerprint: bindingFingerprint,
            accountConflicts: classified.accountConflicts
          }
        : {}),
      fiveSameTeam: classified.fiveSameTeam,
      ...(options.includePartialTeams ? { sameTeamScopeVersion: 1 as const } : {}),
      mapEligible: classified.mapEligible,
      queueEligible: classified.queueEligible,
      roleEligible: classified.roleEligible.length,
      targetSelected: selected.length,
      detailSucceeded: items.length,
      detailFetched: fetched.length,
      cacheHits,
      rawCatalog: items.length,
      workerReceived: 0,
      stagingGames: 0,
      publishedGames: 0
    }
    return {
      rankTargets,
      items,
      changed: fetched,
      skipped: classified.sourceUnion - selected.length,
      memberErrors,
      audit
    }
  }

  private _normalizeSummary(
    summary: any,
    teamId: number,
    targets: Map<string, ResolvedMember> | undefined
  ) {
    const normalizedSummary = structuredClone(summary)
    const accountAliases: Record<string, string> = {}
    for (const participant of normalizedSummary.json.participants ?? []) {
      const target = targets?.get(participant.puuid)
      participant._target = Number(participant.teamId) === teamId && Boolean(target)
      if (target && participant._target) {
        participant._targetName = target.primaryName
        if (target.accountRiotId) {
          const id = participant.participantId
          if (!Number.isInteger(id) || id < 1 || id > 10)
            throw new Error('alternate participant slot unavailable')
          accountAliases[id] = target.accountRiotId
        }
      }
    }
    return {
      normalizedSummary,
      attribution: Object.keys(accountAliases).length ? { accountAliases } : {}
    }
  }

  loadRanks(
    targets: RankedGameTarget[],
    signal: AbortSignal,
    onProgress: CollectionOptions['onProgress']
  ) {
    // The loader works from the end of the list within each coverage tier.
    return new OpponentRankLoader(this._sgp, this._repository.opponentRanks).load(
      [...targets].sort((a, b) => a.memberCount - b.memberCount),
      signal,
      onProgress
    )
  }

  private async _resolveMembers(options: CollectionOptions) {
    const resolved: ResolvedMember[] = []
    const memberScans: MemberAnalysisCollectionAudit['memberScans'] = []
    for (const [index, member] of options.members.entries()) {
      const primaryName = `${member.gameName}#${member.tagLine}`
      let status: 'RESOLVED' | 'IDENTITY_LOOKUP_FAILED' = 'RESOLVED'
      for (const [accountIndex, account] of [
        member,
        ...(member.alternateAccounts ?? [])
      ].entries()) {
        this._throwIfCancelled(options.signal)
        const target = {
          serverId: member.serverId,
          gameName: account.gameName,
          tagLine: account.tagLine
        }
        try {
          const aliases = await this._riotClient.api.playerAccount.getPlayerAccountAlias(
            target.gameName,
            target.tagLine,
            { signal: options.signal }
          )
          const match = aliases.data.find(
            (alias) =>
              alias.alias.game_name.trim().toLocaleLowerCase() ===
                target.gameName.trim().toLocaleLowerCase() &&
              alias.alias.tag_line.trim().toLocaleLowerCase() ===
                target.tagLine.trim().toLocaleLowerCase()
          )
          if (!match?.puuid || match.puuid === EMPTY_PUUID) throw new Error('identity not found')
          resolved.push({
            member: index + 1,
            target,
            primaryName,
            accountRiotId: accountIndex ? `${target.gameName}#${target.tagLine}` : undefined,
            puuid: match.puuid
          })
          this._repository.recordMember(
            target.serverId,
            target.gameName,
            target.tagLine,
            match.puuid,
            null
          )
        } catch (error) {
          if (options.signal.aborted) throw error
          status = 'IDENTITY_LOOKUP_FAILED'
          this._repository.recordMember(
            target.serverId,
            target.gameName,
            target.tagLine,
            null,
            'IDENTITY_LOOKUP_FAILED'
          )
        }
      }
      memberScans.push({
        member: index + 1,
        status,
        historyGames: 0,
        pages: 0,
        stopReason: 'not-started'
      })
    }
    return { resolved, memberScans }
  }

  private async _scanHistories(
    histories: HistoryScan[],
    options: CollectionOptions,
    scanLimitPerMember: number
  ): Promise<MemberAnalysisCollectionAudit['collectionStopReason']> {
    for (let request = 0; request < MAX_HISTORY_REQUESTS; request += 1) {
      this._throwIfCancelled(options.signal)
      for (let offset = 0; offset < histories.length; offset += HISTORY_CONCURRENCY) {
        this._throwIfCancelled(options.signal)
        await Promise.all(
          histories.slice(offset, offset + HISTORY_CONCURRENCY).map(async (history) => {
            if (history.stopReason) return
            const remaining = scanLimitPerMember - history.gameIds.size
            if (remaining <= 0) {
              history.stopReason = 'safety-limit'
              return
            }
            const response = await this._retryHistoryRead(
              () =>
                this._sgp.api.matchHistoryQuery.getMatchHistorySummaryByPlayerPuuid(history.puuid, {
                  __sgpServerId: history.target.serverId,
                  startIndex: history.nextIndex,
                  count: Math.min(HISTORY_PAGE_SIZE, remaining),
                  tag: options.historyTag,
                  tagsQueryType: 'AND' as const,
                  signal: options.signal
                }),
              options.signal
            )
            const rawGames = response.data.games
            const games = rawGames.filter((game) => game?.json)
            history.pages += 1
            if (rawGames.length === 0) {
              history.stopReason = 'source-exhausted'
              return
            }
            const unseenInFeed = games.filter(
              (game) => !history.feedGameIds.has(`${history.target.serverId}:${game.json.gameId}`)
            )
            if (games.length > 0 && unseenInFeed.length === 0) {
              throw new Error(
                `history pagination repeated a page for anonymous member ${history.member}`
              )
            }
            history.nextIndex += rawGames.length
            for (const game of unseenInFeed) {
              const key = `${history.target.serverId}:${game.json.gameId}`
              history.feedGameIds.add(key)
              if (history.gameIds.has(key)) continue
              history.gameIds.add(key)
              history.games.push(game)
            }
            if (history.gameIds.size >= scanLimitPerMember) history.stopReason = 'safety-limit'
          })
        )
      }
      options.onProgress(
        histories.reduce((total, history) => total + history.gameIds.size, 0),
        scanLimitPerMember * histories.length,
        'scanning-history'
      )
      if (options.historyDepth !== 'all') {
        const eligible = this._classify(histories, histories, options.historyTag).roleEligible
        if (eligible.length >= options.historyDepth) {
          if (!options.includePartialTeams && !histories.some((history) => history.accountRiotId))
            return 'target-reached'
          const cutoff = this._recency(
            eligible.sort((a, b) => this._recency(b.summary) - this._recency(a.summary))[
              options.historyDepth - 1
            ].summary
          )
          // Another account feed may still contain a newer eligible game, even
          // when the merged union already contains N matches.
          if (
            histories.every(
              (history) =>
                history.stopReason === 'source-exhausted' ||
                (cutoff > 0 &&
                  history.games.some((game) => {
                    const time = this._recency(game)
                    return time > 0 && time < cutoff
                  }))
            )
          )
            return 'target-reached'
        }
      }
      if (histories.every((history) => history.stopReason)) {
        return histories.some((history) => history.stopReason === 'safety-limit')
          ? 'safety-limit'
          : 'source-exhausted'
      }
    }
    for (const history of histories) history.stopReason ??= 'safety-limit'
    return 'safety-limit'
  }

  private async _retryHistoryRead<T>(read: () => Promise<T>, signal: AbortSignal): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      this._throwIfCancelled(signal)
      try {
        return await read()
      } catch (error) {
        this._throwIfCancelled(signal)
        const retryable =
          isAxiosError(error) &&
          ([429, 500, 502, 503, 504].includes(error.response?.status ?? 0) ||
            ['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED'].includes(error.code ?? ''))
        // Retry the same read-only page, never advance the cursor or convert
        // a failed source into an empty feed. Authentication/validation errors fail immediately.
        if (!retryable || attempt >= 2) throw error
        await delay(500 * 2 ** attempt, undefined, { signal })
      }
    }
  }

  private _classify(
    histories: HistoryScan[],
    resolved: ResolvedMember[],
    historyTag: string,
    includePartialTeams = false
  ) {
    const queueIdMatch = /^q_([1-9][0-9]{0,5})$/.exec(historyTag)
    const selectedQueueId = queueIdMatch ? Number(queueIdMatch[1]) : null
    const candidates = new Map<string, { serverId: string; summary: any }>()
    for (const history of histories)
      for (const summary of history.games)
        candidates.set(`${history.target.serverId}:${summary.json.gameId}`, {
          serverId: history.target.serverId,
          summary
        })
    const byMember = new Map<number, Set<string>>()
    for (const history of histories) {
      const ids = byMember.get(history.member) ?? new Set<string>()
      for (const gameId of history.gameIds) ids.add(gameId)
      byMember.set(history.member, ids)
    }
    const memberFeeds = [...byMember.values()]
    const intersection = memberFeeds.length
      ? [...memberFeeds[0]].filter((gameId) => memberFeeds.every((ids) => ids.has(gameId))).length
      : 0
    let fivePresent = 0
    let accountConflicts = 0
    let fiveSameTeam = 0
    let mapEligible = 0
    let queueEligible = 0
    const roleEligible: { serverId: string; summary: any; teamId: number; memberCount: number }[] =
      []
    const accountsByServer = new Map<string, Map<string, number>>()
    for (const member of resolved) {
      const accounts = accountsByServer.get(member.target.serverId) ?? new Map<string, number>()
      accounts.set(member.puuid, member.member)
      accountsByServer.set(member.target.serverId, accounts)
    }
    for (const candidate of candidates.values()) {
      const accounts = accountsByServer.get(candidate.serverId)!
      const present = new Map<number, string>()
      const teams = new Map<number, Set<number>>()
      let conflict = false
      for (const participant of candidate.summary.json.participants ?? []) {
        const member = accounts.get(participant.puuid)
        if (member === undefined) continue
        if (present.has(member) && present.get(member) !== participant.puuid) conflict = true
        present.set(member, participant.puuid)
        const teamId = Number(participant.teamId)
        if (teamId !== 100 && teamId !== 200) continue
        const team = teams.get(teamId) ?? new Set<number>()
        team.add(member)
        teams.set(teamId, team)
      }
      if (conflict) {
        accountConflicts += 1
        continue
      }
      if (present.size >= 5) fivePresent += 1
      const matches = [...teams.entries()].sort((a, b) => b[1].size - a[1].size)
      const best = matches[0]
      if (!best || best[1].size < (includePartialTeams ? 3 : 5)) continue
      const [teamId, members] = best
      const memberCount = members.size
      // No unambiguous tracked side if both teams have the same qualifying count.
      if (matches[1]?.[1].size === memberCount) continue
      if (memberCount === 5) fiveSameTeam += 1
      if (memberCount < 5) {
        const participants = candidate.summary.json.participants
        if (
          participants.length !== 10 ||
          participants.filter((row: any) => row.teamId === 100).length !== 5 ||
          participants.filter((row: any) => row.teamId === 200).length !== 5 ||
          participants.some(
            (row: any) =>
              typeof row.puuid !== 'string' ||
              !row.puuid ||
              row.puuid === EMPTY_PUUID ||
              !Number.isInteger(row.participantId) ||
              row.participantId < 1 ||
              row.participantId > 10
          ) ||
          new Set(participants.map((row: any) => row.puuid)).size !== 10 ||
          new Set(participants.map((row: any) => row.participantId)).size !== 10
        )
          continue
      }
      if (candidate.summary.json.mapId !== 11) continue
      mapEligible += 1
      if (selectedQueueId !== null && candidate.summary.json.queueId !== selectedQueueId) continue
      queueEligible += 1
      if (this._hasResolvedRoles(candidate.summary, teamId, accounts, memberCount))
        roleEligible.push({ ...candidate, teamId, memberCount })
    }
    return {
      sourceUnion: candidates.size,
      sourceIntersection: intersection,
      fivePresent,
      accountConflicts,
      fiveSameTeam,
      mapEligible,
      queueEligible,
      roleEligible
    }
  }

  private _hasResolvedRoles(
    summary: any,
    teamId: number,
    accounts: Map<string, number>,
    memberCount: number
  ) {
    const aliases = new Map([
      ['MID', 'MIDDLE'],
      ['SUPPORT', 'UTILITY']
    ])
    const expected = new Set(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
    const roles = new Set<string>()
    for (const participant of summary.json.participants ?? []) {
      if (Number(participant.teamId) !== teamId || !accounts.has(participant.puuid)) continue
      const raw = String(
        participant.teamPosition ?? participant.individualPosition ?? participant.lane ?? ''
      ).toUpperCase()
      const role = aliases.get(raw) ?? raw
      if (expected.has(role)) roles.add(role)
    }
    return roles.size === memberCount
  }

  private _recency(summary: any) {
    return Number(summary.json.gameEndTimestamp ?? summary.json.gameCreation ?? summary.json.gameId)
  }

  private _throwIfCancelled(signal: AbortSignal) {
    if (signal.aborted) throw signal.reason ?? new Error('cancelled')
  }
}
