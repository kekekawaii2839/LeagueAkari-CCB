// The LCU and extra-assets catalogs are keyed by champion ID. League Classic
// uses 60000 + the base ID (Jade_*), but can share the modern display name.
// Only use modern entries for the member-analysis name lookup; callers that
// have an explicit match ID can still use the original catalog.
const LEAGUE_CLASSIC_ID_OFFSET = 60000

export function modernChampionEntries<T extends { alias?: string }>(catalog: Record<number, T>) {
  return Object.entries(catalog).filter(([key, champion]) => {
    const id = Number(key)
    return (
      Number.isSafeInteger(id) &&
      id > 0 &&
      id < LEAGUE_CLASSIC_ID_OFFSET &&
      !/^jade_/i.test(champion.alias ?? '')
    )
  })
}
