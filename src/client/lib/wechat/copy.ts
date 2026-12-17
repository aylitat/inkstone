import { getWechatStyle } from './styles'
import { extractBackgroundColor } from './render'

export interface CopyPayload {
  html: string
  text: string
}

/**
 * 将预览中的图片网格（div.image-grid）转换为 table 布局，
 * 因为微信公众号编辑器不支持 CSS Grid。移植自 convertGridToTable/convertToTable。
 */
function convertGridToTable(doc: Document): void {
  doc.querySelectorAll('.image-grid').forEach((grid) => {
    const columns = parseInt(grid.getAttribute('data-columns') || '', 10) || 2
    const wrappers = Array.from(grid.children)
    const table = doc.createElement('table')
    table.setAttribute('style', [
      'width: 100% !important;',
      'border-collapse: collapse !important;',
      'margin: 20px auto !important;',
      'table-layout: fixed !important;',
      'border: none !important;',
      'background: transparent !important;',
    ].join(' '))

    const rows = Math.ceil(wrappers.length / columns)
    for (let i = 0; i < rows; i++) {
      const tr = doc.createElement('tr')
      for (let j = 0; j < columns; j++) {
        const td = doc.createElement('td')
        td.setAttribute('style', [
          'padding: 4px !important;',
          'vertical-align: top !important;',
          `width: ${100 / columns}% !important;`,
          'border: none !important;',
          'background: transparent !important;',
        ].join(' '))
        const img = wrappers[i * columns + j]?.querySelector('img')
        if (img) {
          const wrapper = doc.createElement('div')
          wrapper.setAttribute('style', [
            'width: 100% !important;',
            'height: 360px !important;',
            'text-align: center !important;',
            'background-color: #f5f5f5 !important;',
            'border-radius: 4px !important;',
            'padding: 10px !important;',
            'box-sizing: border-box !important;',
            'overflow: hidden !important;',
            'display: table !important;',
          ].join(' '))
          const inner = doc.createElement('div')
          inner.setAttribute('style', 'display: table-cell !important; vertical-align: middle !important; text-align: center !important;')
          const newImg = img.cloneNode(true) as HTMLImageElement
          newImg.setAttribute('style', [
            'max-width: calc(100% - 20px) !important;',
            'max-height: 340px !important;',
            'width: auto !important;',
            'height: auto !important;',
            'display: inline-block !important;',
            'margin: 0 auto !important;',
            'border-radius: 4px !important;',
            'object-fit: contain !important;',
          ].join(' '))
          inner.appendChild(newImg)
          wrapper.appendChild(inner)
          td.appendChild(wrapper)
        }
        tr.appendChild(td)
      }
      table.appendChild(tr)
    }
    grid.parentNode?.replaceChild(table, grid)
  })
}

