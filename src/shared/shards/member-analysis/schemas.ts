import { z } from 'zod'

import { OpponentRanksSchema } from './opponent-ranks'
import { signalFields } from './signal-fields'

export const MEMBER_ANALYSIS_CONTRACT_VERSION = 1 as const
export const MEMBER_ANALYSIS_DATA_VERSION = 5 as const

export const MemberAnalysisRoleSchema = z.enum(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])
export const MemberAnalysisSideSchema = z.enum(['Blue', 'Red'])

const nullableFiniteNumber = z.number().finite().nullable()
const signalCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

export const MemberAnalysisPlayerGameSchema = z
  .object({
    player: z.string().trim().min(1).max(96),
    accountRiotId: z.string().trim().min(1).max(129).optional(),
    // Exact match-local identity; older derived rows remain readable without it.
    participantId: z.number().int().min(1).max(10).optional(),
    // Publication-scoped identity proof and latest available match profile icon.
    // Older publications/uncertain raw associations omit both fields.
    profileIdentity: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable()
      .optional(),
    profileIconId: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .nullable()
      .optional(),
    // Main-owned current primary avatar for a match played on a bound alternate.
    primaryProfile: z
      .object({
        identity: z.string().regex(/^[a-f0-9]{64}$/),
        iconId: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
      })
      .optional(),
    role: MemberAnalysisRoleSchema,
    champion: z.string().trim().min(1).max(64),
    minutes: z.number().finite().nonnegative(),
    kills: z.number().int().nonnegative().nullable(),
    deaths: z.number().int().nonnegative().nullable(),
    assists: z.number().int().nonnegative().nullable(),
    teamKills: z.number().int().nonnegative().nullable(),
    teamDeaths: z.number().int().nonnegative().nullable(),
    damage: z.number().finite().nonnegative().nullable(),
    damageShare: nullableFiniteNumber,
    gold: z.number().finite().nonnegative().nullable(),
    goldShare: nullableFiniteNumber,
    cs: z.number().finite().nonnegative().nullable(),
    vision: z.number().finite().nonnegative().nullable(),
    // Older published results have no SGP ping total, not a recorded zero.
    pings: signalCount.nullable().optional(),
    signalCounts: z.partialRecord(z.enum(signalFields), signalCount).optional(),
    wardsPlaced: z.number().int().nonnegative().nullable(),
    wardsKilled: z.number().int().nonnegative().nullable(),
    controlWards: z.number().int().nonnegative().nullable(),
    damageTaken: z.number().finite().nonnegative().nullable(),
    takenShare: nullableFiniteNumber,
    damageMitigated: z.number().finite().nonnegative().nullable(),
    objectiveDamage: z.number().finite().nonnegative().nullable(),
    turretDamage: z.number().finite().nonnegative().nullable(),
    healTeammates: z.number().finite().nonnegative().nullable(),
    shieldTeammates: z.number().finite().nonnegative().nullable(),
    ccSeconds: z.number().finite().nonnegative().nullable(),
    soloKills: z.number().int().nonnegative().nullable(),
    fbPart: z.boolean().nullable(),
    ftPart: z.boolean().nullable(),
    kp: nullableFiniteNumber,
    gd10: nullableFiniteNumber,
    gd15: nullableFiniteNumber,
    csd15: nullableFiniteNumber,
    xpd15: nullableFiniteNumber,
    damageDiff15: nullableFiniteNumber,
    soloDiff15: nullableFiniteNumber,
    counter: nullableFiniteNumber
  })
  .strict()

