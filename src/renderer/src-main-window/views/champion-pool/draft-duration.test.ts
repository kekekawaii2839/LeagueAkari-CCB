import { expect, it } from 'vitest'
import {
  type ComputedRef,
  type PropType,
  createRenderer,
  defineComponent,
  h,
  nextTick,
  ref
} from 'vue'

import {
  DURATION_BUCKETS,
  type DurationScale,
  durationLevel,
  durationScale,
  readDraftDuration,
  useSharedDurationScale
} from './draft-duration'

const groups = (rates: (number | null)[]) =>
  rates.map((winRate, index) => ({ range: String(DURATION_BUCKETS[index]), rank: null, winRate }))

it('keeps the five rates in bucket order regardless of payload order', () => {
  const rates = [0.43, 0.46, 0.62, 0.33, 0.33]
  expect(readDraftDuration(groups(rates).reverse())).toEqual({ state: 'ready', rates })
})

it('keeps zero as an observation and marks absent or invalid buckets as gaps', () => {
  expect(readDraftDuration(groups([0, 0.5, 0.5, 0.5, 0.5]))).toEqual({
    state: 'ready',
    rates: [0, 0.5, 0.5, 0.5, 0.5]
  })
  expect(readDraftDuration(groups([0.5, null, 1.01, 0.48, 0.5]))).toEqual({
    state: 'ready',
    rates: [0.5, null, null, 0.48, 0.5]
  })
  expect(readDraftDuration(groups([0.5, 0.51, 0.52]))).toEqual({
    state: 'ready',
    rates: [0.5, 0.51, 0.52, null, null]
  })
})

it('reports missing data instead of a curve when fewer than two rates are usable', () => {
  for (const bad of [
    [],
    groups([0.5, null, null, null, null]),
    groups([0.5, 0.5, 0.5, 0.5, 0.5]).map((item) => ({ ...item, range: '25' })),
    [...groups([0.5, 0.5]), { range: '45', rank: null, winRate: 0.5 }]
  ])
    expect(readDraftDuration(bad)).toEqual({ state: 'missing' })
})

it('shares one scale from the lowest to the highest drawn rate, always including 50%', () => {
  const scale = durationScale([
    { state: 'ready', rates: [0.53, 0.52, 0.51, 0.49, 0.47] },
    { state: 'ready', rates: [0.56, null, 0.47, 0.43, 0.38] },
    { state: 'loading' },
    { state: 'failed' },
    { state: 'missing' },
    undefined
  ])
  expect(scale).toEqual({ min: 0.38, max: 0.56 })
  // Not padded beyond the data, but 50% stays on the scale for the reference line.
  expect(durationScale([{ state: 'ready', rates: [0.52, 0.55, null, 0.57, 0.6] }])).toEqual({
    min: 0.5,
    max: 0.6
  })
  expect(durationScale([{ state: 'loading' }, { state: 'missing' }])).toBeNull()
})

it('places a rate by its height on the shared scale', () => {
  const scale = { min: 0.38, max: 0.58 }
  expect(durationLevel(0.38, scale)).toBe(0)
  expect(durationLevel(0.58, scale)).toBe(1)
  expect(durationLevel(0.48, scale)).toBeCloseTo(0.5)
  // A scale handed down by the page that misses a rate still keeps the point on the chart.
  expect(durationLevel(0.7, scale)).toBe(1)
  // Every rate exactly 50%: a flat line in the middle.
  expect(durationLevel(0.5, { min: 0.5, max: 0.5 })).toBe(0.5)
})

it('shares one scale between every mounted curve and drops a curve when it leaves', async () => {
  type Host = { children: Host[]; parent: Host | null }
  const host = (): Host => ({ children: [], parent: null })
  const detach = (n: Host) => {
    n.parent?.children.splice(n.parent.children.indexOf(n), 1)
    n.parent = null
  }
  const renderer = createRenderer<Host, Host>({
    createElement: host,
    createText: host,
    createComment: host,
    setText: () => {},
    setElementText: () => {},
    patchProp: () => {},
    insert: (n, parent, anchor) => {
      detach(n)
      const index = anchor ? parent.children.indexOf(anchor) : -1
      parent.children.splice(index < 0 ? parent.children.length : index, 0, n)
      n.parent = parent
    },
    remove: detach,
    parentNode: (n) => n.parent,
    nextSibling: (n) => n.parent?.children[n.parent.children.indexOf(n) + 1] ?? null
  })
  const scales: ComputedRef<DurationScale | null>[] = []
  const Curve = defineComponent({
    props: { rates: { type: Array as PropType<number[]>, required: true } },
    setup(props) {
      scales.push(useSharedDurationScale(() => ({ state: 'ready', rates: props.rates })))
      return () => null
    }
  })
  const shown = ref([
    [0.53, 0.52, 0.47, 0.43, 0.38],
    [0.5, 0.51, 0.52, 0.55, 0.57]
  ])
  const app = renderer.createApp({ render: () => shown.value.map((rates) => h(Curve, { rates })) })
  app.mount(host())
  expect(scales.map((scale) => scale.value)).toEqual([
    { min: 0.38, max: 0.57 },
    { min: 0.38, max: 0.57 }
  ])
  shown.value = [shown.value[0]]
  await nextTick()
  expect(scales[0].value).toEqual({ min: 0.38, max: 0.53 })
  app.unmount()
  expect(durationScale([])).toBeNull()
})
