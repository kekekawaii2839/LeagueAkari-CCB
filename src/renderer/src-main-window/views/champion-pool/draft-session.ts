import { DRAFT_ROLES, type DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import type { ChampSelectSession } from '@shared/types/league-client/champ-select'

const positions: Record<string, DraftRole> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MID',
  mid: 'MID',
  bottom: 'ADC',
  adc: 'ADC',
  utility: 'SUP',
  support: 'SUP',
  sup: 'SUP'
}

export function draftRole(position?: string | null): DraftRole | null {
  const key = position?.trim().toLowerCase()
  return key && Object.hasOwn(positions, key) ? positions[key] : null
}

export function readDraft(session: ChampSelectSession | null) {
  const empty = { assignment: null, allies: [], enemies: [], banned: new Set<number>() }
  if (!session || session.isSpectating) return empty
  const actions = session.actions.flat().filter((a) => a.completed && a.championId > 0)
  const lockedAllies = new Map(
    actions
      .filter((a) => a.type === 'pick' && a.isAllyAction)
      .map((a) => [a.actorCellId, a.championId])
  )
  const enemies = new Map<number, number>()
  for (const a of actions) {
    if (a.type === 'pick' && !a.isAllyAction) enemies.set(a.actorCellId, a.championId)
  }
  for (const member of session.theirTeam) {
    const notLocked = session.actions.some((group) =>
      group.some(
        (a) =>
          a.type === 'pick' && !a.isAllyAction && !a.completed && a.actorCellId === member.cellId
      )
    )
    if (member.championId > 0 && (enemies.has(member.cellId) || !notLocked)) {
      enemies.set(member.cellId, member.championId)
    }
  }
  return {
    assignment: draftRole(
      session.myTeam.find((m) => m.cellId === session.localPlayerCellId)?.assignedPosition
    ),
    allies: session.myTeam.map((m) => ({
      cellId: m.cellId,
      puuid: m.puuid,
      role: draftRole(m.assignedPosition),
      self: m.cellId === session.localPlayerCellId,
      // Prefer current roster after a completed trade; hover intent is never a pick.
      championId: lockedAllies.has(m.cellId) ? m.championId || lockedAllies.get(m.cellId)! : null
    })),
    enemies: [...new Set(enemies.values())],
    banned: new Set(
      [
        ...actions.filter((a) => a.type === 'ban').map((a) => a.championId),
        ...(session.bans?.myTeamBans ?? []),
        ...(session.bans?.theirTeamBans ?? [])
      ].filter((id) => id > 0)
    )
  }
}

export function laneKillOpponent(
  role: DraftRole | null,
  opponent: number | null,
  mark: DraftRole | undefined
) {
  return role && role !== 'JUNGLE' && opponent && (!mark || mark === role) ? opponent : null
}

export type EnemyMarks = Partial<Record<number, DraftRole>>
export interface EnemyLane {
  lane: DraftRole
  championId: number | null
  // Only a lane the user placed is confirmed. Pick order is a placeholder, not a position guess.
  confirmed: boolean
}

/** Fixed TOP→SUP slots: confirmed enemies first, the rest fill empty slots in pick order. */
export function placeEnemies(enemies: readonly number[], marks: EnemyMarks): EnemyLane[] {
  const confirmed = new Map<DraftRole, number>()
  for (const id of enemies) {
    const lane = marks[id]
    if (lane && !confirmed.has(lane)) confirmed.set(lane, id)
  }
  const placed = new Set(confirmed.values())
  const tentative = enemies.filter((id) => !placed.has(id))
  return DRAFT_ROLES.map((lane) => {
    const id = confirmed.get(lane)
    return id !== undefined
      ? { lane, championId: id, confirmed: true }
      : { lane, championId: tentative.shift() ?? null, confirmed: false }
  })
}

/**
 * Confirms `id` in `target`. Two confirmed enemies swap lanes; an enemy displaced by a
 * placeholder is no longer confirmed and refills an empty slot in pick order.
 */
export function moveEnemy(
  enemies: readonly number[],
  marks: EnemyMarks,
  id: number,
  target: DraftRole
): EnemyMarks {
  if (!enemies.includes(id)) return marks
  const lanes = placeEnemies(enemies, marks)
  const from = lanes.find((slot) => slot.championId === id)
  const occupant = lanes.find((slot) => slot.lane === target)
  const next: EnemyMarks = {}
  for (const enemy of enemies) if (marks[enemy]) next[enemy] = marks[enemy]
  next[id] = target
  const other = occupant?.championId
  if (other != null && other !== id && occupant!.confirmed) {
    if (from?.confirmed) next[other] = from.lane
    else delete next[other]
  }
  return next
}

/**
 * Keyboard move for an enemy card's grip: arrows step to the adjacent lane (lanes read left to
 * right), Home/End jump to either end, Enter/Space keep the current lane, which confirms it.
 * `undefined` means the key is not a move; `null` means there is no lane beyond that edge.
 */
export function enemyLaneForKey(lane: DraftRole, key: string): DraftRole | null | undefined {
  const index = DRAFT_ROLES.indexOf(lane)
  const step =
    key === 'ArrowLeft' || key === 'ArrowUp'
      ? index - 1
      : key === 'ArrowRight' || key === 'ArrowDown'
        ? index + 1
        : key === 'Home'
          ? 0
          : key === 'End'
            ? DRAFT_ROLES.length - 1
            : key === 'Enter' || key === ' '
              ? index
              : undefined
  if (step === undefined) return undefined
  return DRAFT_ROLES[step] ?? null
}