export const MemberAnalysisJungleGameSchema = z
  .object({
    player: z.string().trim().min(1).max(96),
    champion: z.string().trim().min(1).max(64),
    startCamp: z.enum(['red', 'blue', 'gromp', 'wolves', 'raptors', 'krugs']).nullable(),
    startCampSide: z.enum(['blue', 'red']).nullable(),
    startCampOwn: z.boolean().nullable(),
    level3Gank: z.boolean().nullable(),
    level4Gank: z.boolean().nullable(),
    topGanks: z.number().int().nonnegative().nullable(),
    midGanks: z.number().int().nonnegative().nullable(),
    botGanks: z.number().int().nonnegative().nullable(),
    topZoneWeight: z.number().finite().nonnegative().nullable(),
    midZoneWeight: z.number().finite().nonnegative().nullable(),
    botZoneWeight: z.number().finite().nonnegative().nullable(),
    totalZoneWeight: z.number().finite().nonnegative().nullable(),
    gotFirstDragon: z.boolean().nullable(),
    dragons: z.number().int().nonnegative().nullable(),
    soloDragons: z.number().int().nonnegative().nullable(),
    firstDragonTimeSec: nullableFiniteNumber,
    voidgrubs: z.number().int().nonnegative().nullable(),
    firstVoidgrubTimeSec: nullableFiniteNumber,
    heralds: z.number().int().nonnegative().nullable(),
    firstHeraldTimeSec: nullableFiniteNumber,
    barons: z.number().int().nonnegative().nullable(),
    firstBaronTimeSec: nullableFiniteNumber
  })
  .strict()

export const MemberAnalysisEventDecisionGameSchema = z
  .object({
    killEpisodes: z.number().int().nonnegative(),
    convertedKillEpisodes: z.number().int().nonnegative(),
    killToEpicEpisodes: z.number().int().nonnegative(),
    killToTowerEpisodes: z.number().int().nonnegative(),
    conversionDelayTotalSec: z.number().finite().nonnegative(),
    conversionDelaySamples: z.number().int().nonnegative(),
    deathEpisodes: z.number().int().nonnegative(),
    highCostDeathEpisodes: z.number().int().nonnegative(),
    deathCostEpics: z.number().int().nonnegative(),
    deathCostTowers: z.number().int().nonnegative(),
    deathCostPlates: z.number().int().nonnegative(),
    deathCostPoints: z.number().finite().nonnegative(),
    shutdownBountyLost: z.number().finite().nonnegative(),
    objectivesTaken: z.number().int().nonnegative(),
    cleanObjectives: z.number().int().nonnegative(),
    wonFightObjectives: z.number().int().nonnegative(),
    evenFightObjectives: z.number().int().nonnegative(),
    lostFightObjectives: z.number().int().nonnegative(),
    objectiveFightSamples: z.number().int().nonnegative(),
    objectiveFightWins: z.number().int().nonnegative(),
    enemyObjectives: z.number().int().nonnegative(),
    tradedEnemyObjectives: z.number().int().nonnegative(),
    // A valid cross-map trade may happen up to 30 seconds before the enemy objective.
    tradeDelayTotalSec: z.number().finite(),
    tradeDelaySamples: z.number().int().nonnegative()
  })
  .strict()

export const MemberAnalysisLaneGankDeathEventSchema = z
  .object({
    victimPlayer: z.string().trim().min(1).max(96),
    victimRole: z.enum(['TOP', 'MIDDLE', 'BOTTOM', 'UTILITY']),
    victimChampion: z.string().trim().min(1).max(64),
    enemyJunglerChampion: z.string().trim().min(1).max(64),
    timestampSec: z
      .number()
      .finite()
      .min(0)
      .lt(14 * 60),
    lane: z.enum(['top', 'mid', 'bot']),
    involvement: z.enum(['killer', 'assist'])
  })
  .strict()

export const MemberAnalysisLaneGankDeathsSchema = z
  .discriminatedUnion('status', [
    z
      .object({
        methodVersion: z.literal(1),
        status: z.literal('available'),
        events: z.array(MemberAnalysisLaneGankDeathEventSchema).max(100)
      })
      .strict(),
    z
      .object({
        methodVersion: z.literal(1),
        status: z.literal('unavailable'),
        reason: z.enum(['enemy-jungler-unresolved', 'timeline-incomplete'])
      })
      .strict()
  ])
  .nullable()

