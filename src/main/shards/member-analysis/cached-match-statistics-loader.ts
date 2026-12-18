import { type MemberAnalysisGame, MemberAnalysisGameSchema } from '@shared/shards/member-analysis'
import { signalFields } from '@shared/shards/member-analysis/signal-fields'
import { createHash } from 'node:crypto'

import { readCachedPublishedSummary } from './published-identities-source'
import type { MemberAnalysisRepository } from './repository'

type SignalStatistics = Pick<MemberAnalysisGame['players'][number], 'pings' | 'signalCounts'>
type Statistics = Pick<MemberAnalysisGame, 'teamMetrics'> & {
  signals?: ReadonlyMap<number, SignalStatistics>
}
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
const amount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

/** Both complete teams' summary goldEarned, signed from the own team; no partial sums. */
function endGoldDifference(participants: any[], ownTeam: number) {
  const teams = participants.map((row) => row?.teamId)
  if ([100, 200].some((team) => teams.filter((value) => value === team).length !== 5)) return null
  const gold = participants.map((row) => amount(row?.goldEarned))
  if (gold.some((value) => value === null)) return null
  return gold.reduce<number>(
    (sum, value, index) => sum + (teams[index] === ownTeam ? value! : -value!),
    0
  )
}

function cachedSignals(participants: unknown[], ownTeam: number) {
  const seen = new Set<number>()
  const signals = new Map<number, SignalStatistics>()
  let ownParticipants = 0
  for (const raw of participants) {
    if (!raw || typeof raw !== 'object') return null
    const row = raw as Record<string, unknown>
    const slot = count(row.participantId)
    if (
      slot === null ||
      slot < 1 ||
      slot > 10 ||
      seen.has(slot) ||
      (row.teamId !== 100 && row.teamId !== 200)
    )
      return null
    seen.add(slot)
    if (row.teamId !== ownTeam) continue
    ownParticipants++
    const signalCounts: NonNullable<SignalStatistics['signalCounts']> = {}
    let total = 0
    let valid = 0
    for (const key of signalFields) {
      const value = count(row[key])
      if (value === null) continue
      signalCounts[key] = value
      total += value
      valid++
    }
    if (valid)
      signals.set(slot, {
        signalCounts,
        pings: valid === signalFields.length && Number.isSafeInteger(total) ? total : null
      })
  }
  return ownParticipants === 5 && signals.size ? signals : null
}

/** Derived only from exact, checksum-verified cached summary. No timeline guesses. */
export function cachedSummaryStatistics(summary: any, game: MemberAnalysisGame): Statistics | null {
  if (
    summary?.json?.gameId !== game.gameId ||
    !Array.isArray(summary.json.participants) ||
    summary.json.participants.length !== 10 ||
    !Array.isArray(summary.json.teams)
  )
    return null
  const source = summary.json
  const ownTeam = game.side === 'Blue' ? 100 : 200
  const team = source.teams.find((row: any) => row.teamId === ownTeam)
  if (!team || source.teams.filter((row: any) => row.teamId === ownTeam).length !== 1) return null
  const kills = source.participants.map((row: any) => count(row.kills))
  const result = {
    teamMetrics: {
      totalKills: kills.every((value: number | null) => value !== null)
        ? kills.reduce((sum: number, value: number) => sum + value, 0)
        : null,
      firstDragonTime: null,
      firstTowerTime: null,
      dragons: null,
      barons: count(team.objectives?.baron?.kills),
      dragonSouls: null,
      elderDragons: null,
      goldDiffEnd: endGoldDifference(source.participants, ownTeam)
    }
  }
  const parsed = MemberAnalysisGameSchema.pick({ teamMetrics: true }).safeParse(result)
  if (!parsed.success) return null
  const signals = cachedSignals(source.participants, ownTeam)
  return signals ? { ...parsed.data, signals } : parsed.data
}

