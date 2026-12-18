import type { JungleCompositionId } from './table'

type CopyKey = string

export type CompositionDisplay = {
  title: CopyKey
  center: CopyKey
  help: CopyKey
  /** Lane rings sort by their three-lane total from the center slot. */
  centerSortable: boolean
  segments: { key: string; label: CopyKey; color: string }[]
}

// Ownership and lanes avoid blue/red so they never read as map sides; the
// red/blue buff camps keep their natural colors.
const laneColors = ['var(--ma-series-3)', 'var(--ma-series-6)', 'var(--ma-series-1)']

export const compositionDisplay: Record<JungleCompositionId, CompositionDisplay> = {
  ownership: {
    title: 'ownership',
    center: 'centerGames',
    help: 'helpOwnership',
    centerSortable: false,
    segments: [
      { key: 'own', label: 'own', color: 'var(--ma-series-1)' },
      { key: 'invade', label: 'invade', color: 'var(--ma-series-3)' }
    ]
  },
  camps: {
    title: 'campsTitle',
    center: 'centerGames',
    help: 'helpCamps',
    centerSortable: false,
    segments: [
      { key: 'red', label: 'camp0', color: 'var(--ma-red)' },
      { key: 'blue', label: 'camp1', color: 'var(--ma-blue)' },
      { key: 'gromp', label: 'camp2', color: 'var(--ma-series-1)' },
      { key: 'raptors', label: 'camp3', color: 'var(--ma-series-3)' },
      { key: 'wolves', label: 'camp4', color: 'var(--ma-series-6)' },
      { key: 'krugs', label: 'camp5', color: 'var(--ma-series-5)' }
    ]
  },
  zones: {
    title: 'zonesTitle',
    center: 'centerGames',
    help: 'helpZones',
    centerSortable: false,
    segments: ['top', 'mid', 'bot'].map((key, index) => ({
      key,
      label: key,
      color: laneColors[index]
    }))
  },
  lanes: {
    title: 'lanesTitle',
    center: 'centerTotal',
    help: 'helpLanes',
    centerSortable: true,
    segments: ['top', 'mid', 'bot'].map((key, index) => ({
      key,
      label: ['laneTop', 'laneMid', 'laneBot'][index],
      color: laneColors[index]
    }))
  }
}

/** One item per ring segment; excluded games are a note below the ring. */
export const compositionItemCount = (id: JungleCompositionId) =>
  compositionDisplay[id].segments.length

const textWidth = (text: string, cjk: number, latin: number) =>
  [...text].reduce((width, character) => width + (character.charCodeAt(0) > 127 ? cjk : latin), 0)

/** The ring slot also holds the 12px center caption in the header. */
export const compositionCenterWidth = (caption: string) =>
  Math.max(44, textWidth(caption, 12, 7) + 8)

/**
 * Column width: ring slot + an equal grid track per item. A track fits its 12px
 * legend label (dot, gap and button padding) or a 14px whole-percent value.
 */
export function compositionColumnWidth(
  id: JungleCompositionId,
  copy: { labels: readonly string[]; caption: string; title: string }
) {
  // 8px dot, 5px gap and 4px button padding beside the label; 56px fits "100%".
  const track = Math.max(56, ...copy.labels.map((label) => textWidth(label, 12, 7) + 18))
  const items = compositionItemCount(id)
  const legend = compositionCenterWidth(copy.caption) + 12 + items * track + (items - 1) * 8
  // Title row: 14px name, sort arrow (12px) and help (24px), 6px gaps.
  const title = textWidth(copy.title, 14, 8) + 12 + 24 + 12
  return 32 + Math.max(legend, title)
}
