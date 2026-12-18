import type { MemberAnalysisGame, MemberAnalysisPlayerGame } from '@shared/shards/member-analysis'
import type {
  TeamfightOverviewMatch,
  TeamfightOverviewResourceKind,
  TeamfightOverviewWave
} from '@shared/shards/member-analysis/teamfight'

type Role = MemberAnalysisPlayerGame['role']
type OverviewPlayer = Pick<
  MemberAnalysisPlayerGame,
  'player' | 'role' | 'champion' | 'participantId'
>
type OverviewGame = Pick<MemberAnalysisGame, 'gameId' | 'side' | 'duration'> &
  Partial<Pick<MemberAnalysisGame, 'timestamp' | 'date' | 'win'>> & {
    players: readonly OverviewPlayer[]
  }

export type TeamfightOverviewGroup = 'time' | 'zone' | 'role' | 'member' | 'champion'
export type TeamfightOverviewFilters = {
  member: string
  role: Role | 'all'
  scope: 'all' | 'involved'
  group: TeamfightOverviewGroup
  resource: 'any' | TeamfightOverviewResourceKind
}
export type TeamfightOverviewEntry = TeamfightOverviewMatch | { status: 'error' }
export type TeamfightOverviewResourceCountKind = TeamfightOverviewResourceKind | 'unclassified'
type ResourceCounts = Partial<Record<TeamfightOverviewResourceCountKind, number>>
export type TeamfightOverviewTrade = 'ahead' | 'even' | 'behind' | 'unknown'
/** The first post-fight event matching the resource filter, from the row's own side. */
export type TeamfightOverviewFirstResource =
  | { owner: 'none' }
  | { owner: 'unknown'; timestampMs: number }
  | { owner: 'own' | 'enemy'; kind: TeamfightOverviewResourceCountKind; timestampMs: number }

/** One accepted wave as listed under its comparison row; no player identities. */
export type TeamfightOverviewFight = {
  key: string
  gameId: number
  /** Absent for callers that pass only the identity fields of a match. */
  timestamp: number | null
  date: string | null
  win: boolean | null
  side: MemberAnalysisGame['side']
  startMs: number
  zone: TeamfightOverviewWave['zone']
  ownParticipants: number
  enemyParticipants: number
  ownKills: number
  enemyKills: number
  unattributedKills: number
  trade: TeamfightOverviewTrade
  resource: TeamfightOverviewFirstResource
}

export type TeamfightOverviewCoverage = {
  total: number
  ready: number
  pending: number
  unavailable: number
  errors: number
  /** Included in ready; at least one source kill could not be parsed. */
  partial: number
  /** Included in ready; excluded from the "involved" scope's denominator. */
  identityUnknown: number
  waves: number
}

export type TeamfightOverviewRow = {
  key: string
  label: string
  totalGames: number
  readyGames: number
  denominatorGames: number
  pending: number
  unavailable: number
  errors: number
  partial: number
  identityUnknown: number
  waves: number
  wavesPerGame: number | null
  averageKillDiff: number | null
  ahead: number
  even: number
  behind: number
  unknownKills: number
  ownResources: ResourceCounts
  enemyResources: ResourceCounts
  noResource: number
  unknownResource: number
  /** Newest match first, then by start time; one entry per counted wave. */
  fights: TeamfightOverviewFight[]
}

export const TEAMFIGHT_OVERVIEW_DEFAULT_FILTERS: TeamfightOverviewFilters = {
  member: 'all',
  role: 'all',
  scope: 'all',
  group: 'time',
  resource: 'any'
}

const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
const zones = ['top-side', 'mid', 'bottom-side', 'unknown'] as const
const periods = [
  { key: 'early', startSec: 0, endSec: 15 * 60 },
  { key: 'middle', startSec: 15 * 60, endSec: 25 * 60 },
  { key: 'late', startSec: 25 * 60, endSec: Infinity }
] as const

export function defaultTeamfightGroup(
  member: string,
  role: TeamfightOverviewFilters['role']
): TeamfightOverviewGroup {
  if (member === 'all') return role === 'all' ? 'time' : 'member'
  return role === 'all' ? 'role' : 'champion'
}