/** Bounded optional read enrichment; never changes published data or forces collection. */
export class CachedMatchStatisticsLoader {
  private _token: string | null = null
  private _disposed = false
  private readonly _cache = new Map<number, Promise<Statistics | null>>()
  private _activeReads = 0
  private readonly _waiting: (() => void)[] = []
  constructor(private readonly _repository: MemberAnalysisRepository) {}
  dispose() {
    this._disposed = true
    this._cache.clear()
    for (const release of this._waiting.splice(0)) release()
  }
  private async _read(operation: () => Promise<Statistics | null>) {
    // Bound work across simultaneous overview requests, not only within one page.
    if (this._waiting.length >= 100 || this._disposed) return null
    if (this._activeReads >= 2) await new Promise<void>((resolve) => this._waiting.push(resolve))
    else this._activeReads++
    if (this._disposed) return null
    try {
      return await operation()
    } finally {
      const next = this._waiting.shift()
      if (next) next()
      else this._activeReads--
    }
  }
  async enrich(games: MemberAnalysisGame[], token: string): Promise<MemberAnalysisGame[]> {
    const assertCurrent = () => {
      if (this._disposed || this._repository.publicationToken() !== token)
        throw new Error('Stale cached statistics request')
    }
    assertCurrent()
    if (games.length > 100) throw new Error('Invalid cached statistics page')
    if (this._token !== token) {
      this._token = token
      this._cache.clear()
    }
    const missing = games.filter(
      (game) =>
        game.teamMetrics?.goldDiffEnd === undefined ||
        game.players.some((row) => row.participantId != null && row.signalCounts === undefined)
    )
    if (!missing.length) return games
    const rows = this._repository.readPublishedProfileRows(missing.map((game) => game.gameId))
    let index = 0
    const output = new Map<number, Statistics | null>()
    const read = async () => {
      while (index < missing.length) {
        const game = missing[index++]
        assertCurrent()
        let pending = this._cache.get(game.gameId)
        if (!pending) {
          const matches = rows.filter((row) => row.game_id === game.gameId && row.ambiguous === 1)
          pending = this._read(async () => {
            if (matches.length !== 1) return null
            const row = matches[0],
              item = this._repository.catalogItem(row.server_id, row.game_id)
            if (!item || item.checksum !== row.checksum) return null
            try {
              const { value } = await readCachedPublishedSummary(
                this._repository.dataRoot,
                item.summaryPath,
                row.server_id,
                row.game_id
              )
              if (!Array.isArray(value?.json?.participants)) return null
              for (const actor of value.json.participants) {
                delete actor._target
                delete actor._targetName
              }
              if (createHash('sha256').update(JSON.stringify(value)).digest('hex') !== row.checksum)
                return null
              return cachedSummaryStatistics(value, game)
            } catch {
              return null
            }
          })
          while (this._cache.size >= 1000) this._cache.delete(this._cache.keys().next().value!)
          this._cache.set(game.gameId, pending)
        }
        output.set(game.gameId, await pending)
        assertCurrent()
      }
    }
    await Promise.all([read(), read()])
    assertCurrent()
    return games.map((game) => {
      const extra = output.get(game.gameId)
      return extra
        ? {
            ...game,
            // Published values win; the summary fills only the never-derived end gold key.
            teamMetrics:
              game.teamMetrics && extra.teamMetrics
                ? {
                    ...game.teamMetrics,
                    goldDiffEnd:
                      game.teamMetrics.goldDiffEnd === undefined
                        ? extra.teamMetrics.goldDiffEnd
                        : game.teamMetrics.goldDiffEnd
                  }
                : (game.teamMetrics ?? extra.teamMetrics),
            ...(extra.signals
              ? {
                  players: game.players.map((player) => {
                    if (
                      player.participantId == null ||
                      player.signalCounts !== undefined ||
                      game.players.filter((row) => row.participantId === player.participantId)
                        .length !== 1
                    )
                      return player
                    const signals = extra.signals!.get(player.participantId)
                    return signals
                      ? { ...player, ...signals, pings: player.pings ?? signals.pings }
                      : player
                  })
                }
              : {})
          }
        : game
    })
  }
}
