import { QcClient, type QcConfig } from '@qc/shared'
import { chromeConfigStore } from './config-store'
import { syncOriginRule } from './origin-rule'

interface PageCapture {
  title?: string
  url?: string
  text: string
}

// 用独立 popup 窗口代替 Chrome 的默认 action popup：后者点击外部会自动关闭。
// 独立窗口不会因失焦自动隐藏，符合"弹窗不自动收起"的需求。
let captureWindowId: number | null = null

/** 读取点击图标时记录的网页标签 id（存 session 以防 service worker 被回收）。 */
async function getSourceTabId(): Promise<number | null> {
  const result = await chrome.storage.session.get('sourceTabId')
  return (result.sourceTabId as number | undefined) ?? null
}

/** 记录网页标签 id。 */
async function setSourceTabId(id: number): Promise<void> {
  await chrome.storage.session.set({ sourceTabId: id })
}

/** 读取"置顶"开关（默认开启）。 */
async function isKeepOnTop(): Promise<boolean> {
  const result = await chrome.storage.sync.get('keepOnTop')
  return (result.keepOnTop as boolean | undefined) ?? true
}

// 软置顶：Chrome 扩展 API 不提供原生 alwaysOnTop，只能在焦点切换到其他窗口时把捕捉窗口拉回。
// 通过 storage 开关控制，用户可关闭。
chrome.windows.onFocusChanged.addListener((windowId) => {
  void (async () => {
    if (captureWindowId == null || windowId === captureWindowId) return
    if (windowId === chrome.windows.WINDOW_ID_NONE) return
    if (!await isKeepOnTop()) return
    try {
      await chrome.windows.update(captureWindowId, { focused: true })
    } catch {
      // 窗口已关闭，忽略
    }
  })()
})

async function openCaptureWindow(): Promise<void> {
  if (captureWindowId !== null) {
    try {
      const existing = await chrome.windows.get(captureWindowId)
      if (existing) {
        await chrome.windows.update(captureWindowId, { focused: true })
        return
      }
    } catch {
      captureWindowId = null
    }
  }
  const window = await chrome.windows.create({
    url: chrome.runtime.getURL('index.html'),
    type: 'popup',
    width: 420,
    height: 640,
    focused: true,
  })
  captureWindowId = window?.id ?? null
}

chrome.windows.onRemoved.addListener((windowId) => {
  if (windowId === captureWindowId) captureWindowId = null
})

chrome.action.onClicked.addListener((tab) => {
  if (tab?.id) void setSourceTabId(tab.id)
  void openCaptureWindow()
})

// popup 通过此消息拿到"收录当前页"的目标标签 id。
chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
  if (message?.type === 'getSourceTab') {
    void getSourceTabId().then((tabId) => sendResponse({ tabId }))
    return true
  }
})

// 启动时与配置变更时同步"移除 Origin"的 DNR 规则，确保扩展的 MCP 请求能通过服务端 Origin 校验。
void chromeConfigStore.get().then((config) => syncOriginRule(config))
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.config) {
    syncOriginRule((changes.config.newValue as QcConfig | undefined) ?? null)
  }
})

/** 在目标标签页执行的页面提取函数（必须自包含，不能引用外部变量）。 */
function extractPageInTab(): { title: string; url: string; text: string; images: string[] } {
  const selection = globalThis.getSelection()?.toString().trim() ?? ''
  const root: Element = document.querySelector('article, main, [role="main"]') ?? document.body
  const text = (selection || root.textContent || document.body.innerText || '').trim()
  const images = selection
    ? []
    : Array.from(root.querySelectorAll('img'))
        .map((image) => (image as HTMLImageElement).currentSrc || (image as HTMLImageElement).src || '')
        .filter((src) => src.startsWith('http://') || src.startsWith('https://'))
        .slice(0, 5)
  return { title: document.title, url: location.href, text, images }
}

/** 在指定标签页注入并执行提取函数，返回页面数据。不依赖 content script 是否已注入。 */
chrome.runtime.onMessage.addListener(
  (message: { type?: string; tabId?: number }, _sender, sendResponse) => {
    if (message?.type !== 'extractPageFromTab' || message.tabId == null) return
    void (async () => {
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: message.tabId! },
          func: extractPageInTab,
        })
        sendResponse({ ok: true, page: results?.[0]?.result })
      } catch (error) {
        sendResponse({ ok: false, error: String(error) })
      }
    })()
    return true
  },
)

/** 后台 service worker：持有 host 权限，负责把当前页内容写成云端笔记。 */
chrome.runtime.onMessage.addListener(
  (message: { type?: string; payload?: PageCapture }, _sender, sendResponse) => {
    if (message?.type !== 'capturePage' || !message.payload) return
    void (async () => {
      try {
        const title = message.payload?.title?.trim() || '网页摘录'
        const sourceUrl = message.payload?.url?.trim() || undefined
        const content = message.payload?.text ?? ''
        const result = await new QcClient(chromeConfigStore).createNote({ title, content, sourceUrl })
        sendResponse({ ok: true, result })
      } catch (error) {
        sendResponse({ ok: false, error: (error as Error).message })
      }
    })()
    return true
  },
)
