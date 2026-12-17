/**
 * 预览暗色适配：把公众号主题里写死的浅色背景 / 深色文字 / 浅色边框，
 * 调整为更适合 inkstone 暗色界面的配色，使预览与 UI 融合。
 * 仅作用于主预览——复制到公众号 / X 仍用原始浅色样式（两个平台均为白底阅读环境）。
 */

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const RGB_COLOR = /^rgba?\([^)]*\)$/i

interface ParsedColor {
  r: number
  g: number
  b: number
}

/** 解析 hex / rgb 颜色为 RGB 分量；非纯色（渐变、关键字等）返回 null。 */
function parseColor(value: string): ParsedColor | null {
  if (HEX_COLOR.test(value)) {
    let hex = value.slice(1)
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    }
  }
  if (RGB_COLOR.test(value)) {
    const match = value.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i)
    if (match) return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) }
  }
  return null
}

/** 计算相对亮度（0~1），用于判断颜色深浅。 */
function luminance({ r, g, b }: ParsedColor): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
}

/** 拆分 !important 后缀，便于只替换颜色本体。 */
function splitImportant(value: string): { color: string; suffix: string } {
  const hasImportant = /!important\s*$/i.test(value)
  return {
    color: value.replace(/!important\s*$/i, '').trim(),
    suffix: hasImportant ? ' !important' : '',
  }
}

/** 把 RGB 分量转回颜色字符串；rgba 保留原 alpha 通道。 */
function stringify(color: ParsedColor, original: string): string {
  const clamp = (n: number) => Math.round(Math.max(0, Math.min(255, n)))
  const r = clamp(color.r)
  const g = clamp(color.g)
  const b = clamp(color.b)
  const rgba = original.match(/^rgba\(([^,]+),\s*([^,]+),\s*([^,]+),\s*([^)]+)\)$/i)
  if (rgba) return `rgba(${r}, ${g}, ${b}, ${rgba[4]!.trim()})`
  if (/^rgb\(/i.test(original)) return `rgb(${r}, ${g}, ${b})`
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}

/** 文字色：深色向白色提亮（保留色相），已是浅色的（如深色底上的白字）不动。 */
function lightenText(value: string): string {
  const { color, suffix } = splitImportant(value)
  const parsed = parseColor(color)
  if (!parsed || luminance(parsed) > 0.6) return value
  const mix = 0.72
  return `${stringify({
    r: parsed.r + (255 - parsed.r) * mix,
    g: parsed.g + (255 - parsed.g) * mix,
    b: parsed.b + (255 - parsed.b) * mix,
  }, color)}${suffix}`
}

/** 背景色：浅色向黑色压暗，深色（如代码块底色）与透明色不动。 */
function darkenBackground(value: string): string {
  const { color, suffix } = splitImportant(value)
  if (/^(transparent|inherit|currentColor|none)$/i.test(color)) return value
  const parsed = parseColor(color)
  if (!parsed || luminance(parsed) <= 0.6) return value
  const mix = 0.9
  return `${stringify({
    r: parsed.r * (1 - mix),
    g: parsed.g * (1 - mix),
    b: parsed.b * (1 - mix),
  }, color)}${suffix}`
}

/** 边框色：浅色边框压暗，避免在暗背景上过亮。 */
function darkenBorderColor(value: string): string {
  const { color, suffix } = splitImportant(value)
  if (/^(transparent|inherit|currentColor|none)$/i.test(color)) return value
  const parsed = parseColor(color)
  if (!parsed || luminance(parsed) <= 0.6) return value
  const mix = 0.6
  return `${stringify({
    r: parsed.r * (1 - mix),
    g: parsed.g * (1 - mix),
    b: parsed.b * (1 - mix),
  }, color)}${suffix}`
}

/** 处理 border 简写末尾的颜色 token（如 `1px solid #3498db`）。 */
function adaptBorderShorthand(value: string): string {
  const { color, suffix } = splitImportant(value)
  const parts = color.split(/\s+/)
  if (parts.length) parts[parts.length - 1] = darkenBorderColor(parts[parts.length - 1]!)
  return `${parts.join(' ')}${suffix}`.trim()
}

/**
 * 对已套用主题的内联样式 HTML 做暗色适配。
 * 逐条解析 style 声明，只改颜色类属性，其余（字号、间距、圆角等）原样保留。
 */
export function adaptPreviewToDark(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const targets: Element[] = [doc.body, ...Array.from(doc.body.querySelectorAll('[style]'))]

  for (const el of targets) {
    const style = el.getAttribute('style')
    if (!style) continue
    const adapted = style.split(';').map((declaration) => {
      const trimmed = declaration.trim()
      const idx = trimmed.indexOf(':')
      if (idx < 0) return trimmed
      const prop = trimmed.slice(0, idx).trim().toLowerCase()
      const value = trimmed.slice(idx + 1).trim()
      if (prop === 'color') return `color: ${lightenText(value)}`
      if (prop === 'background-color' || prop === 'background') return `${prop}: ${darkenBackground(value)}`
      if (prop === 'border-color') return `border-color: ${darkenBorderColor(value)}`
      if (/^border(-top|-right|-bottom|-left)?(-color)?$/.test(prop)) return `${prop}: ${adaptBorderShorthand(value)}`
      return trimmed
    })
    el.setAttribute('style', adapted.join('; '))
  }

  return doc.body.innerHTML
}
