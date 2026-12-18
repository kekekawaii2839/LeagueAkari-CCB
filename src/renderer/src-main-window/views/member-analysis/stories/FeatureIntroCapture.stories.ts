import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useSgpStore } from '@renderer-shared/shards/sgp/store'
import {
  MEMBER_ANALYSIS_DATA_VERSION,
  type MemberAnalysisGame,
  type MemberAnalysisMatchDetails,
  type MemberAnalysisPublishedMemberIdentitiesPage,
  type MemberAnalysisPublishedMemberIdentitiesRequest,
  type MemberAnalysisRankObservationHistoryRequest
} from '@shared/shards/member-analysis'
import type { PlayerRankSnapshot } from '@shared/shards/member-analysis/opponent-ranks'
import type { PatchNotes as PatchNotesData } from '@shared/shards/member-analysis/patch-notes'
import type {
  TeamfightOverviewMatch,
  TeamfightOverviewResourceKind
} from '@shared/shards/member-analysis/teamfight'
import type { ChampSelectSession } from '@shared/types/league-client/champ-select'
import type { ChampionSimple } from '@shared/types/league-client/game-data'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { getCurrentInstance, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import { useChampionPoolStore } from '@main-window/shards/champion-pool/store'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import DraftPage from '@main-window/views/champion-pool/DraftPage.vue'
import PatchNotes from '@main-window/views/patch-notes/PatchNotes.vue'

import MemberAnalysis from '../MemberAnalysis.vue'
import { denseRankHistory, teamfightDiagnostics } from './MemberAnalysis.stories'

// Screenshot fixtures for the 功能介绍 cards (scripts/member-analysis/capture-feature-intro.mjs).
// Every value is generated here: synthetic members, matches, OP.GG numbers and patch notes. No
// main-process service, client, network data API or player data is used. Public game assets
// (champion and item icons) still load through Storybook's Community Dragon resource provider.

const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
type Role = (typeof ROLES)[number]
const MEMBERS = Array.from({ length: 5 }, (_, index) => `Member ${index + 1}`)
const TAG = 'TEST'
const PROFILE_ICONS = [7, 12, 18, 23, 28]
const PUBLICATION_TOKEN = 'synthetic_feature_intro_capture_0'.slice(0, 32)
const CONFIGURATION_TOKEN = 'synthetic_feature_intro_config_00'.slice(0, 32)
const CDRAGON = 'https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global'

const CHAMPION_IDS: Record<string, number> = {
  Garen: 86,
  Ornn: 516,
  Sett: 875,
  Darius: 122,
  Shen: 98,
  Vi: 254,
  LeeSin: 64,
  JarvanIV: 59,
  Viego: 234,
  Sejuani: 113,
  Ahri: 103,
  Viktor: 112,
  Orianna: 61,
  Sylas: 517,
  Syndra: 134,
  Jinx: 222,
  Caitlyn: 51,
  Ashe: 22,
  Ezreal: 81,
  Kaisa: 145,
  Thresh: 412,
  Nami: 267,
  Lulu: 117,
  Rakan: 497,
  Nautilus: 111,
  Aatrox: 266,
  Renekton: 58,
  KSante: 897,
  Jax: 24,
  Camille: 164,
  Graves: 104,
  Kindred: 203,
  XinZhao: 5,
  Nidalee: 76,
  Azir: 268,
  Leblanc: 7,
  Taliyah: 163,
  Akali: 84,
  Varus: 110,
  Xayah: 498,
  Lucian: 236,
  Zeri: 221,
  Leona: 89,
  Alistar: 12,
  Braum: 201,
  Karma: 43
}
const BAN_IDS = [157, 777, 238, 555, 121, 105, 38, 54, 53, 11]

// Each member mostly plays one lane with an uneven hero pool; weights sum per lane.
const MEMBER_POOLS: [string, number][][] = [
  [
    ['Garen', 5],
    ['Ornn', 4],
    ['Sett', 3],
    ['Darius', 2],
    ['Shen', 1]
  ],
  [
    ['Vi', 6],
    ['LeeSin', 4],
    ['JarvanIV', 2],
    ['Viego', 2]
  ],
  [
    ['Ahri', 5],
    ['Viktor', 4],
    ['Orianna', 3],
    ['Sylas', 2]
  ],
  [
    ['Jinx', 5],
    ['Caitlyn', 4],
    ['Ashe', 3],
    ['Ezreal', 2]
  ],
  [
    ['Thresh', 5],
    ['Nami', 4],
    ['Lulu', 3],
    ['Rakan', 2]
  ]
]
const ENEMY_POOLS: Record<Role, string[]> = {
  TOP: ['Aatrox', 'Renekton', 'KSante', 'Jax', 'Camille'],
  JUNGLE: ['Graves', 'Kindred', 'XinZhao', 'Nidalee', 'Sejuani'],
  MIDDLE: ['Azir', 'Leblanc', 'Taliyah', 'Akali', 'Syndra'],
  BOTTOM: ['Varus', 'Xayah', 'Lucian', 'Zeri', 'Kaisa'],
  UTILITY: ['Leona', 'Alistar', 'Braum', 'Karma', 'Nautilus']
}
const CHAMPION_EDGE: Record<string, number> = {
  Garen: -0.25,
  Ornn: 0.3,
  Vi: 0.45,
  LeeSin: -0.3,
  Ahri: 0.35,
  Sylas: -0.4,
  Jinx: 0.3,
  Ezreal: -0.45,
  Nami: 0.35,
  Rakan: -0.2
}
const MEMBER_SKILL = [0.25, -0.1, 0.2, -0.25, 0.1]
const PAIR_EDGE: [number, number, number][] = [
  [1, 2, 0.7],
  [0, 3, -0.6],
  [2, 4, 0.4],
  [3, 4, 0.35]
]

type Line = {
  kills: number
  deaths: number
  assists: number
  damage: number
  gold: number
  cs: number
  vision: number
  taken: number
  mitigated: number
  objective: number
  turret: number
  heal: number
  shield: number
  cc: number
}
const LINE_BASE: Record<Role, Line> = {
  TOP: {
    kills: 4.5,
    deaths: 4.5,
    assists: 5.5,
    damage: 22000,
    gold: 12000,
    cs: 195,
    vision: 18,
    taken: 27000,
    mitigated: 22000,
    objective: 9000,
    turret: 4200,
    heal: 0,
    shield: 0,
    cc: 18
  },
  JUNGLE: {
    kills: 5.5,
    deaths: 4.4,
    assists: 8,
    damage: 17000,
    gold: 11500,
    cs: 165,
    vision: 32,
    taken: 30000,
    mitigated: 21000,
    objective: 36000,
    turret: 2100,
    heal: 0,
    shield: 0,
    cc: 22
  },
  MIDDLE: {
    kills: 6.5,
    deaths: 4.2,
    assists: 6.5,
    damage: 27000,
    gold: 12500,
    cs: 215,
    vision: 20,
    taken: 18000,
    mitigated: 9000,
    objective: 7000,
    turret: 3000,
    heal: 0,
    shield: 0,
    cc: 15
  },
  BOTTOM: {
    kills: 7.5,
    deaths: 4.8,
    assists: 6.5,
    damage: 29000,
    gold: 13500,
    cs: 235,
    vision: 17,
    taken: 16000,
    mitigated: 6000,
    objective: 9500,
    turret: 5600,
    heal: 0,
    shield: 0,
    cc: 6
  },
  UTILITY: {
    kills: 1.5,
    deaths: 5,
    assists: 13,
    damage: 9500,
    gold: 8200,
    cs: 35,
    vision: 72,
    taken: 17000,
    mitigated: 15000,
    objective: 1500,
    turret: 800,
    heal: 4000,
    shield: 3000,
    cc: 30
  }
}

function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hex = (seed: string) =>
  Array.from({ length: 64 }, (_, index) =>
    ((seed.charCodeAt(index % seed.length) * 31 + index * 7) % 16).toString(16)
  ).join('')

const GAME_COUNT = 80
const PATCHES = ['16.20', '16.21', '16.22', '16.23', '16.24']
const FIRST_GAME = Date.UTC(2026, 9, 12, 11)
const LAST_GAME = Date.UTC(2026, 11, 14, 13)
const TIERS = ['SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'] as const
const DIVISIONS = ['IV', 'III', 'II', 'I'] as const

type GameExtras = {
  game: MemberAnalysisGame
  enemies: Record<Role, string>
  fillers: Partial<Record<Role, { champion: string; line: ReturnType<typeof rollLine> }>>
  enemyLines: Record<Role, ReturnType<typeof rollLine>>
}

function rollLine(random: () => number, role: Role, win: boolean, skill: number, scale: number) {
  const base = LINE_BASE[role]
  const swing = (spread = 0.35) => 1 + (random() - 0.5) * 2 * spread
  const lead = win ? 1.25 : 0.8
  const count = (value: number) => Math.max(0, Math.round(value))
  return {
    kills: count(base.kills * lead * swing(0.6) * scale * (1 + skill * 0.4)),
    deaths: count(base.deaths * (win ? 0.75 : 1.25) * swing(0.6) * scale * (1 - skill * 0.3)),
    assists: count(base.assists * lead * swing(0.5) * scale),
    damage: Math.round(base.damage * swing() * scale * (1 + skill * 0.25)),
    gold: Math.round(base.gold * swing(0.15) * scale * (win ? 1.08 : 0.92)),
    cs: Math.round(base.cs * swing(0.2) * scale * (1 + skill * 0.1)),
    vision: Math.round(base.vision * swing(0.3) * scale),
    wardsPlaced: Math.round((base.vision / 2.6) * swing(0.3) * scale),
    wardsKilled: Math.round((base.vision / 9) * swing(0.5) * scale),
    controlWards: Math.round((base.vision / 18) * swing(0.5) * scale),
    taken: Math.round(base.taken * swing() * scale),
    mitigated: Math.round(base.mitigated * swing() * scale),
    objective: Math.round(base.objective * swing() * scale * (win ? 1.3 : 0.7)),
    turret: Math.round(base.turret * swing() * scale * (win ? 1.4 : 0.6)),
    heal: Math.round(base.heal * swing() * scale),
    shield: Math.round(base.shield * swing() * scale),
    cc: Math.round(base.cc * swing() * scale)
  }
}

function weighted<T>(random: () => number, items: [T, number][]) {
  let roll = random() * items.reduce((total, [, weight]) => total + weight, 0)
  for (const [item, weight] of items) if ((roll -= weight) <= 0) return item
  return items[items.length - 1][0]
}

function rankSnapshot(random: () => number, center: number, at: string): PlayerRankSnapshot {
  const clamp = (value: number) => Math.max(0, Math.min(19, Math.round(value)))
  const solo = clamp(center + (random() - 0.5) * 8)
  const flex = clamp(solo + (random() - 0.5) * 5)
  const rank = (coordinate: number) => ({
    tier: TIERS[Math.floor(coordinate / 4)],
    division: DIVISIONS[coordinate % 4],
    leaguePoints: Math.round(random() * 99)
  })
  return {
    attemptedAt: at,
    fetchedAt: at,
    status: 'ok',
    reason: null,
    solo:
      random() < 0.9 ? { status: 'ranked', rank: rank(solo) } : { status: 'unranked', rank: null },
    flex:
      random() < 0.85 ? { status: 'ranked', rank: rank(flex) } : { status: 'unranked', rank: null }
  }
}

function buildGames(): GameExtras[] {
  const random = seeded(20261218)
  const normal = () =>
    Math.sqrt(-2 * Math.log(Math.max(random(), 1e-9))) * Math.cos(2 * Math.PI * random())
  const result: GameExtras[] = []
  for (let index = 0; index < GAME_COUNT; index++) {
    const timestamp = Math.round(
      FIRST_GAME +
        ((LAST_GAME - FIRST_GAME) * index) / (GAME_COUNT - 1) +
        (random() - 0.5) * 4 * 3600_000
    )
    const patch = PATCHES[Math.floor((index * PATCHES.length) / GAME_COUNT)]
    const side = random() < 0.5 ? 'Blue' : 'Red'
    const absent = new Set<number>()
    // About two matches in five miss one or two members; who is missing rotates.
    const round = Math.floor(index / 10)
    if ([1, 4, 7].includes(index % 10)) absent.add((round + index) % 5)
    if (index % 10 === 9) {
      absent.add(round % 5)
      absent.add((round + 2) % 5)
    }
    // Member k mostly plays lane k; many games swap two members' lanes.
    const lane = [0, 1, 2, 3, 4]
    if (random() < 0.6) {
      const a = Math.floor(random() * 5)
      const b = (a + 1 + Math.floor(random() * 4)) % 5
      ;[lane[a], lane[b]] = [lane[b], lane[a]]
    }
    const champions = MEMBERS.map((_, member) => {
      const role = lane[member]
      return role === member
        ? weighted(random, MEMBER_POOLS[member])
        : MEMBER_POOLS[role][Math.floor(random() * 3)][0]
    })
    let logit = -0.9 + (side === 'Blue' ? 0.15 : -0.05)
    for (let member = 0; member < 5; member++) {
      if (absent.has(member)) continue
      logit += MEMBER_SKILL[member] + (CHAMPION_EDGE[champions[member]] ?? 0)
      if (lane[member] !== member) logit -= 0.3
    }
    for (const [a, b, edge] of PAIR_EDGE) if (!absent.has(a) && !absent.has(b)) logit += edge
    const win = random() < 1 / (1 + Math.exp(-(logit + normal() * 0.7)))
    const duration = Math.round(1380 + random() * 1180 - (win ? 120 : 0))
    const scale = duration / 1800
    // Opponents of one match sit near one rank; the matchmaking band moves between matches.
    const gameRankShift = normal() * 2.2
    const enemies = Object.fromEntries(
      ROLES.map((role) => [role, ENEMY_POOLS[role][Math.floor(random() * 5)]])
    ) as Record<Role, string>
    const lines = MEMBERS.map((_, member) =>
      rollLine(random, ROLES[lane[member]], win, MEMBER_SKILL[member], scale)
    )
    const fillers: GameExtras['fillers'] = {}
    for (const member of absent) {
      const role = ROLES[lane[member]]
      fillers[role] = {
        champion: ENEMY_POOLS[role][(index + member) % 5],
        line: rollLine(random, role, win, 0, scale)
      }
    }
    const enemyLines = Object.fromEntries(
      ROLES.map((role) => [role, rollLine(random, role, !win, 0, scale)])
    ) as GameExtras['enemyLines']
    const teamLines = [
      ...MEMBERS.flatMap((_, member) => (absent.has(member) ? [] : [lines[member]])),
      ...Object.values(fillers).map((filler) => filler!.line)
    ]
    const teamKills = teamLines.reduce((total, line) => total + line.kills, 0)
    const teamDeaths = teamLines.reduce((total, line) => total + line.deaths, 0)
    const teamDamage = teamLines.reduce((total, line) => total + line.damage, 0)
    const teamGold = teamLines.reduce((total, line) => total + line.gold, 0)
    const teamTaken = teamLines.reduce((total, line) => total + line.taken, 0)
    const lead = win ? 1 : -1
    const players = MEMBERS.flatMap((name, member) => {
      if (absent.has(member)) return []
      const role = ROLES[lane[member]]
      const line = lines[member]
      const skill = MEMBER_SKILL[member]
      const gd10 = Math.round(skill * 260 + lead * 120 + normal() * 380)
      const pings = Math.round(18 + random() * 70)
      return [
        {
          player: `${name}#${TAG}`,
          participantId: lane[member] + (side === 'Blue' ? 1 : 6),
          profileIdentity: hex(name),
          profileIconId: PROFILE_ICONS[member],
          role,
          champion: champions[member],
          minutes: duration / 60,
          kills: line.kills,
          deaths: line.deaths,
          assists: line.assists,
          teamKills,
          teamDeaths,
          damage: line.damage,
          damageShare: line.damage / teamDamage,
          gold: line.gold,
          goldShare: line.gold / teamGold,
          cs: line.cs,
          vision: line.vision,
          pings,
          signalCounts: {
            onMyWayPings: Math.round(pings * 0.35),
            enemyMissingPings: Math.round(pings * 0.25),
            dangerPings: Math.round(pings * 0.2),
            assistMePings: Math.round(pings * 0.1),
            basicPings:
              pings -
              Math.round(pings * 0.35) -
              Math.round(pings * 0.25) -
              Math.round(pings * 0.2) -
              Math.round(pings * 0.1)
          },
          wardsPlaced: line.wardsPlaced,
          wardsKilled: line.wardsKilled,
          controlWards: line.controlWards,
          damageTaken: line.taken,
          takenShare: line.taken / teamTaken,
          damageMitigated: line.mitigated,
          objectiveDamage: line.objective,
          turretDamage: line.turret,
          healTeammates: line.heal,
          shieldTeammates: line.shield,
          ccSeconds: line.cc,
          soloKills: Math.floor(random() * (role === 'UTILITY' ? 1.2 : 3.5)),
          fbPart: random() < 0.28,
          ftPart: random() < 0.22,
          kp: teamKills ? Math.min(1, (line.kills + line.assists) / teamKills) : null,
          gd10,
          gd15: index % 17 === 5 ? null : Math.round(gd10 * 1.5 + normal() * 320),
          csd15: Math.round(gd10 / 40 + skill * 4 + normal() * 6),
          xpd15: Math.round(gd10 * 0.6 + skill * 150 + normal() * 260),
          damageDiff15: Math.round(skill * 450 + lead * 220 + normal() * 650),
          soloDiff15: Math.round(normal() * 0.8),
          counter: null
        }
      ]
    })
    const jungler = players.find((row) => row.role === 'JUNGLE')
    const dragons = Math.max(0, Math.round((win ? 2.6 : 1.2) + normal() * 1.1))
    const voidgrubs = Math.max(0, Math.min(6, Math.round((win ? 3.5 : 2) + normal() * 1.5)))
    const heralds = random() < (win ? 0.65 : 0.35) ? 1 : 0
    const barons = win
      ? (random() < 0.6 ? 1 : 0) + (random() < 0.15 ? 1 : 0)
      : random() < 0.2
        ? 1
        : 0
    const startCamps = ['red', 'blue', 'gromp', 'raptors', 'wolves'] as const
    const upperGold15 = Math.round(lead * 300 + normal() * 900)
    const botGold15 = Math.round(lead * 250 + normal() * 800)
    const game: MemberAnalysisGame = {
      gameId: 7_100_000_000 + index * 37,
      timestamp,
      date: new Date(timestamp).toISOString().slice(0, 10),
      patch,
      side,
      win,
      duration,
      teamMetrics: {
        totalKills: teamKills,
        firstDragonTime: 330 + Math.round(random() * 260),
        firstTowerTime: 640 + Math.round(random() * 320),
        dragons,
        barons,
        dragonSouls: dragons >= 4 ? 1 : 0,
        elderDragons: dragons >= 4 && random() < 0.3 ? 1 : 0,
        goldDiffEnd: lead * Math.round(1500 + random() * 9000),
        firstDragon: random() < (win ? 0.68 : 0.38),
        voidgrubs,
        heralds
      },
      bans: {
        own: BAN_IDS.slice(index % 5, (index % 5) + 5),
        enemy: [...BAN_IDS].reverse().slice(index % 4, (index % 4) + 5)
      },
      roster: players.map((row) => row.player).join(' + '),
      metricSemantics: 'current-v5',
      ...(absent.size ? { sameTeamMemberCount: (5 - absent.size) as 3 | 4 } : {}),
      opponentRanks: {
        version: 1,
        source: 'SGP leagues-ledge (current snapshot)',
        serverId: 'TEST',
        opponents: ROLES.map((role, slot) => ({
          slot: slot + 1,
          role,
          champion: enemies[role],
          snapshot: rankSnapshot(
            random,
            9.5 + (win ? -0.3 : 0.3) + gameRankShift,
            new Date(timestamp + 3600_000).toISOString()
          )
        }))
      },
      dragon15Diff: Math.round(lead * 0.5 + normal() * 0.9),
      grub15Diff: Math.round(lead * 0.8 + normal() * 1.4),
      objectiveFight15Diff: Math.round(lead * 0.4 + normal() * 0.9),
      counterMean: null,
      upperGold15,
      botGold15,
      gold20Diff: Math.round(lead * 900 + normal() * 1700),
      tower20Diff: Math.round(lead * 0.8 + normal() * 1.2),
      jungle: jungler
        ? {
            player: jungler.player,
            champion: jungler.champion,
            startCamp: startCamps[Math.floor(random() * 5)],
            startCampSide: side === 'Blue' ? 'blue' : 'red',
            startCampOwn: random() < 0.85,
            level3Gank: random() < 0.3,
            level4Gank: random() < 0.25,
            topGanks: Math.floor(random() * 3.2),
            midGanks: Math.floor(random() * 2.6),
            botGanks: Math.floor(random() * 3.6),
            topZoneWeight: 2 + Math.round(random() * 4),
            midZoneWeight: 2 + Math.round(random() * 3),
            botZoneWeight: 3 + Math.round(random() * 4),
            totalZoneWeight: 0,
            gotFirstDragon: random() < (win ? 0.62 : 0.35),
            dragons: Math.min(dragons, Math.round(random() * dragons)),
            soloDragons: random() < 0.3 ? 1 : 0,
            firstDragonTimeSec: 330 + Math.round(random() * 260),
            voidgrubs: Math.min(voidgrubs, Math.round(random() * voidgrubs)),
            firstVoidgrubTimeSec: 330 + Math.round(random() * 200),
            heralds,
            firstHeraldTimeSec: heralds ? 880 + Math.round(random() * 120) : null,
            barons: Math.min(barons, 1),
            firstBaronTimeSec: barons ? 1260 + Math.round(random() * 360) : null
          }
        : null,
      laneGankDeaths:
        index % 13 === 0
          ? { methodVersion: 1, status: 'unavailable', reason: 'timeline-incomplete' }
          : {
              methodVersion: 1,
              status: 'available',
              events: players.flatMap((row) =>
                row.role !== 'JUNGLE' && random() < (win ? 0.2 : 0.42)
                  ? [
                      {
                        victimPlayer: row.player,
                        victimRole: row.role as 'TOP' | 'MIDDLE' | 'BOTTOM' | 'UTILITY',
                        victimChampion: row.champion,
                        enemyJunglerChampion: enemies.JUNGLE,
                        timestampSec: 170 + Math.round(random() * 600),
                        lane:
                          row.role === 'TOP'
                            ? ('top' as const)
                            : row.role === 'MIDDLE'
                              ? ('mid' as const)
                              : ('bot' as const),
                        involvement: random() < 0.6 ? ('killer' as const) : ('assist' as const)
                      }
                    ]
                  : []
              )
            },
      eventDecision: (() => {
        const killEpisodes = 3 + Math.floor(random() * 5)
        const converted = Math.min(killEpisodes, Math.round(killEpisodes * (win ? 0.6 : 0.35)))
        const deathEpisodes = 2 + Math.floor(random() * 5)
        const highCost = Math.min(deathEpisodes, Math.round(deathEpisodes * (win ? 0.25 : 0.5)))
        const objectivesTaken = 2 + Math.floor(random() * 6)
        const clean = Math.min(objectivesTaken, Math.round(objectivesTaken * 0.5))
        const fights = objectivesTaken - clean
        const fightWins = Math.round(fights * (win ? 0.7 : 0.4))
        const enemyObjectives = 1 + Math.floor(random() * 5)
        return {
          killEpisodes,
          convertedKillEpisodes: converted,
          killToEpicEpisodes: Math.round(converted * 0.5),
          killToTowerEpisodes: converted - Math.round(converted * 0.5),
          conversionDelayTotalSec: converted * (25 + Math.round(random() * 30)),
          conversionDelaySamples: converted,
          deathEpisodes,
          highCostDeathEpisodes: highCost,
          deathCostEpics: Math.round(highCost * 0.5),
          deathCostTowers: highCost - Math.round(highCost * 0.5),
          deathCostPlates: 0,
          deathCostPoints: highCost * 2,
          shutdownBountyLost: random() < 0.3 ? 300 : 0,
          objectivesTaken,
          cleanObjectives: clean,
          wonFightObjectives: fightWins,
          evenFightObjectives: 0,
          lostFightObjectives: fights - fightWins,
          objectiveFightSamples: fights,
          objectiveFightWins: fightWins,
          enemyObjectives,
          tradedEnemyObjectives: Math.round(enemyObjectives * 0.4),
          tradeDelayTotalSec: Math.round(enemyObjectives * 0.4) * 20,
          tradeDelaySamples: Math.round(enemyObjectives * 0.4)
        }
      })(),
      players
    }
    if (game.jungle) {
      game.jungle.totalZoneWeight =
        game.jungle.topZoneWeight! + game.jungle.midZoneWeight! + game.jungle.botZoneWeight!
    }
    result.push({ game, enemies, fillers, enemyLines })
  }
  return result
}

// ---- Native match summary (SGP shape) for the expanded 对局列表 row and BP history ----
const ITEMS: Record<Role, number[]> = {
  TOP: [3078, 3071, 3047, 3053, 6333, 3065, 3340],
  JUNGLE: [6692, 3071, 3047, 6333, 3026, 3742, 3364],
  MIDDLE: [6655, 3089, 3020, 3157, 3135, 4645, 3340],
  BOTTOM: [3031, 3046, 3006, 3094, 3036, 3072, 3363],
  UTILITY: [3876, 3190, 3117, 3109, 3107, 3222, 3364]
}
const SPELLS: Record<Role, [number, number]> = {
  TOP: [4, 12],
  JUNGLE: [4, 11],
  MIDDLE: [4, 14],
  BOTTOM: [4, 7],
  UTILITY: [4, 14]
}
const PERKS: Record<Role, [number, number[], number, number[]]> = {
  TOP: [8400, [8437, 8446, 8444, 8451], 8000, [9111, 9104]],
  JUNGLE: [8000, [8010, 9111, 9104, 8299], 8300, [8304, 8347]],
  MIDDLE: [8200, [8229, 8226, 8210, 8237], 8300, [8304, 8347]],
  BOTTOM: [8000, [8008, 9111, 9104, 8014], 8300, [8345, 8347]],
  UTILITY: [8400, [8465, 8463, 8473, 8453], 8300, [8345, 8347]]
}

type SgpLine = {
  name: string
  puuid: string
  role: Role
  champion: string
  teamId: 100 | 200
  win: boolean
  icon: number
  line: ReturnType<typeof rollLine>
}

function sgpParticipant(entry: SgpLine, participantId: number, minutes: number) {
  const { line, role } = entry
  const [primary, primaryPerks, secondary, secondaryPerks] = PERKS[role]
  const items = ITEMS[role]
  const selection = (perk: number) => ({ perk, var1: 0, var2: 0, var3: 0 })
  const ping = (value: number) => Math.round(value)
  return {
    participantId,
    puuid: entry.puuid,
    riotIdGameName: entry.name,
    riotIdTagline: TAG,
    summonerName: entry.name,
    summonerId: 0,
    summonerLevel: 120 + participantId * 7,
    profileIcon: entry.icon,
    teamId: entry.teamId,
    playerSubteamId: 0,
    subteamPlacement: 0,
    placement: 0,
    championId: CHAMPION_IDS[entry.champion] ?? 1,
    championName: entry.champion,
    championTransform: 0,
    champLevel: Math.min(18, Math.round(10 + minutes / 4)),
    champExperience: Math.round(minutes * 520),
    teamPosition: role,
    individualPosition: role,
    lane: role,
    role: role === 'BOTTOM' ? 'CARRY' : role === 'UTILITY' ? 'SUPPORT' : 'SOLO',
    win: entry.win,
    kills: line.kills,
    deaths: line.deaths,
    assists: line.assists,
    doubleKills: line.kills > 5 ? 1 : 0,
    tripleKills: 0,
    quadraKills: 0,
    pentaKills: 0,
    unrealKills: 0,
    killingSprees: Math.floor(line.kills / 3),
    largestKillingSpree: Math.min(line.kills, 4),
    largestMultiKill: line.kills > 5 ? 2 : 1,
    largestCriticalStrike: role === 'BOTTOM' ? 820 : 0,
    goldEarned: line.gold,
    goldSpent: Math.round(line.gold * 0.94),
    totalDamageDealtToChampions: line.damage,
    physicalDamageDealtToChampions: Math.round(line.damage * 0.55),
    magicDamageDealtToChampions: Math.round(line.damage * 0.38),
    trueDamageDealtToChampions: Math.round(line.damage * 0.07),
    totalDamageDealt: line.damage * 6,
    physicalDamageDealt: line.damage * 3,
    magicDamageDealt: line.damage * 2,
    trueDamageDealt: line.damage,
    totalDamageTaken: line.taken,
    physicalDamageTaken: Math.round(line.taken * 0.55),
    magicDamageTaken: Math.round(line.taken * 0.38),
    trueDamageTaken: Math.round(line.taken * 0.07),
    damageSelfMitigated: line.mitigated,
    damageDealtToBuildings: line.turret,
    damageDealtToTurrets: line.turret,
    damageDealtToObjectives: line.objective,
    damageDealtToEpicMonsters: Math.round(line.objective * 0.4),
    totalDamageShieldedOnTeammates: line.shield,
    totalHeal: line.heal + 1200,
    totalHealsOnTeammates: line.heal,
    totalUnitsHealed: line.heal ? 4 : 1,
    timeCCingOthers: line.cc,
    totalTimeCCDealt: line.cc * 4,
    totalTimeSpentDead: line.deaths * 28,
    longestTimeSpentLiving: Math.round((minutes * 60) / (line.deaths + 1)),
    timePlayed: Math.round(minutes * 60),
    totalMinionsKilled: role === 'JUNGLE' ? 20 : line.cs,
    neutralMinionsKilled: role === 'JUNGLE' ? line.cs - 20 : 4,
    totalAllyJungleMinionsKilled: role === 'JUNGLE' ? line.cs - 40 : 0,
    totalEnemyJungleMinionsKilled: role === 'JUNGLE' ? 20 : 0,
    visionScore: line.vision,
    wardsPlaced: line.wardsPlaced,
    wardsKilled: line.wardsKilled,
    visionWardsBoughtInGame: line.controlWards,
    sightWardsBoughtInGame: 0,
    detectorWardsPlaced: line.controlWards,
    item0: items[0],
    item1: items[1],
    item2: items[2],
    item3: items[3],
    item4: line.gold > 11000 ? items[4] : 0,
    item5: line.gold > 13000 ? items[5] : 0,
    item6: items[6],
    roleBoundItem: 0,
    itemsPurchased: 18,
    consumablesPurchased: 3,
    spell1Id: SPELLS[role][0],
    spell2Id: SPELLS[role][1],
    spell1Casts: 40,
    spell2Casts: 30,
    spell3Casts: 20,
    spell4Casts: 8,
    summoner1Casts: 4,
    summoner2Casts: 3,
    baronKills: 0,
    dragonKills: role === 'JUNGLE' ? 2 : 0,
    inhibitorKills: 0,
    inhibitorTakedowns: entry.win ? 1 : 0,
    inhibitorsLost: entry.win ? 0 : 1,
    nexusKills: 0,
    nexusLost: entry.win ? 0 : 1,
    nexusTakedowns: entry.win ? 1 : 0,
    turretKills: entry.win ? 1 : 0,
    turretTakedowns: entry.win ? 3 : 1,
    turretsLost: entry.win ? 3 : 8,
    objectivesStolen: 0,
    objectivesStolenAssists: 0,
    firstBloodKill: false,
    firstBloodAssist: false,
    firstTowerKill: false,
    firstTowerAssist: false,
    gameEndedInEarlySurrender: false,
    gameEndedInSurrender: false,
    gameEndedInIGNBSurrender: false,
    causedGameEndFromIGNBSurrender: false,
    teamEarlySurrendered: false,
    teamIGNBSurrendered: false,
    wasPremadeWithIGNBGameEndCauser: false,
    wasPremadeWithSevereTransgressor: false,
    wasSevereTransgressor: false,
    eligibleForProgression: true,
    playerAugment1: 0,
    playerAugment2: 0,
    playerAugment3: 0,
    playerAugment4: 0,
    playerAugment5: 0,
    playerAugment6: 0,
    allInPings: ping(1),
    assistMePings: ping(3),
    basicPings: ping(6),
    commandPings: ping(4),
    dangerPings: ping(5),
    enemyMissingPings: ping(7),
    enemyVisionPings: ping(2),
    getBackPings: ping(2),
    holdPings: ping(1),
    needVisionPings: ping(1),
    onMyWayPings: ping(9),
    pushPings: ping(2),
    retreatPings: ping(1),
    visionClearedPings: ping(1),
    ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`PlayerScore${i}`, 0])),
    PlayerBehavior: { PlayerBehavior_IsHeroInCombat: 0 },
    missions: {
      Missions_ChampionsKilled: line.kills,
      Missions_CreepScore: line.cs,
      Missions_GoldFromStructuresDestroyed: 0,
      Missions_GoldFromTurretPlatesTaken: 0,
      Missions_HealingFromLevelObjects: 0,
      Missions_MinionsKilled: line.cs,
      Missions_TurretPlatesDestroyed: 0
    },
    perks: {
      statPerks: { offense: 5008, flex: 5008, defense: 5011 },
      styles: [
        { description: 'primaryStyle', style: primary, selections: primaryPerks.map(selection) },
        { description: 'subStyle', style: secondary, selections: secondaryPerks.map(selection) }
      ]
    }
  }
}

