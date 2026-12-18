import { uiText } from './ui-text'

const roleKeys: Record<string, string> = {
  TOP: 'synergyRoleTop',
  JUNGLE: 'synergyRoleJungle',
  MIDDLE: 'synergyRoleMiddle',
  BOTTOM: 'synergyRoleBottom',
  UTILITY: 'synergyRoleUtility'
}

export function analysisRoleName(role: string) {
  return uiText(Object.hasOwn(roleKeys, role) ? roleKeys[role] : 'synergyUnknownRole')
}
