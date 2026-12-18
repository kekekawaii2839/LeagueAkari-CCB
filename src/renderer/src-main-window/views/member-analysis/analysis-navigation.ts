export const analysisGroups = [
  {
    key: 'personal',
    labelKey: 'shellPersonalGroup',
    sections: ['roles', 'champions', 'jungle', 'lp-trend']
  },
  { key: 'combination', labelKey: 'shellCombinationsGroup', sections: ['pairs', 'synergy'] },
  {
    key: 'team',
    labelKey: 'shellTeamGroup',
    sections: [
      'team-metrics',
      'teamfight',
      'early',
      'prediction',
      'opponent-ranks',
      'champion-tier'
    ]
  },
  {
    key: 'metrics',
    labelKey: 'shellMetricsGroup',
    sections: ['scatter', 'conditional-metrics', 'version-trend']
  },
  { key: 'matches', labelKey: 'shellMatches', sections: ['matches'] }
] as const
export function resolveAnalysisSection(section: string) {
  return section === 'bans' ? 'team-metrics' : section
}

export function analysisGroupFor(section: string) {
  return (
    analysisGroups.find((group) => (group.sections as readonly string[]).includes(section))?.key ??
    'personal'
  )
}
export function analysisGroupDestination(
  groupKey: string,
  available: string[],
  remembered?: string
) {
  const group = analysisGroups.find((group) => group.key === groupKey)
  if (!group) return null
  const candidates = (group.sections as readonly string[]).filter((section) =>
    available.includes(section)
  )
  return remembered && candidates.includes(remembered) ? remembered : (candidates[0] ?? null)
}
