import {
  MEMBER_ANALYSIS_DATA_VERSION,
  type MemberAnalysisGame,
  type MemberAnalysisRankObservationHistoryPage,
  type MemberAnalysisRankObservationHistoryRequest
} from '@shared/shards/member-analysis'
import type {
  TeamfightDiagnostics,
  TeamfightKill,
  TeamfightOverviewMatch
} from '@shared/shards/member-analysis/teamfight'
import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { getCurrentInstance, h, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import MemberAnalysisSettings from '@main-window/components/settings-modal/MemberAnalysisSettings.vue'
import { useMemberAnalysisStore } from '@main-window/shards/member-analysis/store'
import DraftPage from '@main-window/views/champion-pool/DraftPage.vue'
import PatchNotes from '@main-window/views/patch-notes/PatchNotes.vue'

import MemberAnalysis from '../MemberAnalysis.vue'
import MemberAnalysisDesignSample from './MemberAnalysisDesignSample.vue'

// Only generated synthetic observations. No main-process service or player data is accessed.
const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const

export function teamfightDiagnostics(gameId: number): TeamfightDiagnostics {
  if (gameId % 4 === 0) return { status: 'unavailable', reason: 'timeline-missing' }
  const x = 9700
  const startMs = 1_458_000
  const kills: TeamfightKill[] = [
    {
      timestampMs: startMs,
      position: { x, y: 4200 },
      killerId: 7,
      victimId: 4,
      assistIds: [6, 8],
      team: 200,
      gapMs: 65_000,
      distance: 3100
    },
    {
      timestampMs: startMs + 6000,
      position: { x: x + 300, y: 4200 },
      killerId: 2,
      victimId: 7,
      assistIds: [3, 5],
      team: 100,
      gapMs: 6000,
      distance: 300
    },
    {
      timestampMs: startMs + 13_000,
      position: { x: x + 550, y: 4200 },
      killerId: 3,
      victimId: 8,
      assistIds: [2],
      team: 100,
      gapMs: 7000,
      distance: 250
    }
  ]
  return {
    status: 'ready',
    participants: [86, 62, 61, 145, 117, 89, 254, 103, 81, 22].map((championId, index) => ({
      id: index + 1,
      team: index < 5 ? 100 : 200,
      championId
    })),
    skippedKillEvents: gameId % 7 === 0 ? 1 : 0,
    candidates: [
      {
        id: 1,
        startMs: 1_393_000,
        endMs: 1_393_000,
        zone: 'mid',
        accepted: false,
        rejectionReasons: ['too-few-blue', 'too-few-red', 'too-few-total'],
        blueParticipants: [1],
        redParticipants: [6],
        blueKills: 1,
        redKills: 0,
        unattributedKills: 0,
        kills: [
          {
            timestampMs: 1_393_000,
            position: { x: 6600, y: 4200 },
            killerId: 1,
            victimId: 6,
            assistIds: [],
            team: 100,
            gapMs: null,
            distance: null
          }
        ],
        resources: []
      },
      {
        id: 2,
        startMs,
        endMs: startMs + 13_000,
        zone: 'bottom-side',
        accepted: true,
        rejectionReasons: [],
        blueParticipants: [2, 3, 4, 5],
        redParticipants: [6, 7, 8],
        blueKills: 2,
        redKills: 1,
        unattributedKills: 0,
        kills,
        resources: [
          {
            timestampMs: startMs + 31_000,
            type: 'DRAGON',
            team: 200,
            position: { x, y: 4100 },
            distance: 100
          }
        ]
      }
    ]
  }
}

function teamfightOverviewMatch(gameId: number): TeamfightOverviewMatch {
  if (gameId % 4 === 0) return { status: 'unavailable', reason: 'timeline-missing' }
  const blue = [1, 2, 3, 4, 5]
  const red = [6, 7, 8, 9, 10]
  return {
    status: 'ready',
    blueParticipantIds: blue,
    redParticipantIds: red,
    skippedKillEvents: gameId % 7 === 0 ? 1 : 0,
    waves:
      gameId % 9 === 0
        ? []
        : [
            {
              startMs: 724_000,
              zone: 'bottom-side',
              participantIds: [2, 4, 5, 7, 9, 10],
              blueKills: 1 + (gameId % 3),
              redKills: 2,
              unattributedKills: 0,
              resources: [{ timestampMs: 738_000, kind: 'dragon', team: gameId % 3 ? 100 : 200 }]
            },
            {
              startMs: 1_458_000,
              zone: 'mid',
              participantIds: [1, 2, 3, 5, 6, 7, 8, 10],
              blueKills: 3,
              redKills: gameId % 4,
              unattributedKills: gameId % 11 === 0 ? 1 : 0,
              resources: []
            },
            {
              startMs: 1_678_000,
              zone: 'top-side',
              participantIds: [1, 2, 4, 6, 7, 9],
              blueKills: 1,
              redKills: 1 + (gameId % 4),
              unattributedKills: 0,
              resources: [
                { timestampMs: 1_697_000, kind: 'baron', team: gameId % 5 ? 200 : null },
                { timestampMs: 1_711_000, kind: 'tower', team: 100 }
              ]
            }
          ]
  }
}

function rankHistory({
  memberSlot,
  accountIndex = 0,
  queue
}: MemberAnalysisRankObservationHistoryRequest): MemberAnalysisRankObservationHistoryPage {
  const levels = accountIndex ? [34, 62, 47, 73, 68] : [19, 15, 39, 52, 57]
  return {
    memberSlot,
    accountIndex,
    serverId: 'TEST',
    status: 'available',
    identityResolvedAt: '2026-01-15T00:00:00.000Z',
    identityKey: (accountIndex ? 'a' : 'b').repeat(64),
    queue,
    source: 'SGP leagues-ledge query-time observations',
    coverage: 'successful-query-observations-only',
    points: levels.map((leaguePoints, index) => ({
      fetchedAt: new Date(Date.UTC(2026, 0, 16 + index, accountIndex ? 18 : 12)).toISOString(),
      queueRank: { status: 'ranked', rank: { tier: 'GOLD', division: 'III', leaguePoints } }
    })),
    pagination: { nextCursor: null }
  }
}

// Dense synthetic roster: 12 members (three with an alternate), ~1200 query-time
// observations, clustered play sessions, long flat runs and several cursor pages.
const denseLpMembers = Array.from({ length: 12 }, (_, index) => ({
  serverId: 'TEST',
  gameName: `合成成员${index + 1}`,
  tagLine: 'TEST_ONLY',
  ...([2, 7, 9].includes(index)
    ? { alternateAccounts: [{ gameName: `合成小号${index + 1}`, tagLine: 'TEST_ONLY' }] }
    : {})
}))

function denseRankObservations(memberSlot: number, accountIndex: number) {
  let seed = memberSlot * 7919 + accountIndex * 104729
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const start = Date.UTC(2026, 9, 13, 14)
  const end = Date.UTC(2026, 11, 12, 7, 32)
  // Shared collection moments: sessions of several matches a few times a week.
  const moments: number[] = []
  let session = 0
  for (let time = start; time < end; time += 26 * 3600_000 + session++ * 3_100_000)
    for (let game = 0; game < 2 + (session % 6); game++) moments.push(time + game * 38 * 60_000)
  moments.push(end)
  let coordinate = Math.round(150 + random() * 1600)
  const playsIn = (index: number) => random() < (index % 9 === 0 ? 0.15 : 0.35)
  return moments.map((time, index) => {
    if (playsIn(index)) coordinate += Math.round((random() < 0.52 ? 1 : -1) * (14 + random() * 10))
    coordinate = Math.min(2799, Math.max(0, coordinate))
    const tier = (['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'] as const)[
      Math.floor(coordinate / 400)
    ]
    const division = (['IV', 'III', 'II', 'I'] as const)[Math.floor((coordinate % 400) / 100)]
    return {
      fetchedAt: new Date(time).toISOString(),
      queueRank:
        memberSlot === 5 && index % 41 === 7
          ? ({ status: 'missing', rank: null } as const)
          : ({
              status: 'ranked',
              rank: { tier, division, leaguePoints: coordinate % 100 }
            } as const)
    }
  })
}

export function denseRankHistory({
  memberSlot,
  accountIndex = 0,
  queue,
  pageSize = 100,
  cursor = null
}: MemberAnalysisRankObservationHistoryRequest): MemberAnalysisRankObservationHistoryPage {
  const newestFirst = denseRankObservations(memberSlot, accountIndex).reverse()
  const offset = cursor ? Number(cursor) : 0
  const next = offset + pageSize
  return {
    memberSlot,
    accountIndex,
    serverId: 'TEST',
    status: 'available',
    identityResolvedAt: '2026-10-13T00:00:00.000Z',
    identityKey: String(memberSlot * 10 + accountIndex).padStart(64, '0'),
    queue,
    source: 'SGP leagues-ledge query-time observations',
    coverage: 'successful-query-observations-only',
    points: newestFirst.slice(offset, next),
    pagination: { nextCursor: next < newestFirst.length ? String(next).padStart(32, '0') : null }
  }
}

function games(): MemberAnalysisGame[] {
  return Array.from({ length: 30 }, (_, index) => {
    const players = roles.map((role, slot) => ({
      player: `Member ${((index + slot) % 5) + 1}#TEST`,
      role,
      champion: [
        ['Garen', 'Shen', 'Ornn'],
        ['Vi', 'LeeSin', 'JarvanIV'],
        ['Ahri', 'Viktor', 'Orianna'],
        ['Ashe', 'Jinx', 'Caitlyn'],
        ['Lulu', 'Nami', 'Thresh']
      ][slot][[0, 0, 0, 1, 1, 2][Math.floor(index / 5)]],
      minutes: 30,
      kills: slot + 1,
      deaths: index % 4,
      assists: 6,
      teamKills: 15,
      teamDeaths: (index % 4) * 5,
      damage: 10000 + slot * 1000,
      damageShare: 0.2,
      gold: 12000,
      goldShare: 0.2,
      cs: 100 + slot * 20,
      vision: 20,
      wardsPlaced: 6,
      wardsKilled: 2,
      controlWards: 2,
      damageTaken: 15000,
      takenShare: 0.2,
      damageMitigated: 10000,
      objectiveDamage: 3000,
      turretDamage: 1500,
      healTeammates: 0,
      shieldTeammates: 0,
      ccSeconds: 10,
      soloKills: 0,
      fbPart: false,
      ftPart: false,
      kp: 0.4,
      gd10: ((index % 7) - 3) * 100,
      gd15: index % 6 === 0 ? null : ((index % 7) - 3) * 200,
      csd15: (index % 8) - 4,
      xpd15: 150,
      damageDiff15: 250,
      soloDiff15: 0,
      counter: null
    }))
    return {
      gameId: index + 1,
      timestamp: Date.UTC(2026, 0, 1 + index),
      date: `2026-01-${String(index + 1).padStart(2, '0')}`,
      patch: '26.1',
      side: index % 2 ? 'Red' : 'Blue',
      win: index % 3 !== 0,
      duration: 1800,
      roster: players.map((p) => p.player).join(' + '),
      players,
      dragon15Diff: 0,
      grub15Diff: 1,
      objectiveFight15Diff: 0,
      counterMean: null,
      upperGold15: 500,
      botGold15: 0,
      gold20Diff: ((index % 7) - 3) * 300,
      tower20Diff: 0,
      // Only the end gold difference is synthetic; other team enrichment stays unknown.
      teamMetrics: {
        totalKills: null,
        firstDragonTime: null,
        firstTowerTime: null,
        dragons: null,
        barons: null,
        dragonSouls: null,
        elderDragons: null,
        goldDiffEnd:
          index % 6 === 5 ? null : (index % 3 !== 0 ? 1 : -1) * (1500 + (index % 5) * 700)
      },
      jungle: {
        player: players[1].player,
        champion: players[1].champion,
        startCamp: index % 3 ? 'blue' : 'red',
        startCampSide: 'blue',
        startCampOwn: true,
        level3Gank: false,
        level4Gank: true,
        topGanks: 0,
        midGanks: 1,
        botGanks: 2,
        topZoneWeight: 2,
        midZoneWeight: 3,
        botZoneWeight: 5,
        totalZoneWeight: 10,
        gotFirstDragon: true,
        dragons: 2,
        soloDragons: 0,
        firstDragonTimeSec: 390,
        voidgrubs: 3,
        firstVoidgrubTimeSec: 430,
        heralds: 1,
        firstHeraldTimeSec: 930,
        barons: 0,
        firstBaronTimeSec: null
      },
      laneGankDeaths:
        index % 5 === 0
          ? { methodVersion: 1, status: 'unavailable', reason: 'timeline-incomplete' }
          : {
              methodVersion: 1,
              status: 'available',
              events:
                index % 3 === 0
                  ? []
                  : [
                      {
                        victimPlayer: players[0].player,
                        victimRole: 'TOP',
                        victimChampion: 'Garen',
                        enemyJunglerChampion: 'Vi',
                        timestampSec: 210,
                        lane: 'top',
                        involvement: 'assist'
                      }
                    ]
            },
      eventDecision: {
        killEpisodes: 4,
        convertedKillEpisodes: 2,
        killToEpicEpisodes: 1,
        killToTowerEpisodes: 1,
        conversionDelayTotalSec: 60,
        conversionDelaySamples: 2,
        deathEpisodes: 2,
        highCostDeathEpisodes: 1,
        deathCostEpics: 1,
        deathCostTowers: 0,
        deathCostPlates: 0,
        deathCostPoints: 2,
        shutdownBountyLost: 0,
        objectivesTaken: 4,
        cleanObjectives: 2,
        wonFightObjectives: 1,
        evenFightObjectives: 0,
        lostFightObjectives: 0,
        objectiveFightSamples: 1,
        objectiveFightWins: 1,
        enemyObjectives: 2,
        tradedEnemyObjectives: 1,
        tradeDelayTotalSec: 40,
        tradeDelaySamples: 1
      }
    }
  })
}

const meta: Meta = {
  title: 'Member Analysis/Audit',
  // Fixture helpers shared with FeatureIntroCapture.stories.ts; not stories themselves.
  excludeStories: ['teamfightDiagnostics', 'denseRankHistory'],
  parameters: { akariStoryPanelMaxWidth: '100%' },
  render: (args) => ({
    setup() {
      const instance = getCurrentInstance()!
      const store = useMemberAnalysisStore()
      store.loading = false
      store.error = null
      store.job = null
      store.settingsDrawerVisible = false
      store.resetFilters()
      store.sampleSize = 50
      store.analysisSide = 'all'
      store.sideBreakdown = false
      store.settings = {
        enabled: true,
        members: Array.from({ length: 5 }, (_, i) => ({
          serverId: 'TEST',
          gameName: `Member ${i + 1}`,
          tagLine: 'TEST'
        })),
        historyDepth: 100,
        scanLimitPerMember: 2000,
        historyTag: 'ranked',
        storageLimitGiB: 10,
        opggEnabled: false
      }
      if (args.sampleState === 'lpDense') {
        store.settings.experimentalLpTrendEnabled = true
        store.settings.members = denseLpMembers
      }
      if (args.sampleState === 'lpAccounts') {
        store.settings.experimentalLpTrendEnabled = true
        store.settings.members = [
          {
            serverId: 'TEST',
            gameName: '合成大号',
            tagLine: 'TEST_ONLY',
            alternateAccounts: [{ gameName: '合成小号', tagLine: 'TEST_ONLY' }]
          }
        ]
      }
      store.capabilities = {
        contractVersion: 1,
        dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
        featureEnabled: true,
        workerAvailable: false,
        methods:
          args.sampleState === 'teamfight'
            ? ['getTeamfightDiagnostics', 'getTeamfightOverviewMatch']
            : []
      }
      store.overview = {
        contractVersion: 1,
        dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
        firstRun: false,
        source: '合成测试数据',
        generatedAt: '2026-01-31T00:00:00Z',
        gameCount: 30,
        playerCount: 5,
        collectionAudit: {
          requestedMembers: 5,
          resolvedMembers: 5,
          memberScans: [],
          targetHistoryDepth: 100,
          scanLimitPerMember: 2000,
          collectionStopReason: 'source-exhausted',
          sourceUnion: 30,
          sourceIntersection: 30,
          fivePresent: 30,
          fiveSameTeam: 30,
          mapEligible: 30,
          queueEligible: 30,
          roleEligible: 30,
          targetSelected: 30,
          detailSucceeded: 30,
          detailFetched: 30,
          cacheHits: 0,
          rawCatalog: 30,
          workerReceived: 30,
          stagingGames: 30,
          publishedGames: 30
        },
        games: games(),
        pagination: { nextCursor: null }
      }
      // Status fixtures: every IPC call either never settles or fails (synthetic, no service).
      const statusFixture = args.sampleState === 'pending' || args.sampleState === 'failed'
      if (statusFixture) {
        store.settings.experimentalLpTrendEnabled = true
        store.settings.experimentalVersionTrendEnabled = true
        store.capabilities.methods = ['getTeamfightDiagnostics', 'getTeamfightOverviewMatch']
      }
      if (args.sampleState === 'teamfight' || statusFixture) {
        for (const game of store.overview.games) {
          for (const [index, player] of game.players.entries()) {
            player.participantId =
              game.gameId % 13 === 0 ? undefined : index + (game.side === 'Blue' ? 1 : 6)
          }
        }
      }
      if (args.sampleState === 'conditionalMetrics') {
        store.capabilities.workerAvailable = true
        if (store.overview.collectionAudit) store.overview.collectionAudit.sameTeamScopeVersion = 1
        for (const game of store.overview.games) {
          for (const player of game.players) {
            player.gd15 =
              player.role !== 'TOP'
                ? 0
                : game.gameId % 6 === 0
                  ? null
                  : ((game.gameId % 5) - 1) * 400
          }
          game.tower20Diff = game.gameId % 7 === 0 ? null : (game.gameId % 3) - 1
          game.dragon15Diff = game.gameId % 4 === 0 ? null : (game.gameId % 5) - 2
        }
      }
      if (args.sampleState === 'boundary') {
        const longName = '合成成员五号用于测试完整长名称'
        store.settings.members[4].gameName = longName
        for (const game of store.overview.games) {
          for (const player of game.players) {
            const slot = Number(player.player.match(/Member (\d)/)?.[1])
            player.gd15 =
              slot === 1
                ? null
                : slot === 2
                  ? 0
                  : slot === 3
                    ? -2400
                    : slot === 4
                      ? 4000
                      : game.gameId <= 5
                        ? 120
                        : null
            player.kp =
              slot === 1 ? null : slot === 2 ? 0 : slot === 3 ? 0.25 : slot === 4 ? 1 : 0.5
            if (slot === 5) player.player = `${longName}#TEST`
          }
          game.roster = game.players.map((player) => player.player).join(' + ')
        }
      }
      if (args.sampleState === 'manyHeroes') {
        for (const game of store.overview.games) {
          if (game.gameId <= 10) continue
          for (const player of game.players) {
            if (player.role === 'TOP')
              player.champion = ['Garen', 'Shen', 'Ornn', 'Darius', 'Sett'][
                Math.floor((game.gameId - 1) / 5) % 5
              ]
          }
        }
      }
      if (args.sampleState === 'unevenHeroes') {
        const names = [
          'Member 1',
          '合成成员名称较长用于排版检查',
          'Member 3',
          'Member 4',
          'Member 5'
        ]
        store.settings.members.forEach((member, index) => {
          member.gameName = names[index]
        })
        const choices = ['Garen', 'Shen', 'Ornn', 'Darius', 'Sett', 'Ashe', 'Ahri', 'Vi']
        store.overview.games.forEach((game, index) => {
          game.players.forEach((player, slot) => {
            const member = store.settings!.members[slot]
            player.player = `${member.gameName}#${member.tagLine}`
            // Mostly fixed lanes; occasional swaps and uneven hero pools.
            player.role = roles[index % 7 === 0 && slot < 2 ? 1 - slot : slot]
            player.champion =
              choices[slot === 0 ? 0 : slot === 1 ? index % choices.length : index % (slot + 1)]
          })
          game.roster = game.players.map((player) => player.player).join(' + ')
        })
      }
      if (args.sampleState === 'mixed') {
        const substitute = { serverId: 'TEST', gameName: 'Member 6', tagLine: 'TEST' }
        store.settings.members.push(substitute)
        for (const game of store.overview.games) {
          if (game.gameId % 3 !== 0) continue
          const player = game.players.find(
            (player) => player.player.split('#')[0] === store.settings!.members[4].gameName
          )!
          player.player = `${substitute.gameName}#${substitute.tagLine}`
          game.roster = game.players.map((player) => player.player).join(' + ')
        }
      }
      if (args.sampleState === 'empty') store.filters.query = 'synthetic-no-match'
      if (args.sampleState === 'settingsSuccess') {
        store.settings.storageLimitGiB = 2
        store.storageStatus = {
          totalBytes: 3 * 1024 ** 3,
          rawBytes: 2 * 1024 ** 3,
          limitBytes: 2 * 1024 ** 3,
          overLimit: true,
          catalogGames: 30
        }
      }
      if (['refresh', 'refreshFailure'].includes(args.sampleState))
        store.capabilities.workerAvailable = true
      const syntheticJob = (status: 'collecting' | 'cancelled' | 'failed') => ({
        jobId: 'synthetic-ui-job',
        status,
        progress: status === 'collecting' ? 0.35 : 0,
        message: 'Synthetic UI state',
        startedAt: '2026-01-31T00:00:00Z',
        finishedAt: null,
        checkpointAt: null,
        error:
          status === 'failed' ? { code: 'PIPELINE_FAILED', message: 'Synthetic failure' } : null
      })
      const unavailable = async () => ({
        ok: false,
        error: { code: 'WORKER_UNAVAILABLE', retryable: false, message: 'Synthetic preview only' }
      })
      const statusInstance = new Proxy(
        {},
        {
          get: (_, key) =>
            key === 'then'
              ? undefined
              : () =>
                  args.sampleState === 'pending'
                    ? new Promise(() => {})
                    : Promise.resolve({
                        ok: false,
                        error: { code: 'INTERNAL_ERROR', retryable: true, message: 'Synthetic' }
                      })
        }
      )
      instance.appContext.config.globalProperties.$akariManager = {
        getInstance: () =>
          statusFixture
            ? statusInstance
            : {
                reload: unavailable,
                getTeamfightDiagnostics: async (id: number) =>
                  args.sampleState === 'teamfight'
                    ? { ok: true, value: teamfightDiagnostics(id) }
                    : unavailable(),
                getTeamfightOverviewMatch: async (id: number) =>
                  args.sampleState === 'teamfight' && id % 17 !== 0
                    ? { ok: true, value: teamfightOverviewMatch(id) }
                    : unavailable(),
                getRankObservationHistory: async (
                  request: MemberAnalysisRankObservationHistoryRequest
                ) =>
                  args.sampleState === 'lpAccounts'
                    ? { ok: true, value: rankHistory(request) }
                    : args.sampleState === 'lpDense'
                      ? { ok: true, value: denseRankHistory(request) }
                      : unavailable(),
                startRefresh: async () => {
                  if (!['refresh', 'refreshFailure'].includes(args.sampleState))
                    return unavailable()
                  store.job = syntheticJob(
                    args.sampleState === 'refreshFailure' ? 'failed' : 'collecting'
                  )
                  return { ok: true, value: store.job }
                },
                cancelRefresh: async () => {
                  if (args.sampleState !== 'refresh') return unavailable()
                  store.job = syntheticJob('cancelled')
                  return { ok: true, value: store.job }
                },
                // UI-only success fixtures: never invoke IPC, storage or a real cleanup.
                updateSettings: async (settings: NonNullable<typeof store.settings>) => {
                  if (args.sampleState !== 'settingsSuccess') return unavailable()
                  store.settings = {
                    ...settings,
                    members: settings.members.map((member) => ({ ...member }))
                  }
                  return { ok: true, value: store.settings }
                },
                previewCleanup: async () => {
                  if (args.sampleState !== 'settingsSuccess') return unavailable()
                  store.cleanupPreview = {
                    previewId: '0'.repeat(64),
                    createdAt: '2026-01-31T00:00:00Z',
                    currentBytes: 3 * 1024 ** 3,
                    limitBytes: 2 * 1024 ** 3,
                    reclaimableBytes: 1024 ** 3,
                    gameCount: 10
                  }
                  return { ok: true, value: store.cleanupPreview }
                },
                confirmCleanup: async () => {
                  if (args.sampleState !== 'settingsSuccess') return unavailable()
                  store.cleanupPreview = null
                  store.storageStatus = {
                    totalBytes: 2 * 1024 ** 3,
                    rawBytes: 1024 ** 3,
                    limitBytes: 2 * 1024 ** 3,
                    overLimit: false,
                    catalogGames: 20
                  }
                  return { ok: true, value: store.storageStatus }
                }
              }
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
      const ready = ref(false)
      void router
        .push(
          args.sampleState === 'lpAccounts' || args.sampleState === 'lpDense'
            ? '/member-analysis/lp-trend'
            : args.sampleState === 'teamfight'
              ? '/member-analysis/teamfight'
              : args.sampleState === 'conditionalMetrics'
                ? '/member-analysis/conditional-metrics'
                : '/member-analysis/roles'
        )
        .then(() => {
          ready.value = true
        })
      return () =>
        ready.value
          ? h(
              'div',
              {
                style:
                  'height: calc(100vh - 48px); min-height: 400px' +
                  (args.page ? '; display: flex; flex-direction: column' : '')
              },
              [
                args.page === 'bp'
                  ? h(DraftPage)
                  : args.page === 'patch-notes'
                    ? h(PatchNotes)
                    : args.settingsPanel
                      ? h(MemberAnalysisSettings, { active: true })
                      : h(args.designSample ? MemberAnalysisDesignSample : MemberAnalysis)
              ]
            )
          : null
    }
  })
}
export default meta
export const Populated: StoryObj = {}

export const DesignSample: StoryObj = { args: { designSample: true } }

export const DesignSampleBoundary: StoryObj = {
  args: { designSample: true, sampleState: 'boundary' }
}
export const DesignSampleEmpty: StoryObj = { args: { designSample: true, sampleState: 'empty' } }

export const PopulatedBoundary: StoryObj = { args: { sampleState: 'boundary' } }
export const FilteredEmpty: StoryObj = { args: { sampleState: 'empty' } }

export const MixedRoster: StoryObj = { args: { sampleState: 'mixed' } }

export const ManyHeroes: StoryObj = { args: { sampleState: 'manyHeroes' } }

export const SettingsSuccess: StoryObj = {
  args: { sampleState: 'settingsSuccess', settingsPanel: true }
}
export const SettingsFailure: StoryObj = {
  args: { sampleState: 'settingsFailure', settingsPanel: true }
}

export const RefreshLifecycle: StoryObj = { args: { sampleState: 'refresh' } }
export const RefreshFailure: StoryObj = { args: { sampleState: 'refreshFailure' } }

export const UnevenHeroes: StoryObj = { args: { sampleState: 'unevenHeroes' } }

export const LpAccounts: StoryObj = { args: { sampleState: 'lpAccounts' } }

export const LpDenseRoster: StoryObj = { args: { sampleState: 'lpDense' } }

export const TeamfightDebug: StoryObj = { args: { sampleState: 'teamfight' } }

export const ConditionalMetrics: StoryObj = { args: { sampleState: 'conditionalMetrics' } }

// Loading and read-failure states on every page: IPC never settles, or always fails.
export const StatesPending: StoryObj = { args: { sampleState: 'pending' } }
export const StatesFailed: StoryObj = { args: { sampleState: 'failed' } }
export const BpPending: StoryObj = { args: { sampleState: 'pending', page: 'bp' } }
export const BpFailed: StoryObj = { args: { sampleState: 'failed', page: 'bp' } }
export const PatchNotesPending: StoryObj = {
  args: { sampleState: 'pending', page: 'patch-notes' }
}
export const PatchNotesFailed: StoryObj = { args: { sampleState: 'failed', page: 'patch-notes' } }
