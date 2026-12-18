<script lang="ts">
// The one champion picker (design-spec §5 英雄下拉). Value, placeholder, clearable, menu and
// accessible-name props pass straight through to NSelect. A render function rather than a template,
// so pages rendered by tests' custom renderers draw it without compiling it.
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useChampionNameMatch } from '@renderer-shared/composables/useChampionNameMatch'
import { NSelect, type SelectOption } from 'naive-ui'
import { type PropType, computed, defineComponent, h, ref } from 'vue'

import { uiLocale } from '../ui-text'

/** One entry of the champion picker. */
export type ChampionSelectOption = {
  value: string | number
  /** The champion's name as the game client shows it. */
  label: string
  /** Avatar to show; -1 shows the empty avatar. Leave out for an entry that is not a champion
   *  (such as 「全部英雄」): it has no avatar and stays above the champions. */
  championId?: number
  /** Other names that also find the entry, such as the name the match data uses for it. */
  keywords?: readonly string[]
  disabled?: boolean
}

// Menu rows, the chosen value and chosen tags all show the 20 avatar before the name. Rendered
// outside this component (menus teleport), so the look is inline.
const avatarStyle = {
  width: 'var(--ma-champion-size-option, 20px)',
  height: 'var(--ma-champion-size-option, 20px)',
  flexShrink: 0,
  borderRadius: 'var(--ma-champion-portrait-radius, 6px)'
}
const rowStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '8px',
  maxWidth: '100%',
  verticalAlign: 'middle'
}
const nameStyle = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
}
function renderLabel(option: SelectOption) {
  const choice = option as unknown as ChampionSelectOption
  return h('span', { style: rowStyle }, [
    choice.championId === undefined
      ? null
      : h(ChampionIcon, {
          championId: choice.championId,
          style: avatarStyle,
          'aria-hidden': 'true'
        }),
    h('span', { style: nameStyle }, choice.label)
  ])
}

export default defineComponent({
  name: 'ChampionSelect',
  props: {
    options: { type: Array as PropType<ChampionSelectOption[]>, required: true },
    multiple: Boolean,
    size: String as PropType<'small' | 'medium'>
  },
  setup(props, { expose }) {
    const select = ref<InstanceType<typeof NSelect> | null>(null)
    expose({ focus: () => select.value?.focus() })

    // Champions in name order, as the client lists them; entries that are not a champion first.
    const choices = computed(() => {
      const locale = uiLocale()
      const champions = props.options
        .filter((option) => option.championId !== undefined)
        .sort((a, b) => a.label.localeCompare(b.label, locale))
      return [...props.options.filter((option) => option.championId === undefined), ...champions]
    })

    // Searches the name, title, English name, the Chinese client's nicknames and their pinyin
    // (full or initials), the same search as every other champion search in the app.
    const { match } = useChampionNameMatch()
    const filter = (pattern: string, option: SelectOption) => {
      const choice = option as unknown as ChampionSelectOption
      const id =
        choice.championId !== undefined && choice.championId > 0 ? choice.championId : undefined
      return (
        match(pattern, choice.label, id) ||
        (choice.keywords ?? []).some((word) => match(pattern, word))
      )
    }

    // Other attributes (value, events, class, aria-label…) fall through to NSelect.
    return () =>
      h(NSelect, {
        ref: select,
        options: choices.value,
        multiple: props.multiple,
        size: props.size,
        filter,
        renderLabel,
        filterable: true
      })
  }
})
</script>
