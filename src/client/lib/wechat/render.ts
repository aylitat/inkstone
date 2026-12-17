import { getWechatStyle } from './styles'

/**
 * 标题内的行内元素统一继承标题颜色，避免各主题给 strong/em/a/code 自带的
 * 强调色与标题色冲突。移植自 huasheng_editor app.js 的 headingInlineOverrides。
 */
const HEADING_INLINE_OVERRIDES: Record<string, string> = {
  strong: 'font-weight: 700; color: inherit !important; background-color: transparent !important;',
  em: 'font-style: italic; color: inherit !important; background-color: transparent !important;',
  a: 'color: inherit !important; text-decoration: none !important; border-bottom: 1px solid currentColor !important; background-color: transparent !important;',
  code: 'color: inherit !important; background-color: transparent !important; border: none !important; padding: 0 !important;',
  span: 'color: inherit !important; background-color: transparent !important;',
  b: 'font-weight: 700; color: inherit !important; background-color: transparent !important;',
  i: 'font-style: italic; color: inherit !important; background-color: transparent !important;',
  del: 'color: inherit !important; background-color: transparent !important;',
  mark: 'color: inherit !important; background-color: transparent !important;',
  s: 'color: inherit !important; background-color: transparent !important;',
  u: 'color: inherit !important; text-decoration: underline !important; background-color: transparent !important;',
  ins: 'color: inherit !important; text-decoration: underline !important; background-color: transparent !important;',
  kbd: 'color: inherit !important; background-color: transparent !important; border: none !important; padding: 0 !important;',
  sub: 'color: inherit !important; background-color: transparent !important;',
  sup: 'color: inherit !important; background-color: transparent !important;',
}
const HEADING_INLINE_SELECTOR_LIST = Object.keys(HEADING_INLINE_OVERRIDES).join(', ')

interface ImageGroupItem {
  element: Element
  img: HTMLImageElement
  index: number
}

/**
 * 把连续图片（同段多图或相邻的独立图片段）分组包裹成 CSS Grid，
 * 2 张两列、3 张三列、4 张 2×2、5 张及以上三列。移植自 groupConsecutiveImages。
 */
function groupConsecutiveImages(doc: Document): void {
  const children = Array.from(doc.body.children)
  const imagesToProcess: ImageGroupItem[] = []

  children.forEach((child, index) => {
    if (child.tagName === 'P') {
      const images = Array.from(child.querySelectorAll('img'))
      if (images.length > 1) {
        images.forEach((img) => imagesToProcess.push({ element: child, img: img as HTMLImageElement, index }))
      } else if (images.length === 1) {
        imagesToProcess.push({ element: child, img: images[0] as HTMLImageElement, index, })
      }
    } else if (child.tagName === 'IMG') {
      imagesToProcess.push({ element: child, img: child as HTMLImageElement, index })
    }
  })

  const groups: ImageGroupItem[][] = []
  let current: ImageGroupItem[] = []
  imagesToProcess.forEach((item, i) => {
    if (i === 0) {
      current.push(item)
      return
    }
    const prev = imagesToProcess[i - 1]!
    const continuous = item.index === prev.index || item.index - prev.index === 1
    if (continuous) {
      current.push(item)
    } else {
      if (current.length) groups.push([...current])
      current = [item]
    }
  })
  if (current.length) groups.push(current)

  groups.forEach((group) => {
    if (group.length < 2) return
    const imageCount = group.length
    const firstElement = group[0]!.element
    const columns = imageCount === 3 || imageCount >= 5 ? 3 : 2
    const gridStyle = [
      'display: grid;',
      `grid-template-columns: ${columns === 3 ? 'repeat(3, 1fr)' : '1fr 1fr'};`,
      'gap: 8px;',
      'margin: 20px auto;',
      'max-width: 100%;',
      'align-items: start;',
    ].join(' ')

    const gridContainer = doc.createElement('div')
    gridContainer.setAttribute('class', 'image-grid')
    gridContainer.setAttribute('data-image-count', String(imageCount))
    gridContainer.setAttribute('data-columns', String(columns))
    gridContainer.setAttribute('style', gridStyle)

    group.forEach((item) => {
      const wrapper = doc.createElement('div')
      wrapper.setAttribute('style', 'width: 100%; height: auto; overflow: hidden;')
      const img = item.img.cloneNode(true) as HTMLImageElement
      img.setAttribute('style', 'width: 100%; height: auto; display: block; border-radius: 8px;')
      wrapper.appendChild(img)
      gridContainer.appendChild(wrapper)
    })

    firstElement.parentNode?.insertBefore(gridContainer, firstElement)
    const toRemove = new Set(group.map((item) => item.element))
    toRemove.forEach((element) => {
      if (element.parentNode) element.parentNode.removeChild(element)
    })
  })
}

/**
 * 将 markdown-it 产出的 HTML 套用指定主题的内联样式，供预览与复制共用。
 * 代码块（pre/code）刻意跳过，保留 inkstone 自身的代码高亮与折叠交互。
 */
export function applyInlineStyles(html: string, styleId: string): string {
  const style = getWechatStyle(styleId).styles as unknown as Record<string, string>
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  groupConsecutiveImages(doc)

  Object.keys(style).forEach((selector) => {
    if (selector === 'pre' || selector === 'code' || selector === 'pre code') return
    doc.querySelectorAll(selector).forEach((el) => {
      if (el.tagName === 'IMG' && el.closest('.image-grid')) return
      const current = el.getAttribute('style') || ''
      el.setAttribute('style', `${current}; ${style[selector]}`)
    })
  })

  // 标题内的行内元素去掉主题强调色，统一继承标题颜色。
  doc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((heading) => {
    heading.querySelectorAll(HEADING_INLINE_SELECTOR_LIST).forEach((node) => {
      const override = HEADING_INLINE_OVERRIDES[node.tagName.toLowerCase()]
      if (!override) return
      const sanitized = (node.getAttribute('style') || '')
        .replace(/color:\s*[^;]+;?/gi, '')
        .replace(/background(?:-color)?:\s*[^;]+;?/gi, '')
        .replace(/border(?:-bottom)?:\s*[^;]+;?/gi, '')
        .replace(/text-decoration:\s*[^;]+;?/gi, '')
        .replace(/box-shadow:\s*[^;]+;?/gi, '')
        .replace(/padding:\s*[^;]+;?/gi, '')
        .replace(/;\s*;/g, ';')
        .trim()
      node.setAttribute('style', `${sanitized}; ${override}`)
    })
  })

  // 首块元素上边距归零，避免正文顶部出现多余空隙。
  const firstBlock = doc.body.firstElementChild
  if (firstBlock) {
    const fs = firstBlock.getAttribute('style') || ''
    firstBlock.setAttribute('style', `${fs}; margin-top: 0 !important;`)
  }

  const container = doc.createElement('div')
  container.setAttribute('style', style.container ?? '')
  container.innerHTML = doc.body.innerHTML
  return container.outerHTML
}

/** 从样式字符串中提取背景色（background-color 优先，其次 background）。 */
export function extractBackgroundColor(styleString: string | undefined): string | null {
  if (!styleString) return null
  const bgColorMatch = styleString.match(/background-color:\s*([^;]+)/)
  if (bgColorMatch) return bgColorMatch[1]!.trim()
  const bgMatch = styleString.match(/background:\s*([#rgb][^;]+)/)
  if (bgMatch) {
    const value = bgMatch[1]!.trim()
    if (value.startsWith('#') || value.startsWith('rgb')) return value
  }
  return null
}
