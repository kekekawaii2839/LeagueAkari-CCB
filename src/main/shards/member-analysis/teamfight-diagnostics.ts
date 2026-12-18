import type { MemberAnalysisMatchDetails } from '@shared/shards/member-analysis'
import {
  TEAMFIGHT_RULES,
  type TeamfightCandidate,
  type TeamfightDiagnostics,
  type TeamfightKill,
  type TeamfightOverviewMatch,
  type TeamfightOverviewResource,
  type TeamfightParticipant,
  type TeamfightPosition,
  type TeamfightResource,
  type TeamfightTeam
} from '@shared/shards/member-analysis/teamfight'

const team = (value: unknown): TeamfightTeam | null =>
  value === 100 || value === 200 ? value : null
const positiveId = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
const timestamp = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
const position = (
  value: Partial<TeamfightPosition> | null | undefined
): TeamfightPosition | null =>
  typeof value?.x === 'number' &&
  typeof value.y === 'number' &&
  Number.isFinite(value.x) &&
  Number.isFinite(value.y)
    ? { x: value.x, y: value.y }
    : null

function distance(a: TeamfightPosition | null, b: TeamfightPosition | null): number | null {
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null
}

function zone(point: TeamfightPosition | null): TeamfightCandidate['zone'] {
  if (!point) return 'unknown'
  if (point.x < 5000 && point.y > 9000) return 'top-side'
  if (point.x > 9000 && point.y < 5000) return 'bottom-side'
  if (Math.abs(point.x - point.y) <= 3500) return 'mid'
  return point.y > point.x ? 'top-side' : 'bottom-side'
}

function monsterType(type: string, subtype: string | undefined): string {
  if (type === 'DRAGON') return subtype === 'ELDER_DRAGON' ? 'ELDER_DRAGON' : type
  if (['BARON_NASHOR', 'RIFTHERALD', 'HORDE', 'ATAKHAN'].includes(type)) return type
  return 'OTHER_MONSTER'
}

/** Debug-only classification. Does not change the worker's published resource-fight metric. */
export function buildTeamfightDiagnostics(
  match: MemberAnalysisMatchDetails | null
): TeamfightDiagnostics {
  if (!match) return { status: 'unavailable', reason: 'match-unavailable' }
  if (!match.details) return { status: 'unavailable', reason: 'timeline-missing' }
  const frames = match.details.data.json.frames
  if (!frames.some((frame) => Array.isArray(frame?.events))) {
    return { status: 'unavailable', reason: 'timeline-empty' }
  }

  const participants = new Map<number, TeamfightParticipant>()
  for (const player of match.summary.data.json.participants) {
    const id = positiveId(player?.participantId)
    const playerTeam = team(player?.teamId)
    if (id === null || playerTeam === null || participants.has(id)) {
      return { status: 'unavailable', reason: 'participant-map-incomplete' }
    }
    participants.set(id, { id, team: playerTeam, championId: positiveId(player.championId) ?? 0 })
  }
  if (
    participants.size !== 10 ||
    [...participants.values()].filter((player) => player.team === 100).length !== 5
  ) {
    return { status: 'unavailable', reason: 'participant-map-incomplete' }
  }
  const teamFor = (id: number | null) => (id === null ? null : (participants.get(id)?.team ?? null))
  const kills: TeamfightKill[] = []
  const resources: Omit<TeamfightResource, 'distance'>[] = []
  let skippedKillEvents = 0
  for (const frame of frames) {
    if (!Array.isArray(frame?.events)) continue
    for (const event of frame.events) {
      const time = timestamp(event?.timestamp)
      if (event?.type === 'CHAMPION_KILL') {
        if (time === null) {
          skippedKillEvents++
          continue
        }
        const killerId = positiveId(event.killerId)
        const victimId = positiveId(event.victimId)
        const killerTeam = teamFor(killerId)
        const victimTeam = teamFor(victimId)
        // Do not infer a scoring side from a death to an execution/unknown source.
        const scoringTeam =
          killerTeam && victimTeam && killerTeam !== victimTeam ? killerTeam : null
        const assistIds = new Set<number>()
        if (Array.isArray(event.assistingParticipantIds)) {
          for (const value of event.assistingParticipantIds) {
            const id = positiveId(value)
            if (id !== null && id !== killerId && id !== victimId) assistIds.add(id)
          }
        }
        kills.push({
          timestampMs: time,
          position: position(event.position),
          killerId,
          victimId,
          assistIds: [...assistIds],
          team: scoringTeam,
          gapMs: null,
          distance: null
        })
        continue
      }
      if (
        time === null ||
        (event?.type !== 'ELITE_MONSTER_KILL' &&
          !(event?.type === 'BUILDING_KILL' && event.buildingType === 'TOWER_BUILDING'))
      ) {
        continue
      }
      const point = position(event.position)
      if (!point) continue
      if (event.type === 'ELITE_MONSTER_KILL') {
        resources.push({
          timestampMs: time,
          type: monsterType(event.monsterType, event.monsterSubType),
          team: team(event.killerTeamId) ?? teamFor(positiveId(event.killerId)),
          position: point
        })
      } else {
        const destroyedTeam = team(event.teamId)
        resources.push({
          timestampMs: time,
          type: 'TOWER_BUILDING',
          team: destroyedTeam === 100 ? 200 : destroyedTeam === 200 ? 100 : null,
          position: point
        })
      }
    }
  }
  kills.sort((a, b) => a.timestampMs - b.timestampMs)
  resources.sort((a, b) => a.timestampMs - b.timestampMs)

  const groups: TeamfightKill[][] = []
  let previous: TeamfightKill | undefined
  for (const kill of kills) {
    if (previous) {
      kill.gapMs = kill.timestampMs - previous.timestampMs
      kill.distance = distance(kill.position, previous.position)
    }
    if (
      kill.gapMs === null ||
      kill.gapMs > TEAMFIGHT_RULES.gapMs ||
      kill.distance === null ||
      kill.distance > TEAMFIGHT_RULES.distance
    ) {
      groups.push([kill])
    } else {
      groups[groups.length - 1].push(kill)
    }
    previous = kill
  }

  const candidates = groups.map((kills, id): TeamfightCandidate => {
    const startMs = kills[0].timestampMs
    const endMs = kills[kills.length - 1].timestampMs
    const blue = new Set<number>()
    const red = new Set<number>()
    const observe = (id: number | null) => {
      if (id === null) return
      const side = teamFor(id)
      if (side === 100) blue.add(id)
      else if (side === 200) red.add(id)
    }
    let blueKills = 0
    let redKills = 0
    for (const kill of kills) {
      if (kill.team === 100) blueKills++
      if (kill.team === 200) redKills++
      observe(kill.killerId)
      observe(kill.victimId)
      for (const id of kill.assistIds) {
        // Keep raw assist IDs in the evidence, but a bad opposite-side assist
        // must not inflate observed participation.
        if (teamFor(kill.killerId) === teamFor(id)) observe(id)
      }
    }
    const rejectionReasons: TeamfightCandidate['rejectionReasons'] = []
    if (blue.size < TEAMFIGHT_RULES.minEachSide) rejectionReasons.push('too-few-blue')
    if (red.size < TEAMFIGHT_RULES.minEachSide) rejectionReasons.push('too-few-red')
    if (blue.size + red.size < TEAMFIGHT_RULES.minTotal) rejectionReasons.push('too-few-total')
    if (!kills[0].position) rejectionReasons.push('position-missing')
    if (blueKills + redKills === 0) rejectionReasons.push('no-attributed-kill')
    const nearbyResources = resources.flatMap((event) => {
      if (
        event.timestampMs < startMs - TEAMFIGHT_RULES.resourceWindowMs ||
        event.timestampMs > endMs + TEAMFIGHT_RULES.resourceWindowMs
      ) {
        return []
      }
      const nearest = kills.reduce(
        (best, kill) => Math.min(best, distance(kill.position, event.position) ?? Infinity),
        Infinity
      )
      return nearest <= TEAMFIGHT_RULES.resourceDistance ? [{ ...event, distance: nearest }] : []
    })
    return {
      id: id + 1,
      startMs,
      endMs,
      zone: zone(kills[0].position),
      accepted: rejectionReasons.length === 0,
      rejectionReasons,
      blueParticipants: [...blue].sort((a, b) => a - b),
      redParticipants: [...red].sort((a, b) => a - b),
      blueKills,
      redKills,
      unattributedKills: kills.length - blueKills - redKills,
      kills,
      resources: nearbyResources
    }
  })

  return {
    status: 'ready',
    participants: [...participants.values()],
    candidates,
    skippedKillEvents
  }
}

