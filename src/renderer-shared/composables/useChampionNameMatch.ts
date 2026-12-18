import { useAkariResourceProvider } from '@renderer-shared/providers/akari-resource'
import { isChampionNameMatch, isChampionNameMatchKeywords } from '@shared/utils/string-match'

/** Spaces and punctuation in a search do not count: "Kha'Zix" finds "Khazix". */
const searchText = (pattern: string) => pattern.replace(/[^\p{L}\p{N}]/gu, '') || pattern

export function useChampionNameMatch() {
  const resources = useAkariResourceProvider()

  const match = (query: string, label: string, value?: number) => {
    const pattern = searchText(query)
    try {
      if (value !== undefined) {
        return (
          isChampionNameMatchKeywords(pattern, [
            label,
            ...resources.champions.searchKeywords(value)
          ]) || value.toString().includes(pattern)
        )
      }

      return isChampionNameMatch(pattern, label)
    } catch {
      return (
        isChampionNameMatch(pattern, label) || Boolean(value && value.toString().includes(pattern))
      )
    }
  }

  return { match }
}