function sgpLines(extras: GameExtras): SgpLine[] {
  const { game, enemies, fillers, enemyLines } = extras
  const own = game.side === 'Blue' ? 100 : 200
  const ally = ROLES.map((role, slot): SgpLine => {
    const member = game.players.find((row) => row.role === role)
    if (member) {
      const name = member.player.split('#')[0]
      return {
        name,
        puuid: `synthetic-${name.replace(' ', '-').toLowerCase()}`,
        role,
        champion: member.champion,
        teamId: own,
        win: game.win,
        icon: member.profileIconId ?? 0,
        line: {
          ...rollLine(() => 0.5, role, game.win, 0, game.duration / 1800),
          kills: member.kills ?? 0,
          deaths: member.deaths ?? 0,
          assists: member.assists ?? 0,
          damage: member.damage ?? 0,
          gold: member.gold ?? 0,
          cs: member.cs ?? 0,
          vision: member.vision ?? 0,
          taken: member.damageTaken ?? 0
        }
      }
    }
    return {
      name: `合成队友${slot + 1}`,
      puuid: `synthetic-ally-${slot + 1}`,
      role,
      champion: fillers[role]?.champion ?? ENEMY_POOLS[role][0],
      teamId: own,
      win: game.win,
      icon: 3 + slot,
      line: fillers[role]?.line ?? enemyLines[role]
    }
  })
  const enemy = ROLES.map((role, slot): SgpLine => ({
    name: `合成对手${slot + 1}`,
    puuid: `synthetic-enemy-${slot + 1}`,
    role,
    champion: enemies[role],
    teamId: own === 100 ? 200 : 100,
    win: !game.win,
    icon: 8 + slot,
    line: enemyLines[role]
  }))
  return own === 100 ? [...ally, ...enemy] : [...enemy, ...ally]
}