export const MemberAnalysisGameSchema = z
  .object({
    gameId: z.number().int().nonnegative(),
    timestamp: z.number().int().nonnegative(),
    date: z.iso.date(),
    patch: z.string().trim().min(1).max(32),
    side: MemberAnalysisSideSchema,
    win: z.boolean(),
    duration: z.number().finite().nonnegative(),
    // Additive v5 enrichment; absent in older publications means not collected.
    teamMetrics: z
      .object({
        totalKills: z.number().int().nonnegative().nullable(),
        firstDragonTime: z.number().finite().nonnegative().nullable(),
        firstTowerTime: z.number().finite().nonnegative().nullable(),
        dragons: z.number().int().nonnegative().nullable(),
        barons: z.number().int().nonnegative().nullable(),
        dragonSouls: z.number().int().nonnegative().nullable(),
        elderDragons: z.number().int().nonnegative().nullable(),
        // Later additive key: absent means not derived yet, null means not computable.
        goldDiffEnd: nullableFiniteNumber.optional(),
        // Later additive keys: the team's own objective ownership, whoever played jungle.
        // Absent means not derived yet (readers use the jungle record); null means not
        // computable, or for firstDragon also that no team took a dragon.
        firstDragon: z.boolean().nullable().optional(),
        voidgrubs: z.number().int().nonnegative().nullable().optional(),
        heralds: z.number().int().nonnegative().nullable().optional()
      })
      .strict()
      .optional(),
    bans: z
      .object({
        own: z.array(z.number().int().positive()).max(5).nullable(),
        enemy: z.array(z.number().int().positive()).max(5).nullable()
      })
      .strict()
      .optional(),
    roster: z.string().max(512),
    sameTeamMemberCount: z.union([z.literal(3), z.literal(4)]).optional(),
    metricSemantics: z.enum(['current-v5', 'legacy-unknown']).optional(),
    // Additive, main-owned current snapshots; absent in legacy worker datasets.
    opponentRanks: OpponentRanksSchema.optional(),
    dragon15Diff: nullableFiniteNumber,
    grub15Diff: nullableFiniteNumber,
    objectiveFight15Diff: nullableFiniteNumber,
    counterMean: nullableFiniteNumber,
    upperGold15: nullableFiniteNumber,
    botGold15: nullableFiniteNumber,
    gold20Diff: nullableFiniteNumber,
    tower20Diff: nullableFiniteNumber,
    jungle: MemberAnalysisJungleGameSchema.nullable(),
    laneGankDeaths: MemberAnalysisLaneGankDeathsSchema.default(null),
    eventDecision: MemberAnalysisEventDecisionGameSchema.nullable(),
    players: z.array(MemberAnalysisPlayerGameSchema).max(10)
  })
  .strict()

export const MemberAnalysisMetaSchema = z
  .object({
    generatedAt: z.iso.datetime(),
    source: z.string().trim().min(1).max(128),
    gameCount: z.number().int().nonnegative(),
    players: z.array(z.string().trim().min(1).max(96)).max(100)
  })
  .strict()

export const MemberAnalysisPayloadSchema = z
  .object({
    contractVersion: z.literal(MEMBER_ANALYSIS_CONTRACT_VERSION),
    dataVersion: z.literal(MEMBER_ANALYSIS_DATA_VERSION),
    meta: MemberAnalysisMetaSchema,
    games: z.array(MemberAnalysisGameSchema)
  })
  .strict()
  .superRefine((payload, context) => {
    if (payload.meta.gameCount !== payload.games.length) {
      context.addIssue({
        code: 'custom',
        path: ['meta', 'gameCount'],
        message: 'gameCount must equal games.length'
      })
    }
  })

export const LegacyMemberAnalysisPayloadSchema = z
  .object({
    meta: MemberAnalysisMetaSchema,
    games: z.array(MemberAnalysisGameSchema)
  })
  .strict()

