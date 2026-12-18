import PositionIcon from '@renderer-shared/components/icons/position-icons/PositionIcon.vue'
import type { DraftRole } from '@shared/shards/member-analysis/champion-pool/scoring'
import type { SelectOption } from 'naive-ui'

/** PositionIcon has no `SUP` key and would silently fall back to the ALL glyph. */
export const draftRolePosition = (role: DraftRole) => (role === 'SUP' ? 'SUPPORT' : role)

const identityStyle = { display: 'inline-flex', alignItems: 'center', gap: '8px' }
// Champion pickers use the shared ChampionSelect (member-analysis/components).
export function renderRoleLabel(option: SelectOption) {
  return (
    <span style={identityStyle}>
      <PositionIcon
        position={draftRolePosition(option.value as DraftRole)}
        class="ma-lane-icon"
        style={{ flexShrink: 0 }}
        aria-hidden="true"
      />
      <span>{String(option.label)}</span>
    </span>
  )
}