function sgpSummary(
  gameId: number,
  created: number,
  duration: number,
  patch: string,
  queueId: number,
  lines: SgpLine[]
) {
  const minutes = duration / 60
  const participants = lines.map((entry, index) => sgpParticipant(entry, index + 1, minutes))
  const team = (teamId: 100 | 200) => {
    const won = lines.find((entry) => entry.teamId === teamId)!.win
    const objective = (kills: number, first = false) => ({ first, kills })
    return {
      teamId,
      win: won,
      bans: BAN_IDS.slice(teamId === 100 ? 0 : 5, teamId === 100 ? 5 : 10).map(
        (championId, pickTurn) => ({ championId, pickTurn: pickTurn + 1 })
      ),
      objectives: {
        baron: objective(won ? 1 : 0, won),
        champion: objective(
          lines.filter((entry) => entry.teamId === teamId).reduce((t, e) => t + e.line.kills, 0),
          won
        ),
        dragon: objective(won ? 3 : 1, won),
        horde: objective(won ? 4 : 2, won),
        inhibitor: objective(won ? 1 : 0, won),
        riftHerald: objective(won ? 1 : 0, won),
        tower: objective(won ? 8 : 3, won),
        atakhan: objective(0)
      }
    }
  }
  return {
    gameId,
    source: 'sgp' as const,
    data: {
      metadata: {
        product: 'lol',
        tags: [`q_${queueId}`],
        participants: lines.map((entry) => entry.puuid),
        timestamp: new Date(created).toISOString(),
        data_version: '5',
        info_type: 'lol',
        match_id: `TEST_${gameId}`,
        private: false
      },
      json: {
        endOfGameResult: 'GameComplete',
        gameCreation: created,
        gameStartTimestamp: created + 60_000,
        gameEndTimestamp: created + 60_000 + duration * 1000,
        gameDuration: duration,
        gameId,
        gameMode: 'CLASSIC',
        gameName: 'synthetic',
        gameType: 'MATCHED_GAME',
        gameVersion: `${patch}.000.0000`,
        mapId: 11,
        platformId: 'TEST',
        queueId,
        seasonId: 16,
        tournamentCode: '',
        participants,
        teams: [team(100), team(200)]
      }
    }
  }
}