export const MemberAnalysisFiltersSchema = z
  .object({
    minimumSameTeam: z.union([z.literal(3), z.literal(4), z.literal(5)]).optional(),
    outcome: z.enum(['all', 'win', 'loss']).default('all'),
    patch: z.string().max(32).default('all'),
    dateFrom: z.union([z.literal(''), z.iso.date()]).default(''),
    dateTo: z.union([z.literal(''), z.iso.date()]).default(''),
    durationMin: z.number().finite().nonnegative().max(180).nullable().default(null),
    durationMax: z.number().finite().nonnegative().max(180).nullable().default(null),
    participant: z.string().max(96).default('all'),
    matchRole: z.union([z.literal('all'), MemberAnalysisRoleSchema]).default('all'),
    champion: z.string().max(64).default('all'),
    query: z.string().trim().max(128).default('')
  })
  .strict()
  .superRefine((filters, context) => {
    if (
      filters.durationMin !== null &&
      filters.durationMax !== null &&
      filters.durationMin > filters.durationMax
    ) {
      context.addIssue({
        code: 'custom',
        path: ['durationMax'],
        message: 'durationMax must be greater than or equal to durationMin'
      })
    }
  })

export const MemberAnalysisPaginationSchema = z
  .object({
    cursor: z.string().max(256).nullable().default(null),
    pageSize: z.number().int().min(1).max(100).default(25)
  })
  .strict()

export const MemberAnalysisJobStatusSchema = z.enum([
  'idle',
  'starting',
  'collecting',
  'indexing',
  'analyzing',
  'publishing',
  'completed',
  'failed',
  'cancelled'
])

export const MemberAnalysisCollectionAuditSchema = z
  .object({
    requestedMembers: z.number().int().nonnegative(),
    resolvedMembers: z.number().int().nonnegative(),
    memberScans: z.array(
      z
        .object({
          member: z.number().int().positive(),
          status: z.enum(['RESOLVED', 'IDENTITY_LOOKUP_FAILED']),
          historyGames: z.number().int().nonnegative(),
          pages: z.number().int().nonnegative(),
          stopReason: z.enum(['not-started', 'target-reached', 'source-exhausted', 'safety-limit'])
        })
        .strict()
    ),
    targetHistoryDepth: z.union([z.number().int().positive(), z.literal('all')]),
    scanLimitPerMember: z.number().int().positive(),
    collectionStopReason: z.enum(['target-reached', 'source-exhausted', 'safety-limit']),
    sourceUnion: z.number().int().nonnegative(),
    sourceIntersection: z.number().int().nonnegative(),
    fivePresent: z.number().int().nonnegative(),
    accountConflicts: z.number().int().nonnegative().optional(),
    accountBindingFingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    fiveSameTeam: z.number().int().nonnegative(),
    sameTeamScopeVersion: z.literal(1).optional(),
    mapEligible: z.number().int().nonnegative(),
    queueEligible: z.number().int().nonnegative(),
    roleEligible: z.number().int().nonnegative(),
    targetSelected: z.number().int().nonnegative(),
    detailSucceeded: z.number().int().nonnegative(),
    detailFetched: z.number().int().nonnegative(),
    cacheHits: z.number().int().nonnegative(),
    rawCatalog: z.number().int().nonnegative(),
    workerReceived: z.number().int().nonnegative(),
    stagingGames: z.number().int().nonnegative(),
    publishedGames: z.number().int().nonnegative(),
    opggEnabled: z.boolean().optional(),
    opggMatchups: z.number().int().nonnegative().optional(),
    opggResolved: z.number().int().nonnegative().optional()
  })
  .strict()

export const MemberAnalysisJobSchema = z
  .object({
    jobId: z.string().trim().min(1).max(64),
    status: MemberAnalysisJobStatusSchema,
    progress: z.number().finite().min(0).max(1),
    message: z.string().max(512),
    startedAt: z.iso.datetime().nullable(),
    finishedAt: z.iso.datetime().nullable(),
    checkpointAt: z.iso.datetime().nullable(),
    error: z
      .object({
        code: z.string().trim().min(1).max(64),
        message: z.string().max(512),
        diagnostic: z
          .enum([
            'collection-failed',
            'worker-failed',
            'identity-worker-unavailable',
            'identity-worker-failed',
            'identity-verification-failed',
            'publication-failed'
          ])
          .optional()
      })
      .strict()
      .nullable()
  })
  .strict()

