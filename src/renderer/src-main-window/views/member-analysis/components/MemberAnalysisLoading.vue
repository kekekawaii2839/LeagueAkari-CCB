<template>
  <div ref="root" class="ma-state-loading" role="status">
    <NSpin :size="28" />
    <span class="sr-only">{{ uiText('stateLoading') }}</span>
  </div>
</template>

<script setup lang="ts">
// The one loading visual (design-spec §5 加载): the same spinner, placed where the content
// will appear. Only the refresh job, which reports real progress, uses a progress bar.
// `page`: the whole content of a page is loading. The spinner then takes the free area from
// where the content starts down to the bottom of the visible page and sits in its middle, so it
// never touches the page's controls above it. A block loading inside a page leaves it off.
import { NSpin } from 'naive-ui'
import { ref, watch } from 'vue'

import { uiText } from '../ui-text'

const props = defineProps<{ page?: boolean }>()

// Room for the spinner with clear space above and below it on short windows.
const PAGE_MIN_HEIGHT = 96
// The page's own scroll area bounds what is visible (组排分析, BP 推荐, 版本改动).
const PAGE_SCROLL_AREA = '.member-analysis-scroll, .bp-body, .patch-notes-content'
const root = ref<HTMLElement | null>(null)

function fillFreeArea(element: HTMLElement, area: HTMLElement) {
  if (!element.getClientRects().length) return
  const visibleBottom = area.getBoundingClientRect().top + area.clientTop + area.clientHeight
  const free = Math.floor(visibleBottom - element.getBoundingClientRect().top)
  const height = Math.max(PAGE_MIN_HEIGHT, Math.min(area.clientHeight, free))
  element.style.minHeight = `${height}px`
  // Give back what now overflows (the page's bottom spacing, anything below), so a loading
  // page never scrolls because of the spinner.
  const overflow = area.scrollHeight - area.clientHeight
  if (overflow > 0) element.style.minHeight = `${Math.max(PAGE_MIN_HEIGHT, height - overflow)}px`
}

// Measured before the first paint, then again when the window or the controls above change size.
watch(
  [root, () => props.page],
  ([element, page], _, onCleanup) => {
    const area = element?.parentElement?.closest<HTMLElement>(PAGE_SCROLL_AREA)
    if (!element || !page || !area) return
    fillFreeArea(element, area)
    let frame = 0
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            frame ||= requestAnimationFrame(() => {
              frame = 0
              fillFreeArea(element, area)
            })
          })
    for (const target of [element, element.parentElement, area])
      if (target) observer?.observe(target)
    onCleanup(() => {
      observer?.disconnect()
      if (frame) cancelAnimationFrame(frame)
      element.style.minHeight = ''
    })
  },
  { flush: 'post' }
)
</script>

<style scoped>
.ma-state-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  /* No outer padding or margin: block spacing comes from the parent's gap (design-spec §3.4). */
  padding: 0;
}
</style>