function sgpDetails(summary: ReturnType<typeof sgpSummary>, lines: SgpLine[]) {
  const json = summary.data.json
  const frames = Math.floor(json.gameDuration / 60) + 1
  return {
    gameId: json.gameId,
    source: 'sgp' as const,
    data: {
      metadata: summary.data.metadata,
      json: {
        endOfGameResult: 'GameComplete',
        frameInterval: 60000,
        gameId: json.gameId,
        participants: json.participants.map((p) => ({
          participantId: p.participantId,
          puuid: p.puuid
        })),
        frames: Array.from({ length: frames }, (_, minute) => {
          const progress = minute / (frames - 1)
          return {
            timestamp: minute * 60000,
            events: json.participants.flatMap((p) =>
              minute > 0 && minute % 6 === 0 && minute / 6 <= 6
                ? [
                    {
                      type: 'ITEM_PURCHASED',
                      timestamp: minute * 60000 - 1000,
                      participantId: p.participantId,
                      itemId: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5][minute / 6 - 1]
                    }
                  ]
                : []
            ),
            participantFrames: Object.fromEntries(
              json.participants.map((p, index) => {
                const gold = Math.round(500 + (p.goldEarned - 500) * progress)
                const damage = Math.round(lines[index].line.damage * progress)
                return [
                  String(p.participantId),
                  {
                    participantId: p.participantId,
                    currentGold: gold % 900,
                    totalGold: gold,
                    goldPerSecond: 0,
                    level: Math.max(1, Math.round(p.champLevel * Math.sqrt(progress))),
                    xp: Math.round(p.champExperience * progress),
                    minionsKilled: Math.round(p.totalMinionsKilled * progress),
                    jungleMinionsKilled: Math.round(p.neutralMinionsKilled * progress),
                    position: { x: 2000 + index * 1100, y: 2000 + ((index * 3700) % 10000) },
                    timeEnemySpentControlled: 0,
                    championStats: {},
                    damageStats: {
                      totalDamageDoneToChampions: damage,
                      physicalDamageDoneToChampions: Math.round(damage * 0.55),
                      magicDamageDoneToChampions: Math.round(damage * 0.38),
                      trueDamageDoneToChampions: Math.round(damage * 0.07),
                      totalDamageTaken: Math.round(lines[index].line.taken * progress)
                    }
                  }
                ]
              })
            )
          }
        })
      }
    }
  }
}

