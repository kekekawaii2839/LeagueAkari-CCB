import i18next from 'i18next'
import { watch } from 'vue'

import { useAppCommonStore } from './store'

export function watchAppLocale() {
  const store = useAppCommonStore()

  watch(
    () => store.settings.locale,
    async (locale, _previous, onCleanup) => {
      let current = true
      onCleanup(() => {
        current = false
      })
      await i18next.changeLanguage(locale)
      if (current) {
        document.documentElement.lang = i18next.resolvedLanguage ?? locale
      }
    },
    { immediate: true }
  )
}
