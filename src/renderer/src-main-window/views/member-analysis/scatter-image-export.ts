type ImageDetails = {
  title: string
  metadata: readonly string[]
  legend: readonly { label: string; color: string }[]
}

const paintProperties = [
  'color',
  'fill',
  'fill-opacity',
  'fill-rule',
  'opacity',
  'paint-order',
  'stroke',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-opacity',
  'stroke-width'
]
const textProperties = [
  'font-family',
  'font-size',
  'font-weight',
  'font-variant-numeric',
  'text-anchor'
]

function standaloneChart(chart: SVGSVGElement, width: number, height: number) {
  const clone = chart.cloneNode(true) as SVGSVGElement
  const originals = chart.querySelectorAll<SVGElement>('*')
  const copies = clone.querySelectorAll<SVGElement>('*')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  originals.forEach((node, index) => {
    const copy = copies[index]
    if (node.matches('title, desc, .match-hover-label, .scatter-zoom-rectangle')) {
      copy.remove()
      return
    }
    // Scoped CSS, theme variables and inherited role-icon colors are unavailable
    // when Chromium decodes the snapshot as an image. Keep local SVG clip-paths.
    const style = getComputedStyle(node)
    if (style.display === 'none') copy.style.display = 'none'
    for (const property of paintProperties) {
      const value = style.getPropertyValue(property)
      if (value) copy.style.setProperty(property, value)
    }
    if (node.localName === 'text') {
      for (const property of textProperties) {
        const value = style.getPropertyValue(property)
        if (value) copy.style.setProperty(property, value)
      }
    }
  })
  return new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' })
}

function wrapText(context: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  let line = ''
  const segments = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text)
  for (const { segment } of segments) {
    if (line && context.measureText(line + segment).width > width) {
      lines.push(line.trimEnd())
      line = ''
    }
    if (!line && !segment.trim()) continue
    // Handles unusually long unbroken names without squeezing the text.
    for (const character of segment) {
      if (line && context.measureText(line + character).width > width) {
        lines.push(line.trimEnd())
        line = ''
      }
      line += character
    }
  }
  if (line.trim()) lines.push(line.trimEnd())
  return lines
}

export async function downloadScatterPng(chart: SVGSVGElement, details: ImageDetails) {
  const { width, height } = chart.viewBox.baseVal
  if (!width || !height) throw new Error('Scatter geometry is not ready')

  const style = getComputedStyle(chart)
  const fontFamily = style.fontFamily
  const foreground = style.getPropertyValue('--la-color-text-primary')
  const muted = style.getPropertyValue('--ma-muted')
  const background = style.getPropertyValue('--la-color-bg-primary')
  const surface = style.getPropertyValue('--la-card-surface-95')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not create the image canvas')

  const padding = 16
  const imageWidth = width + padding * 2
  const lineHeight = 20
  const smallFont = `13px ${fontFamily}`
  context.font = smallFont
  const metadata = wrapText(context, details.metadata.join(' · '), width)
  const legend = details.legend.map(({ label, color }) => ({
    lines: wrapText(context, label, width - 18),
    color
  }))
  const chartTop = padding + 26 + metadata.length * lineHeight
  const imageHeight =
    chartTop +
    height +
    padding +
    legend.reduce((sum, item) => sum + item.lines.length * lineHeight, 0)
  const scale = Math.min(2, 8192 / Math.max(imageWidth, imageHeight))
  canvas.width = Math.ceil(imageWidth * scale)
  canvas.height = Math.ceil(imageHeight * scale)
  context.scale(scale, scale)
  context.fillStyle = background
  context.fillRect(0, 0, canvas.width / scale, canvas.height / scale)
  context.fillStyle = surface
  context.fillRect(0, 0, canvas.width / scale, canvas.height / scale)
  context.textBaseline = 'top'
  context.font = `600 18px ${fontFamily}`
  context.fillStyle = foreground
  context.fillText(details.title, padding, padding)
  context.font = smallFont
  context.fillStyle = muted
  metadata.forEach((line, index) =>
    context.fillText(line, padding, padding + 26 + index * lineHeight)
  )

  const svgUrl = URL.createObjectURL(standaloneChart(chart, width, height))
  try {
    const image = new Image()
    image.src = svgUrl
    await image.decode()
    context.drawImage(image, padding, chartTop, width, height)
  } finally {
    URL.revokeObjectURL(svgUrl)
  }

  let y = chartTop + height
  for (const { lines, color } of legend) {
    context.beginPath()
    context.arc(padding + 5, y + 8, 4, 0, Math.PI * 2)
    context.strokeStyle = color
    context.lineWidth = 2
    context.stroke()
    context.fillStyle = foreground
    for (const line of lines) {
      context.fillText(line, padding + 18, y)
      y += lineHeight
    }
  }

  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the PNG'))),
      'image/png'
    )
  })
  const url = URL.createObjectURL(png)
  const link = document.createElement('a')
  link.href = url
  link.download = 'akari-metric-comparison.png'
  try {
    // Electron handles the download and presents the existing save dialog.
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}