/** 把单张图片（http(s) 链接）抓取并转为 Base64；data URI 直接返回，失败则抛出。 */
async function convertImageToBase64(img: HTMLImageElement): Promise<string> {
  const src = img.getAttribute('src') || ''
  if (src.startsWith('data:')) return src
  if (!src) throw new Error('empty src')

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(src, { mode: 'cors', cache: 'default', signal: controller.signal })
    window.clearTimeout(timeout)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const blob = await response.blob()
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('FileReader failed'))
      reader.readAsDataURL(blob)
    })
  } catch (error) {
    window.clearTimeout(timeout)
    throw new Error(`图片加载失败 (${src}): ${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * 准备公众号复制内容：网格转 table、图片转 Base64、背景色 section 包裹、
 * 代码块简化、列表项扁平化、引用块深色模式适配。移植自 copyToClipboard 的主体处理。
 */
export async function prepareWechatHtml(styledHtml: string, styleId: string): Promise<CopyPayload> {
  const parser = new DOMParser()
  const doc = parser.parseFromString(styledHtml, 'text/html')

  convertGridToTable(doc)

  // 代码块：预览保留 inkstone 原生高亮，复制时补上主题自带的 pre/code 内联样式，
  // 避免粘贴到公众号后丢失代码块外观（huasheng 在预览阶段跳过这两类选择器）。
  const codeStyle = getWechatStyle(styleId).styles as unknown as Record<string, string>
  doc.querySelectorAll('pre').forEach((el) => {
    if (codeStyle.pre) el.setAttribute('style', `${el.getAttribute('style') || ''}; ${codeStyle.pre}`)
  })
  doc.querySelectorAll('code').forEach((el) => {
    if (el.parentElement?.tagName === 'PRE' || el.closest('h1, h2, h3, h4, h5, h6')) return
    if (codeStyle.code) el.setAttribute('style', `${el.getAttribute('style') || ''}; ${codeStyle.code}`)
  })

  const images = Array.from(doc.querySelectorAll('img'))
  for (const img of images) {
    try {
      img.setAttribute('src', await convertImageToBase64(img))
    } catch {
      // 保留原 URL（CORS、网络或超时失败时）。
    }
  }

  const containerBg = extractBackgroundColor(getWechatStyle(styleId).styles.container as string | undefined)
  if (containerBg && containerBg !== '#fff' && containerBg !== '#ffffff') {
    const section = doc.createElement('section')
    const containerStyle = getWechatStyle(styleId).styles.container as string
    const padding = containerStyle.match(/padding:\s*([^;]+)/)?.[1]?.trim() ?? '40px 20px'
    const maxWidth = containerStyle.match(/max-width:\s*([^;]+)/)?.[1]?.trim() ?? '100%'
    section.setAttribute('style', [
      `background-color: ${containerBg};`,
      `padding: ${padding};`,
      `max-width: ${maxWidth};`,
      'margin: 0 auto;',
      'box-sizing: border-box;',
      'word-wrap: break-word;',
    ].join(' '))

    while (doc.body.firstChild) section.appendChild(doc.body.firstChild)
    section.querySelectorAll('*').forEach((el) => {
      let next = el.getAttribute('style') || ''
      next = next.replace(/max-width:\s*[^;]+;?/g, '')
      next = next.replace(/margin:\s*0\s+auto;?/g, '')
      if (next.includes(`background-color: ${containerBg}`)) {
        const escaped = containerBg.replace(/[()]/g, '\\$&')
        next = next.replace(new RegExp(`background-color:\\s*${escaped};?`, 'g'), '')
      }
      next = next.replace(/;\s*;/g, ';').replace(/^\s*;\s*|\s*;\s*$/g, '').trim()
      if (next) el.setAttribute('style', next)
      else el.removeAttribute('style')
    })
    doc.body.appendChild(section)
  }

  // 代码块收敛为单色 pre（huasheng 针对自身代码块容器的处理，保留以贴合原实现）。
  doc.querySelectorAll('div[style*="border-radius: 8px"]').forEach((block) => {
    const codeElement = block.querySelector('code')
    if (!codeElement) return
    const pre = doc.createElement('pre')
    const code = doc.createElement('code')
    pre.setAttribute('style', 'background: linear-gradient(to bottom, #2a2c33 0%, #383a42 8px, #383a42 100%); padding: 0; border-radius: 6px; overflow: hidden; margin: 24px 0; box-shadow: 0 2px 8px rgba(0,0,0,0.15);')
    code.setAttribute('style', 'color: #abb2bf; font-family: "SF Mono", Consolas, Monaco, "Courier New", monospace; font-size: 14px; line-height: 1.7; display: block; white-space: pre; padding: 16px 20px; -webkit-font-smoothing: antialiased;')
    code.textContent = codeElement.textContent || ''
    pre.appendChild(code)
    block.parentNode?.replaceChild(pre, block)
  })

  // 列表项扁平化，避免公众号粘贴时嵌套列表结构丢失。
  doc.querySelectorAll('li').forEach((li) => {
    const text = (li.textContent || '').replace(/\n/g, ' ').replace(/\r/g, ' ').replace(/\s+/g, ' ').trim()
    li.innerHTML = ''
    li.textContent = text
  })

  // 引用块改用半透明色，便于公众号深色模式自动反转。
  doc.querySelectorAll('blockquote').forEach((blockquote) => {
    let next = (blockquote.getAttribute('style') || '')
      .replace(/background(?:-color)?:\s*[^;]+;?/gi, '')
      .replace(/color:\s*[^;]+;?/gi, '')
    next += '; background: rgba(0, 0, 0, 0.05) !important; color: rgba(0, 0, 0, 0.8) !important'
    next = next.replace(/;\s*;/g, ';').replace(/^\s*;\s*|\s*;\s*$/g, '').trim()
    blockquote.setAttribute('style', next)
  })

  return { html: doc.body.innerHTML, text: doc.body.textContent || '' }
}

/**
 * 清洗为 X Articles 兼容的纯净语义化 HTML：h1→h2、h4~h6→h3、代码块与表格→引用块、
 * 图片→[alt] 占位、hr→分隔符、剥离全部 style/class。移植自 sanitizeForXArticles。
 */
export function prepareXHtml(styledHtml: string): CopyPayload {
  const parser = new DOMParser()
  const doc = parser.parseFromString(styledHtml, 'text/html')
  const ALLOWED_TAGS = new Set(['h2', 'h3', 'p', 'strong', 'em', 'del', 'a', 'ul', 'ol', 'li', 'blockquote', 'br', 'b', 'i', 's'])

  doc.querySelectorAll('h1').forEach((h1) => {
    const h2 = doc.createElement('h2')
    h2.innerHTML = h1.innerHTML
    h1.parentNode?.replaceChild(h2, h1)
  })
  doc.querySelectorAll('h4, h5, h6').forEach((h) => {
    const h3 = doc.createElement('h3')
    h3.innerHTML = h.innerHTML
    h.parentNode?.replaceChild(h3, h)
  })
  doc.querySelectorAll('div[style*="border-radius"], pre').forEach((block) => {
    const codeEl = block.querySelector('code') || block
    const bq = doc.createElement('blockquote')
    ;(codeEl.textContent || '').split('\n').forEach((line, i) => {
      if (i > 0) bq.appendChild(doc.createElement('br'))
      bq.appendChild(doc.createTextNode(line || '\u00A0'))
    })
    block.parentNode?.replaceChild(bq, block)
  })
  doc.querySelectorAll('table').forEach((table) => {
    const bq = doc.createElement('blockquote')
    Array.from(table.querySelectorAll('tr')).forEach((row, ri) => {
      if (ri > 0) bq.appendChild(doc.createElement('br'))
      const cells = Array.from(row.querySelectorAll('th, td')).map((c) => (c.textContent || '').trim())
      bq.appendChild(doc.createTextNode(`| ${cells.join(' | ')} |`))
    })
    table.parentNode?.replaceChild(bq, table)
  })
  doc.querySelectorAll('img').forEach((img) => {
    const p = doc.createElement('p')
    p.textContent = `[${img.getAttribute('alt') || '图片'}]`
    const parent = img.parentNode
    if (parent && parent.tagName === 'P') parent.parentNode?.replaceChild(p, parent)
    else img.parentNode?.replaceChild(p, img)
  })
  doc.querySelectorAll('hr').forEach((hr) => {
    const p = doc.createElement('p')
    p.textContent = '———'
    hr.parentNode?.replaceChild(p, hr)
  })

  const cleanNode = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) return
    if (node.nodeType !== Node.ELEMENT_NODE) return
    Array.from(node.childNodes).forEach((child) => cleanNode(child))
    const el = node as Element
    const tag = el.tagName.toLowerCase()
    const href = tag === 'a' ? el.getAttribute('href') : null
    while (el.attributes.length > 0) el.removeAttribute(el.attributes[0]!.name)
    if (href) el.setAttribute('href', href)
    if (!ALLOWED_TAGS.has(tag) && tag !== 'body') {
      const fragment = doc.createDocumentFragment()
      while (el.firstChild) fragment.appendChild(el.firstChild)
      el.parentNode?.replaceChild(fragment, el)
    }
  }
  cleanNode(doc.body)

  doc.querySelectorAll('blockquote, p').forEach((el) => {
    if (!(el.textContent || '').trim() && !el.querySelector('br, img')) el.remove()
  })

  return { html: doc.body.innerHTML, text: doc.body.textContent || '' }
}

/** 写入剪贴板；无权或非安全上下文时降级到 execCommand。 */
async function writeClipboard(payload: CopyPayload): Promise<boolean> {
  try {
    if (document.hasFocus() && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const htmlBlob = new Blob([payload.html], { type: 'text/html' })
      const textBlob = new Blob([payload.text], { type: 'text/plain' })
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob })])
      return true
    }
  } catch {
    // 继续走降级方案。
  }

  try {
    const temp = document.createElement('div')
    temp.innerHTML = payload.html
    temp.setAttribute('style', 'position:fixed;left:-9999px;top:-9999px;opacity:0;')
    document.body.appendChild(temp)
    const range = document.createRange()
    range.selectNodeContents(temp)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    if (selection) selection.addRange(range)
    const success = document.execCommand('copy')
    selection?.removeAllRanges()
    document.body.removeChild(temp)
    return success
  } catch {
    return false
  }
}

/** 复制为公众号格式（带主题内联样式、图片 Base64）。 */
export async function copyToWechat(styledHtml: string, styleId: string): Promise<boolean> {
  return writeClipboard(await prepareWechatHtml(styledHtml, styleId))
}

/** 复制为 X Articles 格式（纯净语义化 HTML）。 */
export async function copyToX(styledHtml: string): Promise<boolean> {
  return writeClipboard(prepareXHtml(styledHtml))
}
