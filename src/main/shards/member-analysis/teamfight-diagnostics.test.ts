import type { MemberAnalysisMatchDetails } from '@shared/shards/member-analysis'
import { describe, expect, test } from 'vitest'

import { buildTeamfightDiagnostics, buildTeamfightOverviewMatch } from './teamfight-diagnostics'

function fixture(events: Record<string, unknown>[], hasTimeline = true) {
  const participants = Array.from({ length: 10 }, (_, index) => ({
    participantId: index + 1,
    teamId: index < 5 ? 100 : 200,
    championId: index + 10
  }))
  return {
    summary: { data: { json: { participants } } },
    details: hasTimeline ? { data: { json: { frames: [{ events }] } } } : null
  } as unknown as MemberAnalysisMatchDetails
}

const kill = (
  timestamp: number,
  x: number,
  killerId: number,
  victimId: number,
  assistingParticipantIds: number[] = []
) => ({
  type: 'CHAMPION_KILL',
  timestamp,
  position: { x, y: 11_000 },
  killerId,
  victimId,
  assistingParticipantIds
})

describe('cached teamfight diagnostics', () => {
  test('groups boundary-adjacent kills, rejects single picks, and keeps objective and kills independent', () => {
    const dragon = {
      type: 'ELITE_MONSTER_KILL',
      timestamp: 175_000,
      position: { x: 9000, y: 11_000 },
      killerId: 6,
      killerTeamId: 200,
      monsterType: 'DRAGON'
    }
    const result = buildTeamfightDiagnostics(
      fixture([
        kill(130_000, 6000, 5, 8, [2]),
        kill(115_000, 3500, 7, 2, [6, 6]),
        { ...dragon, timestamp: 175_001 },
        kill(100_000, 1000, 1, 6, [2, 3]),
        kill(145_001, 6000, 3, 9),
        dragon,
        { ...dragon, timestamp: 125_000, position: { x: 9001, y: 11_000 } }
      ])
    )
    if (result.status !== 'ready') throw new Error('expected a ready synthetic timeline')
    expect(result.candidates).toHaveLength(2)
    expect(result.candidates[0]).toMatchObject({
      accepted: true,
      rejectionReasons: [],
      startMs: 100_000,
      endMs: 130_000,
      zone: 'top-side',
      blueParticipants: [1, 2, 3, 5],
      redParticipants: [6, 7, 8],
      blueKills: 2,
      redKills: 1,
      unattributedKills: 0,
      resources: [{ type: 'DRAGON', team: 200, timestampMs: 175_000, distance: 3000 }]
    })
    expect(result.candidates[0].kills[1]).toMatchObject({
      gapMs: 15_000,
      distance: 2500,
      assistIds: [6]
    })
    expect(result.candidates[1]).toMatchObject({
      accepted: false,
      rejectionReasons: ['too-few-blue', 'too-few-red', 'too-few-total'],
      kills: [{ gapMs: 15_001, distance: 0 }]
    })
  })

  test('shows spatial splits and execution events without inflating attributable kills', () => {
    const result = buildTeamfightDiagnostics(
      fixture([
        kill(100_000, 1000, 1, 6, [2, 3]),
        kill(104_000, 3501, 7, 2, [6, 4]),
        kill(105_000, 3502, 0, 3),
        { ...kill(110_000, 3503, 3, 8), position: null },
        kill(NaN, 3504, 6, 1)
      ])
    )
    if (result.status !== 'ready') throw new Error('expected a ready synthetic timeline')
    expect(result.skippedKillEvents).toBe(1)
    expect(result.candidates).toHaveLength(3)
    expect(result.candidates[1]).toMatchObject({
      accepted: false,
      redKills: 1,
      blueKills: 0,
      unattributedKills: 1,
      blueParticipants: [2, 3],
      redParticipants: [6, 7],
      rejectionReasons: ['too-few-total'],
      kills: [
        { distance: 2501, assistIds: [6, 4] },
        { team: null, victimId: 3 }
      ]
    })
    expect(result.candidates[2].rejectionReasons).toContain('position-missing')
  })

  test('distinguishes missing/unknown inputs, an observed zero, and an incomplete participant map', () => {
    expect(buildTeamfightDiagnostics(null)).toEqual({
      status: 'unavailable',
      reason: 'match-unavailable'
    })
    expect(buildTeamfightDiagnostics(fixture([], false))).toEqual({
      status: 'unavailable',
      reason: 'timeline-missing'
    })
    const emptyTimeline = fixture([])
    emptyTimeline.details!.data.json.frames = []
    expect(buildTeamfightDiagnostics(emptyTimeline)).toEqual({
      status: 'unavailable',
      reason: 'timeline-empty'
    })
    expect(buildTeamfightDiagnostics(fixture([]))).toMatchObject({
      status: 'ready',
      candidates: [],
      skippedKillEvents: 0
    })
    const incomplete = fixture([])
    incomplete.summary.data.json.participants.pop()
    expect(buildTeamfightDiagnostics(incomplete)).toEqual({
      status: 'unavailable',
      reason: 'participant-map-incomplete'
    })
  })

  test('projects only accepted waves and assigns a post-fight resource to the latest eligible wave once', () => {
    const objective = (timestamp: number, x = 1000, killerTeamId = 200) => ({
      type: 'ELITE_MONSTER_KILL',
      timestamp,
      position: { x, y: 11_000 },
      killerTeamId,
      monsterType: 'DRAGON'
    })
    const result = buildTeamfightOverviewMatch(
      fixture([
        kill(100_000, 1000, 1, 6, [2, 3]),
        kill(102_000, 1010, 7, 2, [6]),
        objective(96_000), // Before any accepted wave
        objective(102_000), // Cannot establish that the objective happened after the wave
        objective(110_000),
        kill(119_000, 1000, 1, 8, [2, 4]),
        kill(121_000, 1020, 7, 5, [8]),
        objective(125_000),
        objective(125_000, 1000, 100), // Conflicting duplicate owner
        objective(126_000, 7000), // Too distant
        kill(150_000, 1000, 1, 6), // Rejected, cannot claim the next resource
        objective(155_000),
        objective(167_000) // Too late for the last accepted wave
      ])
    )
    expect(result).toEqual({
      status: 'ready',
      blueParticipantIds: [1, 2, 3, 4, 5],
      redParticipantIds: [6, 7, 8, 9, 10],
      skippedKillEvents: 0,
      waves: [
        {
          startMs: 100_000,
          zone: 'top-side',
          participantIds: [1, 2, 3, 6, 7],
          blueKills: 1,
          redKills: 1,
          unattributedKills: 0,
          resources: [{ timestampMs: 110_000, kind: 'dragon', team: 200 }]
        },
        {
          startMs: 119_000,
          zone: 'top-side',
          participantIds: [1, 2, 4, 5, 7, 8],
          blueKills: 1,
          redKills: 1,
          unattributedKills: 0,
          resources: [
            { timestampMs: 125_000, kind: 'dragon', team: null },
            { timestampMs: 155_000, kind: 'dragon', team: 200 }
          ]
        }
      ]
    })
  })

  test('preserves distinct objective kinds for the resource breakdown', () => {
    const objectives = ['RIFTHERALD', 'HORDE', 'ATAKHAN', 'OTHER_MONSTER', 'DRAGON'].map(
      (monsterType, index) => ({
        type: 'ELITE_MONSTER_KILL',
        timestamp: 110_000 + index,
        position: { x: 1000, y: 11_000 },
        killerTeamId: 200,
        monsterType,
        monsterSubType: monsterType === 'DRAGON' ? 'ELDER_DRAGON' : undefined
      })
    )
    const result = buildTeamfightOverviewMatch(
      fixture([kill(100_000, 1000, 1, 6, [2, 3]), kill(102_000, 1010, 7, 2, [6]), ...objectives])
    )
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') throw new Error('Expected a usable timeline')
    expect(result.waves[0].resources.map((event) => event.kind)).toEqual([
      'herald',
      'voidGrub',
      'atakhan',
      'other',
      'dragon'
    ])
  })
})
