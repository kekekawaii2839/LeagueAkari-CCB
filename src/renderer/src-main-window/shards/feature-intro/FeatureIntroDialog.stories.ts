import type { Meta, StoryObj } from '@storybook/vue3-vite'
import { defineComponent, getCurrentInstance, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

import memberAnalysisMeta from '@main-window/views/member-analysis/stories/MemberAnalysis.stories'

import FeatureIntroDialog from './FeatureIntroDialog.vue'
import { FEATURE_INTRO_CARDS, type FeatureIntroCardId } from './cards'
import { useFeatureIntroStore } from './store'

interface Args {
  card: FeatureIntroCardId
  /** The first 组排分析 card also introduces the tabs and shared filters. */
  firstInMemberAnalysis: boolean
  page: number
}

const Harness = defineComponent({
  props: {
    card: { type: String, required: true },
    firstInMemberAnalysis: Boolean,
    page: { type: Number, default: 0 }
  },
  setup(props) {
    const instance = getCurrentInstance()!
    const router = createRouter({
      history: createMemoryHistory(),
      routes: ['member-analysis', 'champion-pool', 'patch-notes'].map((name) => ({
        name,
        path: `/${name}`,
        component: { render: () => null }
      }))
    })
    instance.appContext.app.use(router)

    const store = useFeatureIntroStore()
    const seen = Object.keys(FEATURE_INTRO_CARDS).filter(
      (id) => id !== props.card && !(props.firstInMemberAnalysis && id === 'member-analysis')
    )
    store.close()
    store.hydrate(seen, () => {})
    store.request(props.card as FeatureIntroCardId)
    for (let index = 0; index < props.page; index++) store.advance()

    return () =>
      h('div', { style: 'height: 100vh; padding: 24px; color: var(--la-color-text-primary)' }, [
        h(
          'button',
          {
            type: 'button',
            onClick: () => {
              store.hydrate(seen, () => {})
              store.request(props.card as FeatureIntroCardId)
            }
          },
          'Reopen'
        ),
        h(FeatureIntroDialog)
      ])
  }
})

const meta: Meta<Args> = {
  title: 'Feature Intro/Dialog',
  argTypes: {
    card: { control: 'select', options: Object.keys(FEATURE_INTRO_CARDS) },
    page: { control: { type: 'number', min: 0, max: 4 } }
  },
  args: { card: 'overview', firstInMemberAnalysis: false, page: 0 },
  render: (args) => ({
    setup: () => () => h(Harness, { ...args, key: JSON.stringify(args) })
  })
}

export default meta
type Story = StoryObj<Args>

/** The real 组排分析 page (synthetic data) with nothing seen but the overview. */
export const InMemberAnalysis: StoryObj = {
  parameters: { akariStoryPanelMaxWidth: '100%' },
  render: (_args, context) => ({
    setup() {
      const store = useFeatureIntroStore()
      store.close()
      store.hydrate(['overview'], () => {})
      const page = memberAnalysisMeta.render!(
        { ...memberAnalysisMeta.args, sampleState: 'populated' },
        context as never
      )
      return () => [h(page as never), h(FeatureIntroDialog)]
    }
  })
}

export const Overview: Story = {}
export const FirstInMemberAnalysis: Story = {
  args: { card: 'roles', firstInMemberAnalysis: true }
}
export const OnePage: Story = { args: { card: 'early' } }
export const ThreePages: Story = { args: { card: 'scatter', page: 1 } }
export const BpLastPage: Story = { args: { card: 'bp', page: 1 } }