export const MemberAnalysisErrorCodeSchema = z.enum([
  'FEATURE_DISABLED',
  'NOT_INITIALIZED',
  'INVALID_ARGUMENT',
  'WORKER_UNAVAILABLE',
  'CLIENT_UNAVAILABLE',
  'JOB_ALREADY_RUNNING',
  'JOB_NOT_FOUND',
  'CANCELLED',
  'INTERNAL_ERROR'
])

export const MemberAnalysisErrorSchema = z
  .object({
    code: MemberAnalysisErrorCodeSchema,
    message: z.string().max(512),
    retryable: z.boolean()
  })
  .strict()

const alternateAccountSchema = z
  .object({
    gameName: z.string().trim().min(1).max(96),
    tagLine: z.string().trim().min(1).max(32)
  })
  .strict()

export const MAX_MEMBER_ANALYSIS_ALTERNATE_ACCOUNTS = 3

export const MemberAnalysisMemberSchema = z
  .object({
    serverId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,64}$/),
    gameName: z.string().trim().min(1).max(96),
    tagLine: z.string().trim().min(1).max(32),
    alternateAccounts: z
      .array(alternateAccountSchema)
      .max(MAX_MEMBER_ANALYSIS_ALTERNATE_ACCOUNTS)
      .optional()
  })
  .strict()

const memberRosterSchema = z
  .array(MemberAnalysisMemberSchema)
  .max(20)
  .superRefine((members, context) => {
    const seen = new Set<string>()
    for (const [index, member] of members.entries()) {
      for (const [accountIndex, account] of [
        member,
        ...(member.alternateAccounts ?? [])
      ].entries()) {
        const key = JSON.stringify([
          member.serverId,
          account.gameName.toLowerCase(),
          account.tagLine.toLowerCase()
        ])
        if (seen.has(key)) {
          context.addIssue({
            code: 'custom',
            message: 'Duplicate Riot ID on this server',
            path: accountIndex
              ? [index, 'alternateAccounts', accountIndex - 1, 'gameName']
              : [index, 'gameName']
          })
        }
        seen.add(key)
      }
    }
  })

export const MEMBER_ANALYSIS_DEFAULT_HISTORY_TAG = 'ranked'
export const MemberAnalysisHistoryTagSchema = z
  .string()
  .regex(/^(?:ranked|normal|q_[1-9][0-9]{0,5})$/)
export const MemberAnalysisHistoryDepthSchema = z.union([
  z.literal(20),
  z.literal(50),
  z.literal(100),
  z.literal(200),
  z.literal(500),
  z.literal(1000),
  z.literal('all')
])

export const MemberAnalysisSettingsSchema = z
  .object({
    enabled: z.boolean(),
    members: memberRosterSchema,
    historyDepth: MemberAnalysisHistoryDepthSchema,
    scanLimitPerMember: z.number().int().min(100).max(5000),
    historyTag: MemberAnalysisHistoryTagSchema,
    storageLimitGiB: z.number().int().min(1).max(1000),
    opggEnabled: z.boolean(),
    // Older settings omit this UI experiment; absence is treated as disabled.
    experimentalPredictionEnabled: z.boolean().optional(),
    experimentalLpTrendEnabled: z.boolean().optional(),
    experimentalVersionTrendEnabled: z.boolean().optional()
  })
  .strict()

export const MemberAnalysisStorageStatusSchema = z
  .object({
    totalBytes: z.number().int().nonnegative(),
    rawBytes: z.number().int().nonnegative(),
    limitBytes: z.number().int().positive(),
    overLimit: z.boolean(),
    catalogGames: z.number().int().nonnegative()
  })
  .strict()

export const MemberAnalysisCleanupPreviewSchema = z
  .object({
    previewId: z.string().regex(/^[a-f0-9]{64}$/),
    createdAt: z.iso.datetime(),
    currentBytes: z.number().int().nonnegative(),
    limitBytes: z.number().int().positive(),
    reclaimableBytes: z.number().int().nonnegative(),
    gameCount: z.number().int().nonnegative()
  })
  .strict()

