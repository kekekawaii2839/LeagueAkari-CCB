import FunnyPricing from '@renderer-shared/components/easter-eggs/FunnyPricing.vue'
import { watchAppLocale } from '@renderer-shared/shards/app-common/locale-watcher'
import { compile } from '@vue/compiler-dom'
import { compileScript, parse } from '@vue/compiler-sfc'
import appI18next, { createInstance } from 'i18next'
import I18nextVue from 'i18next-vue'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test, vi } from 'vitest'
import * as Vue from 'vue'
import { createRenderer, effectScope, h, reactive, ssrContextKey } from 'vue'
import { parse as parseYaml } from 'yaml'

import CombinedTencentServers from './CombinedTencentServers.vue'

const io = vi.hoisted(() => ({ settings: { locale: 'zh-CN' } }))
vi.mock('@renderer-shared/shards/app-common/store', () => ({
  useAppCommonStore: () => ({ settings: io.settings })
}))
vi.mock('i18next', async (importOriginal) => {
  const real = await importOriginal<typeof import('i18next')>()
  return { ...real, default: real.createInstance() }
})
vi.mock('naive-ui', () => ({
  NButton: (_: unknown, { slots }: Vue.SetupContext) => h('button', slots.default?.()),
  NIcon: () => h('i'),
  NModal: ({ show }: { show: boolean }, { slots }: Vue.SetupContext) =>
    show ? h('dialog', slots.default?.()) : null
}))
vi.mock('@vicons/carbon', () => ({ Checkmark: () => h('i') }))
vi.mock('@vicons/fluent', () => ({ Info24Regular: () => h('i') }))

const localSource = (relative: string) => new URL(relative, import.meta.url)
const src = localSource('../../../../../')
const resources = Object.fromEntries(
  ['zh-CN', 'en'].map((language) => [
    language,
    {
      renderer: Object.assign(
        {},
        ...['player', 'shell'].map((name) =>
          parseYaml(
            readFileSync(new URL(`shared/i18n/${language}/renderer/${name}.yaml`, src), 'utf8')
          )
        )
      )
    }
  ])
)

for (const [component, url] of [
  [CombinedTencentServers, localSource('./CombinedTencentServers.vue')],
  [FunnyPricing, new URL('renderer-shared/components/easter-eggs/FunnyPricing.vue', src)]
] as const) {
  const descriptor = parse(readFileSync(url, 'utf8'), { filename: fileURLToPath(url) }).descriptor
  component.render = new Function(
    'Vue',
    compile(descriptor.template!.content, {
      mode: 'function',
      prefixIdentifiers: true,
      bindingMetadata: compileScript(descriptor, { id: url.pathname }).bindings
    }).code
  )(Vue)
}

type HostNode = { text: string; parent: HostNode | null; children: HostNode[] }
const node = (text = ''): HostNode => ({ text, parent: null, children: [] })
const renderer = createRenderer<HostNode, HostNode>({
  createElement: () => node(),
  createComment: () => node(),
  createText: node,
  setText: (n, text) => (n.text = text),
  setElementText(n, text) {
    n.children = []
    n.text = text
  },
  parentNode: (n) => n.parent,
  nextSibling: (n) => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null,
  patchProp() {},
  insert(n, parent, anchor) {
    if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
    n.parent = parent
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, n)
  },
  remove(n) {
    if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
    n.parent = null
  }
})
const readText = (n: HostNode): string => n.text + n.children.map(readText).join('')

test('English updates active server help and pricing without changing server names or plan', async () => {
  const i18next = createInstance()
  await i18next.init({ lng: 'zh-CN', defaultNS: 'renderer', resources })
  const root = node()
  const app = renderer.createApp({
    render: () => [
      h(CombinedTencentServers),
      h(FunnyPricing, { show: true, balance: 1000, current: 'pro' })
    ]
  })
  app.use(I18nextVue, { i18next })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  try {
    expect(readText(root)).toContain('艾欧尼亚、黑色玫瑰、峡谷之巅、体验服')
    expect(readText(root)).toContain('选择你的订阅')
    expect(readText(root)).toContain('当前的方案')

    await i18next.changeLanguage('en')
    await vi.waitFor(() => expect(readText(root)).toContain('Choose your plan'))

    const english = readText(root)
    expect(english).toContain('艾欧尼亚, 黑色玫瑰, 峡谷之巅, 体验服 remain separate servers.')
    expect(english).toContain('Cross-region lookups use SGP.')
    expect(english).toMatch(/Balance: 1 point(?!s)/)
    expect(english).toContain('Current plan')
    expect(english).toContain('A favorite for power users!')
    expect(english).toContain('Spend another 168 points')
    expect(english).not.toContain('订阅')
  } finally {
    app.unmount()
  }
})

test('the document language follows the resolved interface language', async () => {
  await appI18next.init({ lng: 'zh-CN', defaultNS: 'renderer', resources })
  io.settings = reactive({ locale: 'zh-CN' })
  const documentElement = { lang: '' }
  vi.stubGlobal('document', { documentElement })
  const scope = effectScope()
  try {
    scope.run(watchAppLocale)
    await vi.waitFor(() => expect(documentElement.lang).toBe('zh-CN'))
    io.settings.locale = 'en'
    await vi.waitFor(() => expect(documentElement.lang).toBe('en'))
  } finally {
    scope.stop()
    vi.unstubAllGlobals()
  }
})