function participantRanks(extras: GameExtras) {
  const random = seeded(extras.game.gameId % 100000)
  const at = new Date(extras.game.timestamp + 3600_000).toISOString()
  return {
    version: 1 as const,
    source: 'local-game-player-rank-snapshot' as const,
    participants: Array.from({ length: 10 }, (_, index) => ({
      participantId: index + 1,
      snapshot: rankSnapshot(random, 9, at),
      timing: 'after-game' as const,
      observedAt: at
    }))
  }
}

// ---- BP 推荐: kept draft, hero pool, OP.GG numbers and ranked history ----
const SELF_PUUID = 'synthetic-self-puuid'
const DRAFT_ALLIES: [string, Role, number | null][] = [
  ['synthetic-ally-top', 'TOP', 516],
  ['synthetic-ally-jungle', 'JUNGLE', 254],
  [SELF_PUUID, 'MIDDLE', null],
  ['synthetic-ally-bottom', 'BOTTOM', 222],
  ['synthetic-ally-support', 'UTILITY', null]
]
const DRAFT_ENEMIES = [58, 104, 268, 110]
const MID_POOL = [103, 112, 61, 134, 517]
const DRAFT_BANS = [157, 777, 238, 555, 517, 121]
const OPGG: Record<string, [number, number][]> = {
  top: [
    [516, 0.512],
    [86, 0.507],
    [875, 0.498]
  ],
  jungle: [
    [254, 0.509],
    [64, 0.488]
  ],
  middle: [
    [103, 0.514],
    [112, 0.503],
    [61, 0.493],
    [134, 0.521],
    [517, 0.482]
  ],
  bottom: [
    [222, 0.517],
    [51, 0.496]
  ],
  utility: [
    [412, 0.501],
    [267, 0.508]
  ]
}
const LANE_KILL: Record<number, number> = { 103: 0.538, 112: 0.472, 61: 0.455, 134: 0.524 }
const HISTORY: Record<string, [number, number, number][]> = {
  // [championId, games, wins] on the player's lane
  [SELF_PUUID]: [
    [103, 14, 9],
    [112, 9, 4],
    [61, 6, 3],
    [134, 3, 2]
  ],
  'synthetic-ally-top': [[516, 11, 7]],
  'synthetic-ally-jungle': [[254, 16, 9]],
  'synthetic-ally-bottom': [[222, 8, 3]]
}

