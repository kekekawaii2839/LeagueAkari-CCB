export const TEAMFIGHT_RULES = {
  version: 1,
  gapMs: 15_000,
  distance: 2_500,
  minEachSide: 2,
  minTotal: 5,
  resourceWindowMs: 45_000,
  resourceDistance: 3_000
} as const

export type TeamfightTeam = 100 | 200
export type TeamfightPosition = { x: number; y: number }

export type TeamfightKill = {
  timestampMs: number
  position: TeamfightPosition | null
  killerId: number | null
  victimId: number | null
  assistIds: number[]
  team: TeamfightTeam | null
  /** The previous chronological kill can be in a different candidate. */
  gapMs: number | null
  distance: number | null
}

export type TeamfightResource = {
  timestampMs: number
  type: string
  team: TeamfightTeam | null
  position: TeamfightPosition
  distance: number
}

export type TeamfightCandidate = {
  id: number
  startMs: number
  endMs: number
  zone: 'top-side' | 'mid' | 'bottom-side' | 'unknown'
  accepted: boolean
  rejectionReasons: (
    'too-few-blue' | 'too-few-red' | 'too-few-total' | 'position-missing' | 'no-attributed-kill'
  )[]
  blueParticipants: number[]
  redParticipants: number[]
  blueKills: number
  redKills: number
  unattributedKills: number
  kills: TeamfightKill[]
  resources: TeamfightResource[]
}

export type TeamfightParticipant = { id: number; team: TeamfightTeam; championId: number }

export type TeamfightDiagnostics =
  | {
      status: 'unavailable'
      reason:
        'match-unavailable' | 'timeline-missing' | 'timeline-empty' | 'participant-map-incomplete'
    }
  | {
      status: 'ready'
      participants: TeamfightParticipant[]
      candidates: TeamfightCandidate[]
      skippedKillEvents: number
    }

export const TEAMFIGHT_OVERVIEW_RESOURCE_KINDS = [
  'dragon',
  'baron',
  'tower',
  'herald',
  'voidGrub',
  'atakhan',
  'other'
] as const

export type TeamfightOverviewResourceKind = (typeof TEAMFIGHT_OVERVIEW_RESOURCE_KINDS)[number]

export type TeamfightOverviewResource = {
  timestampMs: number
  kind: TeamfightOverviewResourceKind
  team: TeamfightTeam | null
}

export type TeamfightOverviewWave = {
  startMs: number
  zone: TeamfightCandidate['zone']
  participantIds: number[]
  blueKills: number
  redKills: number
  unattributedKills: number
  /** Only post-wave events, each assigned to at most one accepted wave per match. */
  resources: TeamfightOverviewResource[]
}

/** Compact match-local projection; no kill evidence, coordinates, or player identities. */
export type TeamfightOverviewMatch =
  | Extract<TeamfightDiagnostics, { status: 'unavailable' }>
  | {
      status: 'ready'
      blueParticipantIds: number[]
      redParticipantIds: number[]
      skippedKillEvents: number
      waves: TeamfightOverviewWave[]
    }
