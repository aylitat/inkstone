/**
 * 轻量 MCP 客户端：通过 Bearer API Key 调用 Inkstone 的 /mcp 端点。
 *
 * 服务端为 stateless handler 且 CORS 全开，initialize 只为兼容带会话的实现；
 * 即使 initialize 失败也继续直接调用 tools/call（stateless 模式支持）。
 * 响应兼容 application/json 与 text/event-stream（SSE）。
 */
import type { QcConfig } from './types'

const PROTOCOL_VERSION = '2025-11-25'

interface RpcError {
  code?: number
  message?: string
}

interface ToolPayload {
  isError?: boolean
  content?: Array<{ type?: string; text?: string }>
  structuredContent?: Record<string, unknown>
}

interface RpcResponse {
  id?: number | string
  result?: ToolPayload
  error?: RpcError
}

function endpointOf(config: QcConfig): string {
  return `${config.serverUrl.replace(/\/+$/, '')}/mcp`
}

function authHeaders(config: QcConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': PROTOCOL_VERSION,
  }
}

/** 从 JSON 或 SSE 文本中取出与 id 对应的 JSON-RPC 响应。 */
function parseRpc(text: string, id: number): RpcResponse {
  const trimmed = text.trim()
  const candidates: string[] = []

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    candidates.push(trimmed)
  } else {
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith('data:')) candidates.push(line.slice(5).trim())
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as RpcResponse | RpcResponse[]
      if (Array.isArray(parsed)) {
        const match = parsed.find((item) => item.id === id)
        if (match) return match
        if (parsed.length) return parsed[parsed.length - 1]
      } else if (parsed && typeof parsed === 'object') {
        return parsed
      }
    } catch {
      // 跳过非 JSON 行（SSE 的 event:/id: 等）
    }
  }

  throw new Error('无法解析 MCP 响应')
}

/** 把工具返回的 text 字段解析成对象，并拆掉 structuredData 的 data 外壳。 */
function unwrapPayload(result: ToolPayload | undefined): Record<string, unknown> {
  if (!result) throw new Error('MCP 工具未返回结果')

  if (result.isError) {
    const raw = result.content?.[0]?.text ?? 'MCP 工具执行失败'
    let message = raw
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string }
      message = parsed.error?.message || parsed.message || raw
    } catch {
      // 原样展示
    }
    throw new Error(message)
  }

  const raw = result.content?.[0]?.text
  if (!raw) throw new Error('MCP 工具返回内容为空')
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error('MCP 工具返回内容不是合法 JSON')
  }
  if (!data || typeof data !== 'object') return {}
  const record = data as Record<string, unknown>
  return isRecord(record.data) ? (record.data as Record<string, unknown>) : record
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export class McpClient {
  private sessionId: string | null = null
  private initPromise: Promise<void> | null = null
  private nextId = 1

  constructor(
    private readonly config: QcConfig,
    // 必须用箭头函数包一层：直接把全局 fetch 作为参数保存后，以 this.fetchImpl(...) 调用
    // 会丢失 this 绑定，在 webview / service worker 中触发 Illegal invocation。
    private readonly fetchImpl: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {}

  /** 调用一个 MCP 工具，返回拆解后的数据对象。 */
  async callTool<T extends Record<string, unknown>>(
    name: string,
    args: Record<string, unknown>,
  ): Promise<T> {
    await this.ensureInitialized()
    const id = this.nextId++
    const response = await this.post({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name, arguments: args },
    })
    const parsed = parseRpc(await response.text(), id)
    if (parsed.error) throw new Error(parsed.error.message || `MCP 调用失败 (${parsed.error.code})`)
    return unwrapPayload(parsed.result) as T
  }

  /** 握手一次；多个并发调用共享同一个 Promise，避免竞态。失败不阻断直接调用（stateless 模式不需要会话）。 */
  private ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.doInitialize().catch(() => {
        // stateless / 严格鉴权场景下忽略握手失败，后续 tools/call 自带 Bearer。
      })
    }
    return this.initPromise
  }

  private async doInitialize(): Promise<void> {
    const id = this.nextId++
    const response = await this.post({
      jsonrpc: '2.0',
      id,
      method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'inkstone-quick-capture', version: '0.1.0' },
      },
    })
    const session = response.headers.get('mcp-session-id')
    if (session) this.sessionId = session
    await response.text()
    await this.post({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    })
  }

  private async post(body: Record<string, unknown>): Promise<Response> {
    const headers = authHeaders(this.config)
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId
    const response = await this.fetchImpl(endpointOf(this.config), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
    if (response.status === 401 || response.status === 403) {
      const detail = await response.text().catch(() => '')
      throw new Error(`MCP 鉴权失败 (${response.status})：${detail || '(无响应体)'}`)
    }
    if (!response.ok) {
      throw new Error(`MCP 请求失败 (${response.status}): ${await response.text()}`)
    }
    const session = response.headers.get('mcp-session-id')
    if (session) this.sessionId = session
    return response
  }
}
