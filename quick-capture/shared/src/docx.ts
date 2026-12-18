import TurndownService from 'turndown'
import mammoth from 'mammoth'

/** 判断是否为 Word .docx 文件。 */
export function isDocxFile(file: File): boolean {
  return file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || /\.docx$/i.test(file.name)
}

/** 把 HTML 表格转成 GFM 管道表格，转义单元格中的竖线。 */
function tableToMarkdown(node: HTMLElement): string {
  const rows = Array.from(node.querySelectorAll('tr'))
  if (!rows.length) return ''
  const cells = (row: Element) => Array.from(row.querySelectorAll('th, td'))
    .map((cell) => (cell.textContent ?? '').trim().replace(/\|/g, '\\|'))
  const header = cells(rows[0]!)
  if (!header.length) return ''
  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.slice(1).map((row) => `| ${cells(row).join(' | ')} |`),
  ]
  return `\n\n${lines.join('\n')}\n\n`
}

/** 创建配置了 GFM 表格与删除线的 turndown 实例。 */
function createTurndown(): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    fence: '```',
    bulletListMarker: '-',
    emDelimiter: '*',
    strongDelimiter: '**',
  })
  service.addRule('strikethrough', {
    filter: (node) => node.nodeName === 'S' || node.nodeName === 'DEL' || node.nodeName === 'STRIKE',
    replacement: (content) => (content ? `~~${content}~~` : ''),
  })
  service.addRule('gfmTable', {
    filter: 'table',
    replacement: (_content, node) => tableToMarkdown(node as HTMLElement),
  })
  return service
}

/** 把 .docx 的 ArrayBuffer 经 mammoth 转 HTML、再经 turndown 转 Markdown。 */
export async function docxToMarkdown(arrayBuffer: ArrayBuffer): Promise<string> {
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer })
  return createTurndown().turndown(html).trim()
}