export function availableTeamfightGroups(
  member: string,
  role: TeamfightOverviewFilters['role']
): TeamfightOverviewGroup[] {
  const primary = defaultTeamfightGroup(member, role)
  if (primary === 'time') return ['time', 'zone']
  return primary === 'role' ? ['role', 'champion', 'time', 'zone'] : [primary, 'time', 'zone']
}

function countMatchIds(games: readonly Pick<OverviewGame, 'gameId'>[]) {
  const counts = new Map<number, number>()
  for (const { gameId } of games) counts.set(gameId, (counts.get(gameId) ?? 0) + 1)
  return counts
}

function validMatchId(gameId: number) {
  return Number.isSafeInteger(gameId) && gameId > 0
}

/** The local details reader cannot distinguish regional collisions by numeric ID alone. */
export function teamfightOverviewMatchIds(games: readonly Pick<OverviewGame, 'gameId'>[]) {
  return [...countMatchIds(games)].flatMap(([id, count]) =>
    count === 1 && validMatchId(id) ? [id] : []
  )
}

function emptyCoverage(): TeamfightOverviewCoverage {
  return {
    total: 0,
    ready: 0,
    pending: 0,
    unavailable: 0,
    errors: 0,
    partial: 0,
    identityUnknown: 0,
    waves: 0
  }
}

type ObservedMatch = {
  game: OverviewGame
  entry: TeamfightOverviewEntry | undefined
  identityUnknown: boolean
}

function addCoverage(
  coverage: TeamfightOverviewCoverage,
  match: ObservedMatch,
  waves: readonly TeamfightOverviewWave[]
) {
  coverage.total++
  if (!match.entry) coverage.pending++
  else if (match.entry.status === 'error') coverage.errors++
  else if (match.entry.status === 'unavailable') coverage.unavailable++
  else {
    coverage.ready++
    if (match.entry.skippedKillEvents > 0) coverage.partial++
    if (match.identityUnknown) coverage.identityUnknown++
    coverage.waves += waves.length
  }
}

function provenParticipantId(
  game: OverviewGame,
  ready: Extract<TeamfightOverviewMatch, { status: 'ready' }>,
  assignment: OverviewPlayer | undefined,
  member: string
) {
  const id = assignment?.participantId
  if (id === undefined) return null
  const own = game.side === 'Blue' ? ready.blueParticipantIds : ready.redParticipantIds
  const enemy = game.side === 'Blue' ? ready.redParticipantIds : ready.blueParticipantIds
  return own.includes(id) &&
    !enemy.includes(id) &&
    game.players.filter((player) => player.player === member || player.participantId === id)
      .length === 1
    ? id
    : null
}

type Bucket = {
  key: string
  sample: TeamfightOverviewCoverage
  killDiffTotal: number
  ahead: number
  even: number
  behind: number
  unknownKills: number
  ownResources: ResourceCounts
  enemyResources: ResourceCounts
  noResource: number
  unknownResource: number
  fights: TeamfightOverviewFight[]
}

function emptyBucket(key: string): Bucket {
  return {
    key,
    sample: emptyCoverage(),
    killDiffTotal: 0,
    ahead: 0,
    even: 0,
    behind: 0,
    unknownKills: 0,
    ownResources: {},
    enemyResources: {},
    noResource: 0,
    unknownResource: 0,
    fights: []
  }
}

type KillTrade =
  | { trade: 'unknown'; diff: null }
  | { trade: Exclude<TeamfightOverviewTrade, 'unknown'>; diff: number }

function killTrade(wave: TeamfightOverviewWave, isBlue: boolean): KillTrade {
  if (wave.unattributedKills > 0) return { trade: 'unknown', diff: null }
  const diff = isBlue ? wave.blueKills - wave.redKills : wave.redKills - wave.blueKills
  return { trade: diff > 0 ? 'ahead' : diff < 0 ? 'behind' : 'even', diff }
}

