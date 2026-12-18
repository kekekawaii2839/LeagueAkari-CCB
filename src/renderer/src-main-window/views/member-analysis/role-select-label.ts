import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import type { SelectOption } from 'naive-ui'
import { type VNodeChild, h } from 'vue'

import { uiText } from './ui-text'

const roleNames: Record<string, string> = {
  TOP: 'tierTop',
  JUNGLE: 'tierJungle',
  MIDDLE: 'tierMiddle',
  BOTTOM: 'tierBottom',
  UTILITY: 'tierSupport'
}

/** Presentation metadata only. The original option label/value remain the
 * source for native selection, filtering and callers' summaries. */
export type RoleSelectOption = SelectOption & {
  role?: string
  roles?: readonly string[]
  memberLabel?: string
}

// Text items share the baseline and the icon is centred beside them, so each
// inline-flex label takes its baseline from the text, not the icon's bottom
// edge, and sits in the selection exactly where a plain text label would.
// NIcon drops an inline font-size; the shared `ma-lane-icon` class sets the 16 size.
const roleIcon = (position: string) =>
  h(PositionIcon, {
    position,
    'aria-hidden': 'true',
    class: 'ma-lane-icon',
    style: { flexShrink: 0, alignSelf: 'center' }
  })

function roleSelectLabel(option: SelectOption, selected: boolean): VNodeChild {
  const metadata = option as RoleSelectOption
  const roles = metadata.roles ?? [metadata.role ?? option.value]
  // ALL is an explicit aggregate, not a fallback for unknown or composite roles.
  if (roles.length === 1 && (roles[0] === 'all' || roles[0] === 'ALL')) {
    return h('span', { style: { display: 'inline-flex', alignItems: 'baseline', gap: '4px' } }, [
      roleIcon('ALL'),
      h('span', typeof option.label === 'string' ? option.label : '')
    ])
  }
  // Do not turn unknown keys or an unproved composite into a real lane.
  if (
    !roles.length ||
    roles.some((role) => typeof role !== 'string' || !Object.hasOwn(roleNames, role))
  )
    return typeof option.label === 'string' ? option.label : ''
  const chunks: VNodeChild[] = []
  for (const role of roles as string[]) {
    chunks.push(
      h(
        'span',
        { style: { display: 'inline-flex', alignItems: 'baseline', gap: '4px', flexShrink: 0 } },
        [roleIcon(role), h('span', uiText(roleNames[role]))]
      )
    )
  }
  if (metadata.memberLabel)
    chunks.push(
      h(
        'span',
        {
          title: metadata.memberLabel,
          style: selected
            ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }
            : { flexBasis: '100%', minWidth: 0, whiteSpace: 'normal', overflowWrap: 'anywhere' }
        },
        `· ${metadata.memberLabel}`
      )
    )
  return h(
    'span',
    {
      style: {
        display: 'inline-flex',
        alignItems: 'baseline',
        flexWrap: selected ? 'nowrap' : 'wrap',
        gap: '4px 8px',
        lineHeight: '22px',
        maxWidth: '100%'
      }
    },
    chunks
  )
}

export function renderRoleSelectLabel(option: SelectOption): VNodeChild {
  return roleSelectLabel(option, false)
}

// Naive's public single-selection renderer, distinct from menu renderLabel
// (whose second argument means option-selected, not menu vs closed context).
export function renderRoleSelectTag({ option }: { option: SelectOption }): VNodeChild {
  return roleSelectLabel(option, true)
}

/** Single-lane segment titles: the native lane icon beside the option's own label.
 * "All roles" ('all' or 'ALL') uses the native all-lanes icon; other values stay text. */
export function renderRoleSegmentLabel(option: {
  value: string | number
  label: string
}): VNodeChild {
  const position = String(option.value)
  if (position.toUpperCase() !== 'ALL' && !Object.hasOwn(roleNames, position)) return option.label
  return h(
    'span',
    { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' } },
    [
      h(PositionIcon, {
        position: position.toUpperCase(),
        'aria-hidden': 'true',
        class: 'ma-lane-icon',
        style: { flexShrink: 0 }
      }),
      h('span', option.label)
    ]
  )
}

/** The always-visible pair selector retains its established short titles. */
export function renderRolePairSegmentLabel(option: {
  value: string | number
  label: string
}): VNodeChild {
  const roles: Record<string, readonly string[]> = {
    upper_pair: ['TOP', 'JUNGLE'],
    mid_jg_pair: ['MIDDLE', 'JUNGLE'],
    bot_pair: ['BOTTOM', 'UTILITY']
  }
  if (!Object.hasOwn(roles, option.value)) return option.label
  return h(
    'span',
    { style: { display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' } },
    [
      ...roles[option.value].map((position) =>
        h(PositionIcon, {
          position,
          'aria-hidden': 'true',
          class: 'ma-lane-icon',
          style: { flexShrink: 0 }
        })
      ),
      h('span', option.label)
    ]
  )
}
