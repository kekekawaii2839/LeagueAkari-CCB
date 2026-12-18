// Which pages each 功能介绍 card shows (design-spec §8「功能介绍卡」). Copy lives in copy.yaml,
// keyed by page id; pictures are synthetic screenshots in images/<dark|light>/<image>.webp.

export const FEATURE_INTRO_SECTION_CARD_IDS = [
  'roles',
  'champions',
  'jungle',
  'lp-trend',
  'pairs',
  'synergy',
  'team-metrics',
  'teamfight',
  'early',
  'prediction',
  'opponent-ranks',
  'champion-tier',
  'scatter',
  'conditional-metrics',
  'version-trend',
  'matches'
] as const

export type FeatureIntroSectionCardId = (typeof FEATURE_INTRO_SECTION_CARD_IDS)[number]
export type FeatureIntroPageTarget = 'member-analysis' | 'bp' | 'patch-notes'
export type FeatureIntroCardId =
  'overview' | 'member-analysis' | 'bp' | 'patch-notes' | FeatureIntroSectionCardId

/** The BP 推荐 notification shown once in champ select; remembered with the cards. */
export const FEATURE_INTRO_CHAMP_SELECT_HINT_ID = 'bp-champ-select-hint'

export interface FeatureIntroPage {
  /** Copy key under text.* (and heading.* when the page has a heading). */
  id: string
  /** Whose name the page shows: a page of the app. */
  subject: FeatureIntroPageTarget | FeatureIntroSectionCardId
  image: string
  heading: boolean
  /** Only on the overview: the page the 「打开…」 button goes to. */
  open?: FeatureIntroPageTarget
}

const page = (
  subject: FeatureIntroPage['subject'],
  id: string,
  options: { heading?: boolean; image?: string; open?: FeatureIntroPageTarget } = {}
): FeatureIntroPage => ({
  id,
  subject,
  image: options.image ?? id,
  heading: options.heading ?? false,
  open: options.open
})

export const FEATURE_INTRO_CARDS: Readonly<
  Record<FeatureIntroCardId, readonly FeatureIntroPage[]>
> = {
  overview: [
    page('member-analysis', 'overview-member-analysis', {
      image: 'roles-chart',
      open: 'member-analysis'
    }),
    page('bp', 'overview-bp', { image: 'bp-cards', open: 'bp' }),
    page('patch-notes', 'overview-patch-notes', { image: 'patch-notes', open: 'patch-notes' })
  ],
  'member-analysis': [
    page('member-analysis', 'shell-tabs', { heading: true, image: 'ma-tabs' }),
    page('member-analysis', 'shell-filters', { heading: true, image: 'ma-filters' })
  ],
  roles: [
    page('roles', 'roles-chart', { heading: true }),
    page('roles', 'roles-table', { heading: true })
  ],
  champions: [
    page('champions', 'champions-pool'),
    page('champions', 'champions-detail', { heading: true })
  ],
  jungle: [
    page('jungle', 'jungle-groups', { heading: true }),
    page('jungle', 'jungle-rings', { heading: true })
  ],
  'lp-trend': [page('lp-trend', 'lp-trend')],
  pairs: [page('pairs', 'pairs-table'), page('pairs', 'pairs-detail', { heading: true })],
  synergy: [page('synergy', 'synergy-list'), page('synergy', 'synergy-reading', { heading: true })],
  'team-metrics': [page('team-metrics', 'team-metrics')],
  teamfight: [
    page('teamfight', 'teamfight-table'),
    page('teamfight', 'teamfight-groups', { heading: true })
  ],
  early: [page('early', 'early')],
  prediction: [page('prediction', 'prediction')],
  'opponent-ranks': [page('opponent-ranks', 'opponent-ranks')],
  'champion-tier': [
    page('champion-tier', 'champion-tier-list'),
    page('champion-tier', 'champion-tier-detail', { heading: true })
  ],
  scatter: [
    page('scatter', 'scatter-chart'),
    page('scatter', 'scatter-modes', { heading: true }),
    page('scatter', 'scatter-linked', { heading: true })
  ],
  'conditional-metrics': [
    page('conditional-metrics', 'conditional-sentence'),
    page('conditional-metrics', 'conditional-combine', { heading: true })
  ],
  'version-trend': [page('version-trend', 'version-trend')],
  matches: [page('matches', 'matches-list'), page('matches', 'matches-scope', { heading: true })],
  bp: [page('bp', 'bp-cards', { heading: true }), page('bp', 'bp-adjust', { heading: true })],
  'patch-notes': [page('patch-notes', 'patch-notes')]
}

export function isFeatureIntroSectionCard(value: string): value is FeatureIntroSectionCardId {
  return (FEATURE_INTRO_SECTION_CARD_IDS as readonly string[]).includes(value)
}

export interface FeatureIntroSession {
  /** Cards this showing covers; all of them count as seen once it opens. */
  cardIds: readonly FeatureIntroCardId[]
  pages: readonly FeatureIntroPage[]
  index: number
}

/**
 * The first 组排分析 sub-page card also introduces the shell (tabs, shared filters), as one
 * dialog rather than two in a row.
 */
export function composeFeatureIntroSession(
  cardId: FeatureIntroCardId,
  seen: ReadonlySet<string>
): FeatureIntroSession {
  const shellFirst = isFeatureIntroSectionCard(cardId) && !seen.has('member-analysis')
  return {
    cardIds: shellFirst ? ['member-analysis', cardId] : [cardId],
    pages: shellFirst
      ? [...FEATURE_INTRO_CARDS['member-analysis'], ...FEATURE_INTRO_CARDS[cardId]]
      : FEATURE_INTRO_CARDS[cardId],
    index: 0
  }
}

/** Every picture the cards use, for the asset check. */
export const FEATURE_INTRO_IMAGE_IDS = [
  ...new Set(Object.values(FEATURE_INTRO_CARDS).flatMap((pages) => pages.map((p) => p.image)))
]
