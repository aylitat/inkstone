/**
 * 用 Tauri command（Rust reqwest）替代 webview fetch。
 * webview 的 fetch 会带 Origin 头，被 Inkstone MCP 服务端的 Origin 白名单拒绝（403）；
 * Rust 侧 HTTP 不带 Origin，可正常鉴权。
 */
import { invoke } from '@tauri-apps/api/core'

interface RawResponse {
  status: number
  ok: boolean
  headers: Record<string, string>
  body: string
}

function headersToRecord(init?: RequestInit): Record<string, string> {
  const result: Record<string, string> = {}
  if (!init?.headers) return result
  const headers = new Headers(init.headers)
  headers.forEach((value, key) => {
    result[key] = value
  })
  return result
}

/** 与全局 fetch 兼容的最小实现，供 QcClient 注入。 */
export async function tauriFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
  const raw = await invoke<RawResponse>('mcp_http_request', {
    url,
    method: init?.method ?? 'GET',
    headers: headersToRecord(init),
    body: typeof init?.body === 'string' ? init.body : '',
  })
  const headers = new Headers()
  for (const [key, value] of Object.entries(raw.headers ?? {})) {
    headers.set(key, value)
  }
  return new Response(raw.body, {
    status: raw.status,
    statusText: raw.ok ? 'OK' : 'Error',
    headers,
  })
}
