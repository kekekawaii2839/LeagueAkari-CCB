// sort-imports-ignore
import './test-i18n'

import { i18next } from '@renderer-shared/i18n'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { computed } from 'vue'
import { parse } from 'yaml'

import { eventSections } from './event-results'
import { metricBySource, metricCatalog, metricGroupName, metricHelp, metricName } from './metrics'
import { uiLocale, uiText } from './ui-text'

test('the page and global settings use the same name without changing scope labels', async () => {
  const appSettingsTitle = (language: string) =>
    parse(
      readFileSync(
        new URL(`../../../../shared/i18n/${language}/renderer/settings.yaml`, import.meta.url),
        'utf8'
      )
    ).settings.memberAnalysis.title as string
  try {
    await i18next.changeLanguage('zh-CN')
    expect(uiText('shellTitle')).toBe('组排分析')
    expect(appSettingsTitle('zh-CN')).toBe(uiText('shellTitle'))
    expect(uiText('settingsTitle')).toBe('组排分析设置')
    expect([
      uiText('filterSameTeamFive'),
      uiText('filterSameTeamFour'),
      uiText('filterSameTeamThree')
    ]).toEqual(['仅五人同队', '四人及以上同队', '三人及以上同队'])
    expect(uiText('predictionPageLabel')).toBe('阵容胜率预测')
    await i18next.changeLanguage('en')
    expect(uiText('shellTitle')).toBe('Premade analysis')
    expect(appSettingsTitle('en').toLowerCase()).toBe(uiText('shellTitle').toLowerCase())
  } finally {
    await i18next.changeLanguage('zh-CN')
  }
})

test('already evaluated display options follow the app language in both directions', async () => {
  await i18next.changeLanguage('zh-CN')
  const options = computed(() => [
    { value: 'flex', label: uiText('rankFlex') },
    { value: 'solo', label: uiText('rankSolo') }
  ])

  const original = options.value
  expect(original.map((option) => option.label)).toEqual(['灵活组排', '单双排'])
  try {
    await i18next.changeLanguage('en')
    expect(uiLocale()).toBe('en')
    expect(options.value).toEqual([
      { value: 'flex', label: 'Ranked flex' },
      { value: 'solo', label: 'Ranked solo/duo' }
    ])
  } finally {
    await i18next.changeLanguage('zh-CN')
  }
  expect(options.value).toEqual(original)
})

test('every catalog metric has an English name, i and group without changing its format', async () => {
  const formats = metricCatalog.map((metric) => [metric.id, metric.format])
  await i18next.changeLanguage('en')
  try {
    for (const metric of metricCatalog) {
      const text = [metricName(metric.id), metricHelp(metric.id), metricGroupName(metric.group)]
      expect(text.join(' '), metric.id).not.toMatch(/\p{Script=Han}|^(?:name|help|group)_/u)
    }
    // Every event metric of the team table is in the catalog.
    for (const section of eventSections)
      for (const metric of [...section.metrics, ...section.extra])
        expect(metricBySource('event', metric.key), metric.key).toBeDefined()
    expect(metricCatalog.map((metric) => [metric.id, metric.format])).toEqual(formats)
  } finally {
    await i18next.changeLanguage('zh-CN')
  }
})