export const MemberAnalysisCapabilitiesSchema = z
  .object({
    contractVersion: z.literal(MEMBER_ANALYSIS_CONTRACT_VERSION),
    dataVersion: z.literal(MEMBER_ANALYSIS_DATA_VERSION),
    featureEnabled: z.boolean(),
    workerAvailable: z.boolean(),
    methods: z.array(
      z.enum([
        'getCapabilities',
        'getOverview',
        'getMatchDetails',
        'getMatchOverview',
        'getTeamfightDiagnostics',
        'getTeamfightOverviewMatch',
        'getRankObservationHistory',
        'refreshCurrentRanks',
        'cancelCurrentRankRefresh',
        'getPublishedMemberIdentities',
        'getPatchNotes',
        'getSettings',
        'updateSettings',
        'startRefresh',
        'getJob',
        'cancelJob',
        'getStorageStatus',
        'previewCleanup',
        'confirmCleanup'
      ])
    )
  })
  .strict()

export const MemberAnalysisOverviewSchema = z
  .object({
    contractVersion: z.literal(MEMBER_ANALYSIS_CONTRACT_VERSION),
    dataVersion: z.literal(MEMBER_ANALYSIS_DATA_VERSION),
    firstRun: z.boolean(),
    publicationToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32}$/)
      .nullable()
      .optional(),
    generatedAt: z.iso.datetime().nullable(),
    source: z.string().trim().min(1).max(128),
    gameCount: z.number().int().nonnegative(),
    playerCount: z.number().int().nonnegative(),
    collectionAudit: MemberAnalysisCollectionAuditSchema.nullable(),
    accountBindingsOutdated: z.boolean().optional(),
    alternateProfileIcons: z
      .array(
        z
          .object({
            member: z.string().min(3).max(129),
            account: z.string().min(3).max(129),
            iconId: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
          })
          .strict()
      )
      .max(20 * MAX_MEMBER_ANALYSIS_ALTERNATE_ACCOUNTS)
      .optional(),
    games: z.array(MemberAnalysisGameSchema),
    pagination: z.object({ nextCursor: z.string().max(256).nullable() }).strict()
  })
  .strict()

export const MemberAnalysisOverviewRequestSchema = z
  .object({
    publicationToken: z
      .string()
      .regex(/^[A-Za-z0-9_-]{32}$/)
      .optional(),
    filters: MemberAnalysisFiltersSchema.optional(),
    pagination: MemberAnalysisPaginationSchema.optional()
  })
  .strict()
  .optional()

export const MemberAnalysisUpdateSettingsRequestSchema =
  MemberAnalysisSettingsSchema.partial().strict()
export const MemberAnalysisStartRefreshRequestSchema = z
  .object({ filters: MemberAnalysisFiltersSchema.optional() })
  .strict()
  .optional()
export const MemberAnalysisJobRequestSchema = z
  .object({ jobId: z.string().trim().min(1).max(64) })
  .strict()
  .optional()
export const MemberAnalysisConfirmCleanupRequestSchema = z
  .object({ previewId: z.string().regex(/^[a-f0-9]{64}$/) })
  .strict()

export type MemberAnalysisPayload = z.infer<typeof MemberAnalysisPayloadSchema>
export type MemberAnalysisGame = z.infer<typeof MemberAnalysisGameSchema>
export type MemberAnalysisPlayerGame = z.infer<typeof MemberAnalysisPlayerGameSchema>
export type MemberAnalysisLaneGankDeathEvent = z.infer<
  typeof MemberAnalysisLaneGankDeathEventSchema