function draftSession(): ChampSelectSession {
  const member = (cellId: number, puuid: string, role: Role | null, championId: number) => ({
    assignedPosition: role
      ? { TOP: 'top', JUNGLE: 'jungle', MIDDLE: 'middle', BOTTOM: 'bottom', UTILITY: 'utility' }[
          role
        ]
      : '',
    cellId,
    championId,
    championPickIntent: 0,
    gameName: '',
    internalName: '',
    isAutofilled: false,
    isHumanoid: true,
    nameVisibilityType: 'HIDDEN',
    obfuscatedPuuid: '',
    obfuscatedSummonerId: 0,
    pickMode: 0,
    pickTurn: 0,
    playerAlias: '',
    playerType: 'PLAYER',
    puuid,
    selectedSkinId: 0,
    spell1Id: 4,
    spell2Id: 14,
    summonerId: 0,
    team: cellId < 5 ? 1 : 2,
    wardSkinId: 0
  })
  const action = (
    id: number,
    actorCellId: number,
    championId: number,
    type: string,
    ally: boolean
  ) => ({
    actorCellId,
    championId,
    completed: championId > 0,
    duration: 0,
    id,
    isAllyAction: ally,
    isInProgress: false,
    pickTurn: id,
    type
  })
  return {
    id: 'synthetic-draft',
    gameId: 7_199_000_001,
    queueId: 420,
    isSpectating: false,
    localPlayerCellId: 2,
    myTeam: DRAFT_ALLIES.map(([puuid, role, championId], cellId) =>
      member(cellId, puuid, role, championId ?? 0)
    ),
    theirTeam: Array.from({ length: 5 }, (_, slot) =>
      member(5 + slot, '', null, DRAFT_ENEMIES[slot] ?? 0)
    ),
    actions: [
      DRAFT_BANS.map((championId, index) =>
        action(index + 1, index < 3 ? index : 5 + index - 3, championId, 'ban', index < 3)
      ),
      [
        ...DRAFT_ALLIES.map(([, , championId], cellId) =>
          action(10 + cellId, cellId, championId ?? 0, 'pick', true)
        ),
        ...Array.from({ length: 5 }, (_, slot) =>
          action(20 + slot, 5 + slot, DRAFT_ENEMIES[slot] ?? 0, 'pick', false)
        )
      ]
    ],
    bans: { myTeamBans: [], theirTeamBans: [], numBans: 6 },
    timer: { phase: 'GAME_STARTING' },
    trades: [],
    myTeamBans: []
  } as unknown as ChampSelectSession
}

function historyGames(puuid: string, queueId: number) {
  const random = seeded(puuid.length * 131 + queueId)
  const own = DRAFT_ALLIES.find(([id]) => id === puuid)
  const role = own?.[1] ?? 'MIDDLE'
  const games: ReturnType<typeof sgpSummary>['data'][] = []
  let gameId = 7_150_000_000 + queueId * 1000 + puuid.length * 100
  for (const [championId, count, wins] of HISTORY[puuid] ?? []) {
    // Solo/duo carries two thirds of the games, flex the rest.
    const share = queueId === 420 ? Math.ceil((count * 2) / 3) : Math.floor(count / 3)
    const offset = queueId === 420 ? 0 : Math.ceil((count * 2) / 3)
    for (let i = 0; i < share; i++) {
      const won = offset + i < wins
      const champion = Object.keys(CHAMPION_IDS).find((name) => CHAMPION_IDS[name] === championId)!
      const lines: SgpLine[] = ROLES.flatMap((lane, slot): SgpLine[] => [
        {
          name: lane === role ? '合成玩家' : `合成队友${slot + 1}`,
          puuid: lane === role ? puuid : `history-ally-${slot}`,
          role: lane,
          champion: lane === role ? champion : ENEMY_POOLS[lane][slot % 5],
          teamId: 100 as const,
          win: won,
          icon: 1,
          line: rollLine(random, lane, won, 0, 1)
        }
      ]).concat(
        ROLES.map((lane, slot) => ({
          name: `合成对手${slot + 1}`,
          puuid: `history-enemy-${slot}`,
          role: lane,
          champion: ENEMY_POOLS[lane][(slot + 2) % 5],
          teamId: 200 as const,
          win: !won,
          icon: 2,
          line: rollLine(random, lane, !won, 0, 1)
        }))
      )
      games.push(
        sgpSummary(
          gameId++,
          Date.UTC(2026, 11, 14) - games.length * 86_400_000,
          1800,
          '16.24',
          queueId,
          lines
        ).data
      )
    }
  }
  return games
}