function resourceKind(type: string): TeamfightOverviewResource['kind'] {
  if (type === 'DRAGON' || type === 'ELDER_DRAGON') return 'dragon'
  if (type === 'BARON_NASHOR') return 'baron'
  if (type === 'TOWER_BUILDING') return 'tower'
  if (type === 'RIFTHERALD') return 'herald'
  if (type === 'HORDE') return 'voidGrub'
  if (type === 'ATAKHAN') return 'atakhan'
  return 'other'
}

export function buildTeamfightOverviewMatch(
  match: MemberAnalysisMatchDetails | null
): TeamfightOverviewMatch {
  const diagnostics = buildTeamfightDiagnostics(match)
  if (diagnostics.status === 'unavailable') return diagnostics
  const accepted = diagnostics.candidates.filter((candidate) => candidate.accepted)
  const assignments = new Map<
    string,
    { candidate: TeamfightCandidate; event: TeamfightResource; team: TeamfightTeam | null }
  >()
  for (const candidate of accepted) {
    for (const event of candidate.resources) {
      // Equal timestamps cannot establish whether the resource happened after the final kill.
      if (event.timestampMs <= candidate.endMs) continue
      const key = JSON.stringify([
        event.timestampMs,
        event.type,
        event.position.x,
        event.position.y
      ])
      const previous = assignments.get(key)
      if (!previous) {
        assignments.set(key, { candidate, event, team: event.team })
        continue
      }
      if (previous.team !== event.team) previous.team = null
      if (
        candidate.endMs > previous.candidate.endMs ||
        (candidate.endMs === previous.candidate.endMs && event.distance < previous.event.distance)
      ) {
        previous.candidate = candidate
        previous.event = event
      }
    }
  }
  const resources = new Map<number, TeamfightOverviewResource[]>()
  for (const { candidate, event, team } of assignments.values()) {
    const bucket = resources.get(candidate.id) ?? []
    bucket.push({ timestampMs: event.timestampMs, kind: resourceKind(event.type), team })
    resources.set(candidate.id, bucket)
  }
  const ids = (side: TeamfightTeam) =>
    diagnostics.participants.filter((player) => player.team === side).map((player) => player.id)
  return {
    status: 'ready',
    blueParticipantIds: ids(100),
    redParticipantIds: ids(200),
    skippedKillEvents: diagnostics.skippedKillEvents,
    waves: accepted.map((candidate) => ({
      startMs: candidate.startMs,
      zone: candidate.zone,
      participantIds: [...candidate.blueParticipants, ...candidate.redParticipants],
      blueKills: candidate.blueKills,
      redKills: candidate.redKills,
      unattributedKills: candidate.unattributedKills,
      resources: (resources.get(candidate.id) ?? []).sort((a, b) => a.timestampMs - b.timestampMs)
    }))
  }
}
