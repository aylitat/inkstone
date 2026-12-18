export {}

interface PageData {
  title: string
  url: string
  text: string
  images: string[]
}

/** 提取当前页：优先选中文本，否则取 article/main 正文；附带页面图片地址。 */
function extractPage(): PageData {
  const selection = globalThis.getSelection()?.toString().trim() ?? ''
  const root: Element = document.querySelector('article, main, [role="main"]') ?? document.body
  const text = (selection || root.textContent || document.body.innerText || '').trim()
  const images = selection
    ? []
    : Array.from(root.querySelectorAll('img'))
        .map((image) => image.currentSrc || image.src || '')
        .filter((src) => src.startsWith('http://') || src.startsWith('https://'))
        .slice(0, 5)
  return { title: document.title, url: location.href, text, images }
}

chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
  if (message?.type === 'extractPage') {
    sendResponse(extractPage())
    return true
  }
})