// ---- 版本改动: a synthetic patch article (values invented for the screenshot) ----
function syntheticPatchNotes(): PatchNotesData {
  const entry = (
    ability: string | null,
    label: string | null,
    before: string | null,
    after: string | null,
    text = ''
  ) => ({ ability, label, before, after, text: text || `${label}: ${before} ⇒ ${after}` })
  const champion = (title: string, entries: ReturnType<typeof entry>[]) => ({
    category: 'champion' as const,
    title,
    entityKey: title,
    section: 'Champions',
    hotfix: false,
    changes: entries.map((item) => item.text),
    entries
  })
  return {
    patch: '16.24',
    publicPatch: '26.24',
    availablePatches: ['16.24', '16.23', '16.22'],
    source: 'Riot Games · en-US',
    sourceUrl:
      'https://www.leagueoflegends.com/en-us/news/game-updates/league-of-legends-patch-26-24-notes/',
    fetchedAt: Date.UTC(2026, 11, 10),
    publishedAt: '2026-12-09T00:00:00.000Z',
    status: 'available',
    stale: false,
    parserVersion: 9,
    truncated: false,
    sections: [
      champion('Ahri', [
        entry('Q - Orb of Deception', 'Magic Damage', '40/65/90/115/140', '45/70/95/120/145'),
        entry('R - Spirit Rush', 'Cooldown', '130/105/80 seconds', '120/95/70 seconds')
      ]),
      champion('Vi', [
        entry('Base Stats', 'Base Armor', '30', '32'),
        entry('E - Relentless Force', 'Physical Damage', '10/30/50/70/90', '15/35/55/75/95')
      ]),
      champion('Jinx', [
        entry('W - Zap!', 'Physical Damage', '10/60/110/160/210', '10/55/100/145/190'),
        entry('Base Stats', 'Attack Damage Growth', '3.15', '2.9')
      ]),
      champion('Thresh', [
        entry(
          'Q - Death Sentence',
          'Cooldown',
          '19/16.5/14/11.5/9 seconds',
          '20/17.5/15/12.5/10 seconds'
        )
      ]),
      champion('Garen', [
        entry('E - Judgment', 'Physical Damage per Spin', '4/8/12/16/20', '6/10/14/18/22')
      ]),
      champion('Viktor', [
        entry('W - Gravity Field', 'Cooldown', '17/16/15/14/13 seconds', '16/15/14/13/12 seconds'),
        entry('E - Hextech Ray', 'Magic Damage', '20/50/80/110/140', '20/45/70/95/120')
      ]),
      {
        category: 'item',
        title: 'Black Cleaver',
        entityKey: null,
        section: 'Items',
        hotfix: false,
        changes: ['Health: 400 ⇒ 350'],
        entries: [entry(null, 'Health', '400', '350')]
      },
      {
        category: 'item',
        title: 'Eclipse',
        entityKey: null,
        section: 'Items',
        hotfix: false,
        changes: ['Attack Damage: 60 ⇒ 65'],
        entries: [entry(null, 'Attack Damage', '60', '65')]
      },
      {
        category: 'system',
        title: 'Fleet Footwork',
        entityKey: null,
        section: 'Runes',
        hotfix: false,
        changes: ['Heal: 10-100 ⇒ 15-110'],
        entries: [entry(null, 'Heal', '10-100', '15-110')]
      }
    ]
  }
}

async function loadChampionNames(league: ReturnType<typeof useLeagueClientStore>) {
  try {
    const response = await fetch(`${CDRAGON}/zh_cn/v1/champion-summary.json`)
    const list = (await response.json()) as ChampionSimple[]
    league.gameData.champions = Object.fromEntries(
      list.filter((champion) => champion.id > 0).map((champion) => [champion.id, champion])
    )
  } catch {
    // Names fall back to 「英雄未知」; icons still come from the resource provider.
  }
}

const games = buildGames()
const gameById = new Map(games.map((extras) => [extras.game.gameId, extras]))
function matchDetails(gameId: number, withDetails: boolean): MemberAnalysisMatchDetails | null {
  const extras = gameById.get(gameId)
  if (!extras) return null
  const lines = sgpLines(extras)
  const summary = sgpSummary(
    gameId,
    extras.game.timestamp - extras.game.duration * 1000,
    extras.game.duration,
    extras.game.patch,
    420,
    lines
  )
  return {
    serverId: 'TEST',
    summary: summary as unknown as MemberAnalysisMatchDetails['summary'],
    details: withDetails
      ? (sgpDetails(summary, lines) as unknown as MemberAnalysisMatchDetails['details'])
      : null,
    participantRanks: participantRanks(extras)
  }
}

/** Two to five teamfight waves per match, varied by match so the 团战分析 rows differ. */
function teamfightWaves(gameId: number): TeamfightOverviewMatch {
  if (gameId % 13 === 0) return { status: 'unavailable', reason: 'timeline-missing' }
  const random = seeded(gameId * 7919 + 17)
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]
  const zones = ['top-side', 'mid', 'bottom-side'] as const
  const resources: Record<(typeof zones)[number], TeamfightOverviewResourceKind[]> = {
    'top-side': ['baron', 'herald', 'voidGrub', 'tower'],
    mid: ['tower', 'tower', 'other'],
    'bottom-side': ['dragon', 'dragon', 'tower']
  }
  const count = 2 + Math.floor(random() * 4)
  const waves = Array.from({ length: count }, (_, index) => {
    const startMs = Math.round((6 + index * 6 + random() * 5) * 60_000)
    const zone = startMs < 14 * 60_000 && random() < 0.5 ? 'bottom-side' : pick(zones)
    const size = 2 + Math.floor(random() * 4)
    const blue = [1, 2, 3, 4, 5].sort(() => random() - 0.5).slice(0, size)
    const red = [6, 7, 8, 9, 10]
      .sort(() => random() - 0.5)
      .slice(0, size + (random() < 0.3 ? 1 : 0))
    const blueKills = Math.floor(random() * (size + 1))
    const redKills = Math.floor(random() * (size + 1))
    const winner = blueKills === redKills ? null : blueKills > redKills ? 100 : 200
    return {
      startMs,
      zone,
      participantIds: [...blue, ...red].sort((a, b) => a - b),
      blueKills,
      redKills,
      unattributedKills: random() < 0.08 ? 1 : 0,
      resources:
        random() < 0.65
          ? [
              {
                timestampMs: startMs + 12_000 + Math.round(random() * 30_000),
                kind: pick(resources[zone]),
                team: random() < 0.12 ? null : ((winner ?? pick([100, 200])) as 100 | 200)
              }
            ]
          : []
    }
  })
  return {
    status: 'ready',
    blueParticipantIds: [1, 2, 3, 4, 5],
    redParticipantIds: [6, 7, 8, 9, 10],
    skippedKillEvents: 0,
    waves
  }
}

function identitiesPage(
  request: MemberAnalysisPublishedMemberIdentitiesRequest
): MemberAnalysisPublishedMemberIdentitiesPage {
  const pageSize = request.pageSize ?? 25
  const offset = request.cursor ? Number(request.cursor.replace(/^c0*/, '') || 0) : 0
  const next = offset + pageSize
  return {
    publicationToken: PUBLICATION_TOKEN,
    configurationToken: CONFIGURATION_TOKEN,
    configuredMemberIds: MEMBERS.map((_, index) => `member-slot-${index + 1}`),
    games: games.slice(offset, next).map(({ game }) => ({
      gameId: game.gameId,
      status: 'available' as const,
      members: game.players.map((row) => ({
        memberId: `member-slot-${Number(row.player.match(/Member (\d)/)![1])}`,
        player: row.player
      }))
    })),
    pagination: { nextCursor: next < games.length ? `c${String(next).padStart(31, '0')}` : null }
  }
}

