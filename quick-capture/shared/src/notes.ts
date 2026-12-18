/**
 * Quick Capture 业务逻辑：文件夹、标签、图片上传与新建笔记。
 * 两端只依赖这一层，不直接碰 MCP 细节。
 */
import { McpClient } from './mcp-client'
import type {
  ConfigStore,
  CreateNoteInput,
  CreateNoteResult,
  FolderOption,
  TagOption,
  UploadImageResult,
} from './types'

function operationId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `qc-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** 过滤为 Inkstone 正文标签允许的字符（字母/数字/_/-///·），最长 60。 */
export function sanitizeTag(raw: string): string {
  return raw.trim().replace(/[^\p{L}\p{N}_\-/·]/gu, '').slice(0, 60)
}

/**
 * 把标签与来源注入 YAML front matter（见 docs/文章标准格式.MD）。
 * tags 不加引号：tags: [入门, Inkstone]；source 为收录来源 URL。
 * 若内容已有 front matter，则合并对应字段，避免重复块。
 */
export function composeContent(content: string, tags: string[] = [], sourceUrl?: string): string {
  const clean = [...new Set(tags.map(sanitizeTag).filter(Boolean))]
  const lines: string[] = []
  if (clean.length) lines.push(`tags: [${clean.join(', ')}]`)
  if (sourceUrl?.trim()) {
    // YAML 中 URL 含冒号/斜杠，用双引号包裹并转义内部双引号。
    const url = sourceUrl.trim().replace(/"/g, '\\"')
    lines.push(`source: "${url}"`)
  }
  if (!lines.length) return content

  const fmMatch = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content)
  if (fmMatch) {
    const block = fmMatch[1]
    let updated = block
    for (const line of lines) {
      const key = line.slice(0, line.indexOf(':'))
      const re = new RegExp(`^${key}:[ \\t]*.*$`, 'm')
      updated = re.test(updated)
        ? updated.replace(re, line)
        : `${updated.replace(/\s+$/, '')}\n${line}`
    }
    return `---\n${updated}\n---\n${content.slice(fmMatch[0].length)}`
  }

  const body = content.replace(/^\s+/, '')
  return `---\n${lines.join('\n')}\n---\n\n${body}`
}

export class QcClient {
  private cached: { key: string; client: McpClient } | null = null
  private readonly fetchImpl: typeof fetch

  constructor(
    private readonly store: ConfigStore,
    fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {
    this.fetchImpl = fetchImpl
  }

  private async mcp(): Promise<McpClient> {
    const config = await this.store.get()
    if (!config?.serverUrl?.trim() || !config.apiKey?.trim()) {
      throw new Error('请先在设置中填写远端地址与 API Key')
    }
    const key = `${config.serverUrl}|${config.apiKey}`
    if (!this.cached || this.cached.key !== key) {
      this.cached = { key, client: new McpClient(config, this.fetchImpl) }
    }
    return this.cached.client
  }

  /** 文件夹列表，首项为根目录。 */
  async listFolders(): Promise<FolderOption[]> {
    const data = await (await this.mcp()).callTool<{ folders?: Array<Record<string, unknown>> }>(
      'list_folders',
      {},
    )
    const folders = (data.folders ?? []).map((folder) => ({
      id: String(folder.id ?? ''),
      name: String(folder.path ?? folder.name ?? '未命名文件夹'),
    }))
    return [{ id: null, name: '根目录' }, ...folders]
  }

  /** 已有标签列表（按使用次数排序）。 */
  async listTags(): Promise<TagOption[]> {
    const data = await (await this.mcp()).callTool<{ tags?: Array<Record<string, unknown>> }>(
      'list_tags',
      { limit: 100 },
    )
    return (data.tags ?? []).map((tag) => ({
      id: String(tag.id ?? ''),
      name: String(tag.name ?? ''),
    }))
  }

  /** 新建一个持久标签；同名已存在时直接复用现有标签。 */
  async createTag(rawName: string): Promise<TagOption> {
    const name = sanitizeTag(rawName)
    if (!name) throw new Error('标签名不能为空')
    const data = await (await this.mcp()).callTool<{ tag?: Record<string, unknown> }>(
      'create_tag',
      { operation_id: operationId(), name },
    )
    if (data.tag) {
      return { id: String(data.tag.id ?? ''), name: String(data.tag.name ?? name) }
    }
    const existing = (await this.listTags()).find(
      (tag) => tag.name.toLowerCase() === name.toLowerCase(),
    )
    if (existing) return existing
    return { id: '', name }
  }

  /** 上传图片到云端存储，返回可直接插入正文的 Markdown。 */
  async uploadImage(input: {
    base64: string
    filename: string
    mime: string
  }): Promise<UploadImageResult> {
    if (input.base64.length > 30_000_000) {
      throw new Error('图片过大，请压缩后再上传（上限约 22MB）')
    }
    const data = await (await this.mcp()).callTool<Record<string, unknown>>(
      'upload_attachment',
      {
        operation_id: operationId(),
        filename: input.filename.slice(0, 180),
        mime: input.mime.slice(0, 255),
        data: input.base64,
      },
    )
    return {
      id: String(data.id ?? ''),
      filename: String(data.filename ?? input.filename),
      markdown: String(data.markdown ?? `![${input.filename}](/api/files/${String(data.id ?? '')})`),
      width: typeof data.width === 'number' ? data.width : undefined,
      height: typeof data.height === 'number' ? data.height : undefined,
    }
  }

  /** 新建笔记。标签写入正文，文件夹走 create_note 的 folder_id。 */
  async createNote(input: CreateNoteInput): Promise<CreateNoteResult> {
    const content = composeContent(input.content, input.tags, input.sourceUrl)
    const args: Record<string, unknown> = {
      operation_id: operationId(),
      content,
    }
    if (input.title?.trim()) args.title = input.title.trim().slice(0, 512)
    if (input.folderId) args.folder_id = input.folderId

    const data = await (await this.mcp()).callTool<{ note?: Record<string, unknown> }>(
      'create_note',
      args,
    )
    const note = data.note
    if (!note) throw new Error('云端未返回新建笔记结果')
    return {
      id: String(note.id ?? ''),
      title: String(note.title ?? ''),
      url: String(note.url ?? ''),
      rev: Number(note.rev ?? 1),
    }
  }
}