function firstTeamfightResource(
  wave: Pick<TeamfightOverviewWave, 'resources'>,
  resource: TeamfightOverviewFilters['resource'],
  ownTeam: 100 | 200
): TeamfightOverviewFirstResource {
  let first: TeamfightOverviewWave['resources'][number] | undefined
  let conflictingFirstOwners = false
  let conflictingFirstKinds = false
  for (const event of wave.resources) {
    if (resource !== 'any' && event.kind !== resource) continue
    if (!first || event.timestampMs < first.timestampMs) {
      first = event
      conflictingFirstOwners = false
      conflictingFirstKinds = false
    } else if (event.timestampMs === first.timestampMs) {
      // At the same clock instant there is no defensible first side or kind when they disagree.
      conflictingFirstOwners ||= event.team !== first.team
      conflictingFirstKinds ||= event.kind !== first.kind
    }
  }
  if (!first) return { owner: 'none' }
  if (first.team === null || conflictingFirstOwners)
    return { owner: 'unknown', timestampMs: first.timestampMs }
  return {
    owner: first.team === ownTeam ? 'own' : 'enemy',
    kind: conflictingFirstKinds ? 'unclassified' : first.kind,
    timestampMs: first.timestampMs
  }
}

function addMatch(
  bucket: Bucket,
  match: ObservedMatch,
  waves: readonly TeamfightOverviewWave[],
  resource: TeamfightOverviewFilters['resource']
) {
  addCoverage(bucket.sample, match, waves)
  const { game, entry } = match
  const isBlue = game.side === 'Blue'
  const ready = entry?.status === 'ready' ? entry : undefined
  const ownIds = new Set(isBlue ? ready?.blueParticipantIds : ready?.redParticipantIds)
  const enemyIds = new Set(isBlue ? ready?.redParticipantIds : ready?.blueParticipantIds)
  for (const wave of waves) {
    const kill = killTrade(wave, isBlue)
    if (kill.diff === null) bucket.unknownKills++
    else {
      bucket.killDiffTotal += kill.diff
      bucket[kill.trade]++
    }
    const first = firstTeamfightResource(wave, resource, isBlue ? 100 : 200)
    if (first.owner === 'none') bucket.noResource++
    else if (first.owner === 'unknown') bucket.unknownResource++
    else {
      const counts = first.owner === 'own' ? bucket.ownResources : bucket.enemyResources
      counts[first.kind] = (counts[first.kind] ?? 0) + 1
    }
    bucket.fights.push({
      key: `${game.gameId}:${ready ? ready.waves.indexOf(wave) : wave.startMs}`,
      gameId: game.gameId,
      timestamp: game.timestamp ?? null,
      date: game.date ?? null,
      win: game.win ?? null,
      side: game.side,
      startMs: wave.startMs,
      zone: wave.zone,
      ownParticipants: wave.participantIds.filter((id) => ownIds.has(id)).length,
      enemyParticipants: wave.participantIds.filter((id) => enemyIds.has(id)).length,
      ownKills: isBlue ? wave.blueKills : wave.redKills,
      enemyKills: isBlue ? wave.redKills : wave.blueKills,
      unattributedKills: wave.unattributedKills,
      trade: kill.trade,
      resource: first
    })
  }
}

export function teamfightResourceTotal(counts: ResourceCounts) {
  return Object.values(counts).reduce((sum, count) => sum + (count ?? 0), 0)
}

/**
 * Shares of every counted wave, matching the 100% bars: kill-trade shares include
 * waves with incomplete attribution and resource shares include unmatched waves.
 */
export function teamfightRowShares(row: TeamfightOverviewRow) {
  if (!row.waves) return null
  const share = (count: number) => count / row.waves
  return {
    ahead: share(row.ahead),
    even: share(row.even),
    behind: share(row.behind),
    unknownKills: share(row.unknownKills),
    own: share(teamfightResourceTotal(row.ownResources)),
    none: share(row.noResource),
    unknownResource: share(row.unknownResource),
    enemy: share(teamfightResourceTotal(row.enemyResources))
  }
}

const newestFirst = (left: TeamfightOverviewFight, right: TeamfightOverviewFight) =>
  (right.timestamp ?? -Infinity) - (left.timestamp ?? -Infinity) || left.startMs - right.startMs

function toRow({ key, sample, killDiffTotal, fights, ...counts }: Bucket): TeamfightOverviewRow {
  const denominatorGames = sample.ready - sample.identityUnknown
  const scored = sample.waves - counts.unknownKills
  return {
    key,
    label: key,
    totalGames: sample.total,
    readyGames: sample.ready,
    denominatorGames,
    pending: sample.pending,
    unavailable: sample.unavailable,
    errors: sample.errors,
    partial: sample.partial,
    identityUnknown: sample.identityUnknown,
    waves: sample.waves,
    wavesPerGame: denominatorGames ? sample.waves / denominatorGames : null,
    averageKillDiff: scored ? killDiffTotal / scored : null,
    ...counts,
    fights: fights.sort(newestFirst)
  }
}

