import { type VNodeChild, defineComponent } from 'vue'

/**
 * A sentence from the copy file whose `{name}` placeholders are filled by named slots, so
 * controls sit where the locale's word order puts them. i18next-vue's TranslationComponent
 * shares one parser per app: when any of its sentences fails to render, the next ones skip
 * placeholders and lose their controls. This keeps no state between renders.
 */
export default defineComponent({
  name: 'CopySentence',
  props: { text: { type: String, required: true } },
  setup(props, { slots }) {
    return () =>
      props.text
        .split(/\{([a-z0-9-]+)\}/i)
        .flatMap((part, index): VNodeChild[] =>
          index % 2 ? (slots[part]?.() ?? [`{${part}}`]) : part ? [part] : []
        )
  }
})