const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value })

const meta: Meta = {
  title: 'Member Analysis/Feature Intro Capture',
  parameters: { akariStoryPanelMaxWidth: '100%' },
  render: (args) => ({
    setup() {
      const instance = getCurrentInstance()!
      const store = useMemberAnalysisStore()
      const league = useLeagueClientStore()
      const sgp = useSgpStore()
      const championPool = useChampionPoolStore()
      store.loading = false
      store.error = null
      store.job = null
      store.settingsDrawerVisible = false
      store.resetFilters()
      store.sampleSize = 100
      store.analysisSide = 'all'
      store.sideBreakdown = false
      store.settings = {
        enabled: true,
        members: MEMBERS.map((gameName) => ({ serverId: 'TEST', gameName, tagLine: TAG })),
        historyDepth: 100,
        scanLimitPerMember: 2000,
        historyTag: 'ranked',
        storageLimitGiB: 10,
        opggEnabled: false,
        experimentalPredictionEnabled: true,
        experimentalLpTrendEnabled: true,
        experimentalVersionTrendEnabled: true
      }
      store.capabilities = {
        contractVersion: 1,
        dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
        featureEnabled: true,
        workerAvailable: true,
        methods: [
          'getMatchDetails',
          'getMatchOverview',
          'getTeamfightDiagnostics',
          'getTeamfightOverviewMatch',
          'getRankObservationHistory',
          'getPublishedMemberIdentities',
          'getPatchNotes'
        ]
      }
      store.overview = {
        contractVersion: 1,
        dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
        firstRun: false,
        publicationToken: PUBLICATION_TOKEN,
        source: '合成测试数据',
        generatedAt: '2026-12-14T16:00:00Z',
        gameCount: games.length,
        playerCount: 5,
        collectionAudit: {
          requestedMembers: 5,
          resolvedMembers: 5,
          memberScans: [],
          targetHistoryDepth: 100,
          scanLimitPerMember: 2000,
          collectionStopReason: 'source-exhausted',
          sourceUnion: games.length,
          sourceIntersection: games.length,
          fivePresent: games.length,
          fiveSameTeam: games.length,
          mapEligible: games.length,
          queueEligible: games.length,
          roleEligible: games.length,
          targetSelected: games.length,
          detailSucceeded: games.length,
          detailFetched: games.length,
          cacheHits: 0,
          rawCatalog: games.length,
          workerReceived: games.length,
          stagingGames: games.length,
          publishedGames: games.length,
          sameTeamScopeVersion: 1
        },
        games: games.map(({ game }) => structuredClone(game)),
        pagination: { nextCursor: null }
      }
      if (args.page === 'bp') {
        league.gameflow.phase = 'None'
        league.champSelect.session = null
        league.summoner.me = { puuid: SELF_PUUID } as typeof league.summoner.me
        sgp.availability = {
          region: 'TEST',
          rsoPlatform: 'TEST',
          sgpServerId: 'TEST',
          serversSupported: { matchHistory: true, common: true }
        }
        sgp.isTokenReady = true
        championPool.draftSession = draftSession()
      }
      void loadChampionNames(league)
      const unavailable = async () => ({
        ok: false,
        error: { code: 'WORKER_UNAVAILABLE', retryable: false, message: 'Synthetic preview only' }
      })
      const opggOverview = (position: string, patch = '16.24') => ({
        status: 'success',
        effectiveSource: 'opgg',
        preferredSource: 'opgg',
        fallbackReason: null,
        attempts: [],
        data: {
          metadata: {
            source: 'opgg',
            mode: 'ranked',
            patch,
            dataDate: null,
            updatedAt: null
          },
          sections: {
            champions: (OPGG[position] ?? []).map(([championId, winRate], index) => ({
              championId,
              position,
              counterChampionIds: [],
              performance: {
                games: 4000 + ((championId * 97) % 9000),
                wins: null,
                winRate,
                pickRate: 0.05,
                banRate: 0.02,
                kda: 2.8,
                rank: index + 1,
                rankChange: 0,
                strengthTier: 2,
                averagePlacement: null,
                firstPlaceRate: null
              }
            }))
          }
        }
      })
      const services = {
        // 组排分析
        reload: unavailable,
        startRefresh: unavailable,
        cancelCurrentRankRefresh: unavailable,
        getTeamfightDiagnostics: async (id: number) => ({
          ok: true,
          value: teamfightDiagnostics(id)
        }),
        getTeamfightOverviewMatch: async (id: number) => ({
          ok: true,
          value: teamfightWaves(id)
        }),
        getRankObservationHistory: async (request: MemberAnalysisRankObservationHistoryRequest) =>
          ok(denseRankHistory(request)),
        getPublishedMemberIdentities: async (
          request: MemberAnalysisPublishedMemberIdentitiesRequest
        ) => ok(identitiesPage(request)),
        getMatchOverview: async (id: number) => ok(matchDetails(id, false)),
        getMatchDetails: async (id: number) => ok(matchDetails(id, true)),
        getPatchNotes: async () => ok(syntheticPatchNotes()),
        useNavigateToTab: () => ({ navigateToTabByPuuidAndSgpServerId: async () => {} }),
        // BP 推荐
        getPreferences: async () => ({
          status: 'ready',
          data: {
            pools: {
              TOP: [86, 516, 875],
              JUNGLE: [254, 64],
              MID: MID_POOL,
              ADC: [222, 51],
              SUP: []
            },
            lastRole: 'MID'
          }
        }),
        savePool: unavailable,
        loadPatches: async () => ({
          status: 'success',
          effectiveSource: 'opgg',
          data: ['16.24', '16.23']
        }),
        loadOverview: async (query: { position: string; patch?: string }) =>
          opggOverview(query.position, query.patch),
        loadDetails: async () => ({ status: 'unavailable', data: null, effectiveSource: null }),
        loadLaneKillRate: async (_query: unknown, championId: number) => ({
          status: 'success',
          effectiveSource: 'opgg',
          data: LANE_KILL[championId] ?? 0.5
        }),
        api: {
          matchHistoryQuery: {
            getMatchHistorySummaryByPlayerPuuid: async (
              puuid: string,
              options: { tag: string }
            ) => ({
              data: { games: historyGames(puuid, options.tag === 'q_440' ? 440 : 420) }
            })
          },
          playerAccount: { getPlayerAccountAlias: async () => ({ data: [] }) }
        }
      }
      instance.appContext.config.globalProperties.$akariManager = {
        getInstance: () => services
      } as any
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          {
            path: '/member-analysis/:section?',
            name: 'member-analysis',
            component: { render: () => null }
          }
        ]
      })
      instance.appContext.app.use(router)
      // Handles for the capture script's interactions (open a row, switch a mode).
      ;(window as unknown as Record<string, unknown>).__featureIntro = {
        store,
        router,
        league,
        games: games.map(({ game }) => game)
      }
      const ready = ref(false)
      void router.push(`/member-analysis/${args.section || 'roles'}`).then(() => {
        ready.value = true
      })
      return () =>
        ready.value
          ? h(
              'div',
              {
                // The whole viewport is the app's page area (window minus sidebar and title bar),
                // without the Storybook shell padding.
                style:
                  'position: fixed; inset: 0; overflow: hidden; background: var(--la-color-bg-primary)' +
                  (args.page ? '; display: flex; flex-direction: column' : '')
              },
              [
                args.page === 'bp'
                  ? h(DraftPage)
                  : args.page === 'patch-notes'
                    ? h(PatchNotes)
                    : h(MemberAnalysis)
              ]
            )
          : null
    }
  })
}
export default meta

export const Analysis: StoryObj = { args: { section: 'roles' } }
export const Bp: StoryObj = { args: { page: 'bp' } }
export const PatchNotesPage: StoryObj = { args: { page: 'patch-notes' } }