>
export type MemberAnalysisFilters = z.infer<typeof MemberAnalysisFiltersSchema>
export type MemberAnalysisSettings = z.infer<typeof MemberAnalysisSettingsSchema>
export type MemberAnalysisSettingsUpdate = z.infer<typeof MemberAnalysisUpdateSettingsRequestSchema>
export type MemberAnalysisMember = z.infer<typeof MemberAnalysisMemberSchema>
export type MemberAnalysisStorageStatus = z.infer<typeof MemberAnalysisStorageStatusSchema>
export type MemberAnalysisCleanupPreview = z.infer<typeof MemberAnalysisCleanupPreviewSchema>
export type MemberAnalysisCapabilities = z.infer<typeof MemberAnalysisCapabilitiesSchema>
export type MemberAnalysisOverview = z.infer<typeof MemberAnalysisOverviewSchema>
export type MemberAnalysisError = z.infer<typeof MemberAnalysisErrorSchema>
export type MemberAnalysisErrorCode = z.infer<typeof MemberAnalysisErrorCodeSchema>
export type MemberAnalysisJobStatus = z.infer<typeof MemberAnalysisJobStatusSchema>
export type MemberAnalysisJob = z.infer<typeof MemberAnalysisJobSchema>
export type MemberAnalysisCollectionAudit = z.infer<typeof MemberAnalysisCollectionAuditSchema>

export type MemberAnalysisResult<T> =
  { ok: true; value: T } | { ok: false; error: MemberAnalysisError }

/** Old producers lost absence through zero coercion. Nonzero raw scalar facts
 * remain readable; zero is conservatively unavailable (not declared missing).
 * Derived totals/differences cannot certify their denominator/component coverage.
 * This is a read-only conversion: raw caches and databases are never rewritten. */
export function normalizeLegacyMemberAnalysisGame(input: unknown): MemberAnalysisGame {
  const game = MemberAnalysisGameSchema.parse(input)
  game.metricSemantics = 'legacy-unknown'
  for (const row of game.players) {
    for (const key of [
      'kills',
      'deaths',
      'assists',
      'gold',
      'damage',
      'vision',
      'wardsPlaced',
      'wardsKilled',
      'controlWards',
      'damageTaken',
      'damageMitigated',
      'objectiveDamage',
      'turretDamage',
      'healTeammates',
      'shieldTeammates',
      'ccSeconds',
      'soloKills'
    ] as const) {
      if (row[key] === 0) row[key] = null
    }
    // CS was a sum of two independently zero-coerced components.
    row.cs = null
    row.teamKills = null
    row.teamDeaths = null
    row.damageShare = null
    row.goldShare = null
    row.kp = null
    if (row.fbPart === false) row.fbPart = null
    if (row.ftPart === false) row.ftPart = null
    // Nullable frame presence did not protect absent frame statistic values.
    row.gd10 = row.gd15 = row.csd15 = row.xpd15 = row.damageDiff15 = row.soloDiff15 = null
  }
  game.upperGold15 = game.botGold15 = game.gold20Diff = null
  game.dragon15Diff = game.grub15Diff = game.objectiveFight15Diff = game.tower20Diff = null
  game.eventDecision = null
  if (game.laneGankDeaths?.status === 'available')
    game.laneGankDeaths = { methodVersion: 1, status: 'unavailable', reason: 'timeline-incomplete' }
  if (game.jungle) {
    for (const key of [
      'level3Gank',
      'level4Gank',
      'topGanks',
      'midGanks',
      'botGanks',
      'topZoneWeight',
      'midZoneWeight',
      'botZoneWeight',
      'totalZoneWeight',
      'gotFirstDragon',
      'dragons',
      'soloDragons',
      'firstDragonTimeSec',
      'voidgrubs',
      'firstVoidgrubTimeSec',
      'heralds',
      'firstHeraldTimeSec',
      'barons',
      'firstBaronTimeSec'
    ] as const)
      game.jungle[key] = null
  }
  return game
}

export function migrateLegacyMemberAnalysisPayload(input: unknown): MemberAnalysisPayload {
  const legacy = LegacyMemberAnalysisPayloadSchema.parse(input)
  return MemberAnalysisPayloadSchema.parse({
    contractVersion: MEMBER_ANALYSIS_CONTRACT_VERSION,
    dataVersion: MEMBER_ANALYSIS_DATA_VERSION,
    ...legacy,
    games: legacy.games.map(normalizeLegacyMemberAnalysisGame)
  })
}
