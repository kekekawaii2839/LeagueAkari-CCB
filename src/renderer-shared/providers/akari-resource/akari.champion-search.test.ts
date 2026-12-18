import { useChampionNameMatch } from '@renderer-shared/composables/useChampionNameMatch'
import { useExtraAssetsStore } from '@renderer-shared/shards/extra-assets/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import type { Hero } from '@shared/data-sources/gtimg'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, test, vi } from 'vitest'

import { createAkariResourceProvider } from './akari'
import type { AkariResourceProviderValue } from './types'

const current = vi.hoisted(() => ({ provider: null as AkariResourceProviderValue | null }))
vi.mock('@renderer-shared/providers/akari-resource', () => ({
  useAkariResourceProvider: () => current.provider
}))
vi.mock('@renderer-shared/i18n', () => ({ i18next: { t: (key: string) => key } }))
vi.mock('@renderer-shared/shards/app-common/store', () => ({
  useAppCommonStore: () => ({ settings: { locale: 'zh-CN' }, colorTheme: 'dark' })
}))

// Public champion data in the Chinese client's shape; the keyword list leaves out the title and
// English name on purpose.
const caitlyn = {
  heroId: '51',
  name: '皮城女警',
  title: '凯特琳',
  alias: 'Caitlyn',
  keywords: '皮城女警,女警'
} as Hero

beforeEach(() => {
  setActivePinia(createPinia())
  useExtraAssetsStore().gtimg.heroList = {
    hero: [caitlyn],
    version: '',
    fileName: '',
    fileTime: ''
  }
  useLeagueClientStore().gameData.champions = {
    51: { id: 51, name: '皮城女警', alias: 'Caitlyn', squarePortraitPath: '', roles: [] }
  }
  current.provider = createAkariResourceProvider()
})

test('a champion is searchable by its nicknames, name, title and English name, each once', () => {
  const words = current.provider!.champions.searchKeywords(51)
  expect([...words].sort()).toEqual(['Caitlyn', '凯特琳', '女警', '皮城女警'].sort())
  expect(current.provider!.champions.searchKeywords(99999)).toEqual([])
})

test.each([
  ['皮城女警', 'name'],
  ['女警', 'nickname'],
  ['凯特琳', 'title'],
  ['Caitlyn', 'English name'],
  ['cait lyn', 'English name with a space'],
  ['nvjing', 'full pinyin, ü typed as v'],
  ['kaitelin', 'full pinyin of the title'],
  ['ktl', 'initials of the title'],
  ['pcnj', 'initials']
])('「%s」 finds Caitlyn (%s)', (query) => {
  const { match } = useChampionNameMatch()
  expect(match(query, '皮城女警', 51)).toBe(true)
})

test('unrelated searches do not find her', () => {
  const { match } = useChampionNameMatch()
  for (const query of ['剑魔', 'Ahri', 'zzz']) expect(match(query, '皮城女警', 51)).toBe(false)
})
