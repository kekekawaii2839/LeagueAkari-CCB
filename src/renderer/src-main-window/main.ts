import 'reflect-metadata'

import '@renderer-shared/assets/css/tailwind.css'

import '@renderer-shared/assets/css/base-styles.css'
import '@renderer-shared/assets/css/github-markdown.css'
import '@renderer-shared/assets/css/lol-view.css'
import '@renderer-shared/assets/css/theme-system.css'
import { i18next } from '@renderer-shared/i18n'
import type { LoggerRenderer } from '@renderer-shared/shards/logger'
import { LOGGER_RENDERER_NAMESPACE } from '@renderer-shared/shards/logger/context'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import duration from 'dayjs/plugin/duration'
import relativeTime from 'dayjs/plugin/relativeTime'
import I18nextVue from 'i18next-vue'
import { createPinia } from 'pinia'
import { createApp } from 'vue'

import NaiveUIProviderApp from './NaiveUIProviderApp.vue'
import './assets/css/styles.css'
import './assets/css/transition.css'
import { router } from './routes'
import { manager } from './shards'

// The window stays blank from page load until mount; record where that time went.
function logStartupTiming() {
  const { summary, timings } = manager.getInitializationReport()
  const slowest = timings
    .toSorted((a, b) => b.durationMs - a.durationMs)
    .slice(0, 3)
    .map((timing) => `${timing.id.toString()} ${Math.round(timing.durationMs)}ms`)
    .join(', ')
  const logger = manager.getInstance(LOGGER_RENDERER_NAMESPACE) as LoggerRenderer | undefined
  logger
    ?.info(
      'main-window-startup',
      `Mounted ${Math.round(performance.now())}ms after page load started; shard setup ${Math.round(summary.totalDurationMs)}ms; slowest: ${slowest}`
    )
    .catch(() => {})
}

try {
  dayjs.extend(relativeTime)
  dayjs.extend(duration)

  const app = createApp(NaiveUIProviderApp)
    .use(router)
    .use(createPinia())
    .use(I18nextVue, { i18next })
    .use(manager)
  await manager.setup()
  app.mount('#app')
  logStartupTiming()
} catch (error) {
  console.error('League Akari 无法正确加载：', error)
  alert(
    'League Akari 无法正确加载，请查看控制台以获取更多信息 / League Akari failed to load correctly, please check the console for more information'
  )
}
