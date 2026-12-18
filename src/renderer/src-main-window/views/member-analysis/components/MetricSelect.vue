<script lang="ts">
// The one metric picker (design-spec §5 指标下拉). Options come from the metric catalog, grouped
// in its one order with 胜率 on top; the chosen value shows only the metric's name. Value,
// placeholder, events and accessible-name attributes pass straight through to NSelect. A render
// function rather than a template, so pages rendered by tests' custom renderers draw it.
import { NSelect, type SelectOption } from 'naive-ui'
import { type PropType, computed, defineComponent, h, ref } from 'vue'

import { metricMatches, metricSelectGroups } from '../metrics'

export const metricMenuProps = { class: 'ma-select-menu ma-metric-select-menu' }

export default defineComponent({
  name: 'MetricSelect',
  props: {
    /** Catalog ids to offer. The catalog's group order decides where each one appears. */
    metrics: { type: Array as PropType<readonly string[]>, required: true },
    /** Offered but greyed out: metrics the chosen lane rules out. */
    disabled: { type: Array as PropType<readonly string[]>, default: () => [] },
    size: String as PropType<'small' | 'medium'>
  },
  setup(props, { expose }) {
    const select = ref<InstanceType<typeof NSelect> | null>(null)
    expose({ focus: () => select.value?.focus() })
    const options = computed(() => metricSelectGroups(props.metrics, props.disabled))
    const filter = (pattern: string, option: SelectOption) =>
      metricMatches(pattern, String(option.value))
    return () =>
      h(NSelect, {
        ref: select,
        options: options.value,
        size: props.size,
        filter,
        menuProps: metricMenuProps,
        filterable: true,
        // Wrapped names make rows of different heights.
        virtualScroll: false
      })
  }
})
</script>

<style>
/* Long metric names wrap instead of ending in 「…」; the menu is the picker's width. */
.ma-metric-select-menu .n-base-select-option__content {
  white-space: normal;
  overflow-wrap: anywhere;
}
.ma-metric-select-menu .n-base-select-option {
  padding-top: 4px;
  padding-bottom: 4px;
}
</style>
