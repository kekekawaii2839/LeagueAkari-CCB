import { DRAFT_ROLES, type DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'

export interface DraftSimulation {
  role: DraftRole | null
  allies: Partial<Record<DraftRole, number>>
  // Teammates' Riot IDs by lane. Accounts are looked up at runtime and never kept here.
  players: Partial<Record<DraftRole, string>>
  enemies: number[]
  bans: number[]
}

export const SIMULATION_LIMITS = { enemies: 5, bans: 10 } as const
type SimulationList = keyof typeof SIMULATION_LIMITS

// A minimal roster for testing before the normal client or public asset catalog is loaded.
export const SIMULATION_SAMPLE_NAMES = {
  1: ['安妮', 'Annie'],
  3: ['加里奥', 'Galio'],
  22: ['艾希', 'Ashe'],
  23: ['蛮族之王', 'Tryndamere'],
  32: ['阿木木', 'Amumu'],
  43: ['天启者', 'Karma'],
  50: ['斯维因', 'Swain'],
  54: ['墨菲特', 'Malphite'],
  56: ['永恒梦魇', 'Nocturne'],
  58: ['雷克顿', 'Renekton'],
  59: ['德玛西亚皇子', 'Jarvan IV'],
  61: ['发条魔灵', 'Orianna'],
  62: ['齐天大圣', 'Wukong'],
  64: ['李青', 'Lee Sin'],
  81: ['探险家', 'Ezreal'],
  89: ['蕾欧娜', 'Leona'],
  103: ['阿狸', 'Ahri'],
  104: ['格雷福斯', 'Graves'],
  110: ['韦鲁斯', 'Varus'],
  111: ['深海泰坦', 'Nautilus'],
  112: ['奥术先驱', 'Viktor'],
  113: ['瑟庄妮', 'Sejuani'],
  117: ['仙灵女巫', 'Lulu'],
  126: ['未来守护者', 'Jayce'],
  134: ['暗黑元首', 'Syndra'],
  157: ['亚索', 'Yasuo'],
  202: ['戏命师', 'Jhin'],
  203: ['千珏', 'Kindred'],
  222: ['金克丝', 'Jinx'],
  238: ['劫', 'Zed'],
  254: ['蔚', 'Vi'],
  266: ['亚托克斯', 'Aatrox'],
  412: ['锤石', 'Thresh'],
  711: ['薇古丝', 'Vex'],
  799: ['铁血狼母', 'Ambessa']
} satisfies Record<number, readonly [string, string]>

export function emptyDraftSimulation(role: DraftRole | null = null): DraftSimulation {
  return { role, allies: {}, players: {}, enemies: [], bans: [] }
}

export function sampleDraftSimulation(example: 1 | 2 = 1): {
  draft: DraftSimulation
  enemyRoles: Partial<Record<number, DraftRole>>
  showDuration: boolean
} {
  return {
    draft: {
      role: example === 1 ? 'JUNGLE' : 'ADC',
      allies:
        example === 1
          ? { TOP: 126, MID: 134, ADC: 81, SUP: 43 }
          : { TOP: 799, JUNGLE: 62, MID: 112, SUP: 117 },
      players:
        example === 1
          ? {
              TOP: `示例上单#0001`,
              MID: `示例中单#0003`,
              ADC: `示例下路#0004`,
              SUP: `示例辅助#0005`
            }
          : {
              TOP: `示例上单#0001`,
              JUNGLE: `示例打野#0002`,
              MID: `示例中单#0003`,
              SUP: `示例辅助#0005`
            },
      enemies: [23, 59, 61, 202, 111],
      bans: []
    },
    enemyRoles: { 23: 'TOP', 59: 'JUNGLE', 61: 'MID', 202: 'ADC', 111: 'SUP' },
    showDuration: true
  }
}

export function canSimulateDraft(hasClientSession: boolean, phase: string | null) {
  return (
    !hasClientSession &&
    !['ChampSelect', 'GameStart', 'InProgress', 'Reconnect', 'WatchInProgress'].includes(
      phase ?? ''
    )
  )
}

export function simulationBlocked(
  simulation: DraftSimulation,
  field: SimulationList | DraftRole
): Set<number> {
  return new Set([
    ...DRAFT_ROLES.flatMap((role) =>
      role !== field && simulation.allies[role] ? [simulation.allies[role]!] : []
    ),
    ...(field !== 'enemies' ? simulation.enemies : []),
    ...(field !== 'bans' ? simulation.bans : [])
  ])
}

export function updateSimulationList(
  simulation: DraftSimulation,
  field: SimulationList,
  ids: number[]
) {
  const blocked = simulationBlocked(simulation, field)
  const selected = [...new Set(ids)].filter(
    (id) => Number.isSafeInteger(id) && id > 0 && !blocked.has(id)
  )
  return { ...simulation, [field]: selected.slice(0, SIMULATION_LIMITS[field]) }
}

export function updateSimulationPick(
  simulation: DraftSimulation,
  role: DraftRole,
  id: number | null
) {
  if (
    id !== null &&
    (!Number.isSafeInteger(id) || id <= 0 || simulationBlocked(simulation, role).has(id))
  )
    return simulation
  const allies = { ...simulation.allies }
  if (id === null) delete allies[role]
  else allies[role] = id
  return { ...simulation, allies }
}

/** `gameName#tagLine` split at the last `#`, or null when either part is missing. */
export function parseRiotId(riotId: string) {
  const at = riotId.lastIndexOf('#')
  const gameName = riotId.slice(0, at).trim()
  const tagLine = riotId.slice(at + 1).trim()
  return at > 0 && gameName && tagLine ? { gameName, tagLine } : null
}

/** The teammate in `role`; the user's own lane is never someone else's. */
export function simulatedPlayer(simulation: DraftSimulation, role: DraftRole | null) {
  return role && role !== simulation.role ? (simulation.players[role] ?? null) : null
}

export function readSimulatedDraft(
  simulation: DraftSimulation,
  puuidOf: (riotId: string) => string | undefined = () => undefined
) {
  return {
    assignment: null,
    allies: DRAFT_ROLES.map((role, cellId) => {
      const player = simulatedPlayer(simulation, role)
      return {
        cellId,
        role,
        self: role === simulation.role,
        puuid: (player && puuidOf(player)) || '',
        championId: simulation.allies[role] ?? null
      }
    }),
    enemies: simulation.enemies,
    banned: new Set(simulation.bans)
  }
}
