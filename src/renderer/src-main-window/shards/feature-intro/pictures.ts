// Synthetic-data screenshots (no real players), one set per colour theme.
const urls = import.meta.glob<string>('./images/*/*.webp', {
  eager: true,
  query: '?url',
  import: 'default'
})

export function featureIntroPictureUrl(image: string, colorTheme: 'light' | 'dark') {
  return urls[`./images/${colorTheme}/${image}.webp`] ?? urls[`./images/dark/${image}.webp`] ?? null
}