/**
 * Wave counts are disjoint within a comparison. Time and area rows deliberately reuse
 * timeline denominators; a timed row includes games that reached that time band,
 * even if no fight was observed there. All means use only their own denominators.
 */
export function buildTeamfightOverview(
  games: readonly OverviewGame[],
  entries: ReadonlyMap<number, TeamfightOverviewEntry>,
  filters: TeamfightOverviewFilters,
  memberOrder: readonly string[] = []
) {
  const coverage = emptyCoverage()
  const allowed = availableTeamfightGroups(filters.member, filters.role)
  const group = allowed.includes(filters.group)
    ? filters.group
    : defaultTeamfightGroup(filters.member, filters.role)
  const involved = filters.member !== 'all' && filters.scope === 'involved'
  const matchCounts = countMatchIds(games)
  const ambiguous = new Set<number>()
  const buckets = new Map<string, Bucket>()
  const bucketFor = (key: string) => {
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = emptyBucket(key)
      buckets.set(key, bucket)
    }
    return bucket
  }

  for (const game of games) {
    const allTeam = filters.member === 'all' && filters.role === 'all'
    const matches = allTeam
      ? []
      : game.players.filter(
          (player) =>
            (filters.member === 'all' || player.player === filters.member) &&
            (filters.role === 'all' || player.role === filters.role)
        )
    if (!allTeam && !matches.length) continue
    if (
      !validMatchId(game.gameId) ||
      matchCounts.get(game.gameId) !== 1 ||
      (!allTeam && matches.length !== 1)
    ) {
      // Retain one unavailable sample in the page coverage, not an arbitrary role/member row.
      ambiguous.add(game.gameId)
      continue
    }

    const entry = entries.get(game.gameId)
    const assignment = matches[0]
    const ready = entry?.status === 'ready' ? entry : undefined
    const id =
      involved && ready ? provenParticipantId(game, ready, assignment, filters.member) : null
    const waves = !ready
      ? []
      : !involved
        ? ready.waves
        : id === null
          ? []
          : ready.waves.filter((wave) => wave.participantIds.includes(id))
    const match = { game, entry, identityUnknown: !!ready && involved && id === null }
    addCoverage(coverage, match, waves)
    if (group === 'time') {
      for (const period of periods) {
        const inBand = waves.filter(
          (wave) => wave.startMs >= period.startSec * 1000 && wave.startMs < period.endSec * 1000
        )
        if (game.duration >= period.startSec || inBand.length) {
          addMatch(bucketFor(period.key), match, inBand, filters.resource)
        }
      }
    } else if (group === 'zone') {
      for (const zone of zones) {
        const inZone = waves.filter((wave) => wave.zone === zone)
        addMatch(bucketFor(zone), match, inZone, filters.resource)
      }
    } else if (assignment) {
      const key = group === 'member' ? assignment.player : assignment[group]
      addMatch(bucketFor(key), match, waves, filters.resource)
    }
  }

  coverage.total += ambiguous.size
  coverage.unavailable += ambiguous.size
  const memberRanks = new Map(memberOrder.map((member, index) => [member, index]))
  const rowOrder = (left: TeamfightOverviewRow, right: TeamfightOverviewRow) => {
    if (group === 'role') return roles.indexOf(left.key as Role) - roles.indexOf(right.key as Role)
    if (group === 'member') {
      return (
        (memberRanks.get(left.key) ?? Infinity) - (memberRanks.get(right.key) ?? Infinity) ||
        left.label.localeCompare(right.label)
      )
    }
    if (group === 'champion') {
      return right.totalGames - left.totalGames || left.label.localeCompare(right.label)
    }
    if (group === 'time') {
      return (
        periods.findIndex((p) => p.key === left.key) - periods.findIndex((p) => p.key === right.key)
      )
    }
    return (
      zones.findIndex((zone) => zone === left.key) - zones.findIndex((zone) => zone === right.key)
    )
  }
  const rows = [...buckets.values()]
    .filter((bucket) => bucket.key !== 'unknown' || group !== 'zone' || bucket.sample.waves > 0)
    .map(toRow)
    .sort(rowOrder)
  return { coverage, rows }
}
