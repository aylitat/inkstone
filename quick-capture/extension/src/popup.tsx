import { useEffect, useRef, useState, type ClipboardEvent } from 'react'
import { QcClient, type FolderOption } from '@qc/shared'
import { TagInput, FolderSelect, UploadQueue, type UploadItem } from '@qc/ui'
import { chromeConfigStore } from './config-store'
import '../../ui/styles.css'
import './styles.css'

const client = new QcClient(chromeConfigStore)

interface PageData {
  title: string
  url: string
  text: string
  images: string[]
}

function readAsDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}

/** 浏览器弹窗：快速捕捉 + 收录当前页。 */
export function Popup() {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [folders, setFolders] = useState<FolderOption[]>([{ id: null, name: '根目录' }])
  const [tags, setTags] = useState<string[]>([])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [status, setStatus] = useState('')
  const [sending, setSending] = useState(false)
  const [configured, setConfigured] = useState(true)
  const [keepOnTop, setKeepOnTop] = useState(true)
  const [sourceUrl, setSourceUrl] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    void (async () => {
      const [config, topSetting] = await Promise.all([
        chromeConfigStore.get(),
        chrome.storage.sync.get('keepOnTop'),
      ])
      setKeepOnTop((topSetting.keepOnTop as boolean | undefined) ?? true)
      if (!config?.serverUrl || !config.apiKey) {
        setConfigured(false)
        return
      }
      try {
        const [folderList, tagList] = await Promise.all([client.listFolders(), client.listTags()])
        setFolders(folderList)
        setSuggestions(tagList.map((tag) => tag.name))
      } catch (error) {
        setStatus((error as Error).message)
      }
    })()
  }, [])

  const insertAtCursor = (text: string) => {
    const element = textareaRef.current
    if (!element) {
      setContent((current) => `${current}\n${text}`)
      return
    }
    const start = element.selectionStart
    const end = element.selectionEnd
    setContent((current) => current.slice(0, start) + text + current.slice(end))
    requestAnimationFrame(() => {
      element.focus()
      element.setSelectionRange(start + text.length, start + text.length)
    })
  }

  const uploadFile = async (file: File) => {
    const id = globalThis.crypto.randomUUID()
    const filename = file.name || `image-${Date.now()}.png`
    const thumbnail = await readAsDataURL(file)
    setUploads((current) => [...current, { id, filename, thumbnail, status: 'uploading' }])
    try {
      const base64 = thumbnail.slice(thumbnail.indexOf(',') + 1)
      const result = await client.uploadImage({ base64, filename, mime: file.type || 'image/png' })
      setUploads((current) => current.map((item) => (
        item.id === id ? { ...item, status: 'done', markdown: result.markdown } : item
      )))
      insertAtCursor(`\n${result.markdown}\n`)
    } catch (error) {
      setUploads((current) => current.map((item) => (
        item.id === id ? { ...item, status: 'error', error: (error as Error).message } : item
      )))
    }
  }

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files: File[] = []
    for (const item of Array.from(event.clipboardData.items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (file) files.push(file)
      }
    }
    if (!files.length) return
    event.preventDefault()
    for (const file of files) void uploadFile(file)
  }

  const capturePage = async () => {
    setStatus('')
    // 独立 popup 窗口的 currentWindow 不是目标网页；从 background 取点击图标时记录的网页标签 id。
    const info = await chrome.runtime.sendMessage({ type: 'getSourceTab' }) as { tabId: number | null }
    let tabId = info?.tabId ?? null
    if (tabId == null) {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      tabId = tab?.id ?? null
    }
    if (tabId == null) {
      setStatus('无法获取目标网页标签页')
      return
    }
    let page: PageData | undefined
    try {
      // 通过 background 用 executeScript 直接注入提取函数，不依赖 content script 是否已注入。
      const result = await chrome.runtime.sendMessage({ type: 'extractPageFromTab', tabId }) as {
        ok: boolean
        page?: PageData
        error?: string
      }
      if (!result?.ok || !result.page) {
        setStatus(`当前页面无法读取：${result?.error ?? '不支持的页面'}`)
        return
      }
      page = result.page
    } catch (error) {
      setStatus(`当前页面无法读取：${String(error)}`)
      return
    }
    if (!page) return
    if (page.title) setTitle(page.title)
    if (page.url) setSourceUrl(page.url)
    const block = page.text
    setContent((current) => (current.trim() ? `${current.trim()}\n\n${block}` : block))
    for (const url of page.images) void uploadFromUrl(url)
  }

  const uploadFromUrl = async (url: string) => {
    try {
      const response = await fetch(url)
      const blob = await response.blob()
      const name = decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'page-image.png')
      await uploadFile(new File([blob], name, { type: blob.type || 'image/png' }))
    } catch (error) {
      setStatus(`页面图片上传失败：${(error as Error).message}`)
    }
  }

  const save = async () => {
    if (!title.trim() && !content.trim()) {
      setStatus('写点什么再保存')
      return
    }
    setSending(true)
    setStatus('')
    try {
      const result = await client.createNote({ title, content, folderId, tags, sourceUrl })
      setStatus(`已保存：${result.title || '未命名笔记'}`)
      setTitle('')
      setContent('')
      setTags([])
      setSourceUrl('')
      setUploads([])
    } catch (error) {
      setStatus((error as Error).message)
    } finally {
      setSending(false)
    }
  }

  if (!configured) {
    return (
      <div className="popup">
        <p>请先在选项页配置远端地址与 API Key。</p>
        <button type="button" onClick={() => chrome.runtime.openOptionsPage()}>打开设置</button>
      </div>
    )
  }

  return (
    <div className="popup">
      <header className="popup-header">
        <span>快速捕捉</span>
        <div>
          <label className="top-toggle" title="开启后窗口始终保持在前（焦点被切走时自动拉回）">
            <input
              type="checkbox"
              checked={keepOnTop}
              onChange={(event) => {
                const next = event.target.checked
                setKeepOnTop(next)
                void chrome.storage.sync.set({ keepOnTop: next })
              }}
            />
            置顶
          </label>
          <button type="button" className="send" disabled={sending} onClick={() => void save()}>
            {sending ? '保存中…' : '保存'}
          </button>
          <button type="button" onClick={() => void capturePage()}>收录当前页</button>
          <button type="button" onClick={() => chrome.runtime.openOptionsPage()}>设置</button>
        </div>
      </header>
      <input
        className="title-input"
        value={title}
        placeholder="标题（可选）"
        onChange={(event) => setTitle(event.target.value)}
      />
      <FolderSelect folders={folders} value={folderId} onChange={setFolderId} />
      <textarea
        ref={textareaRef}
        className="content-input"
        value={content}
        placeholder="写下想法，或粘贴文本 / 图片…"
        onChange={(event) => setContent(event.target.value)}
        onPaste={onPaste}
      />
      <TagInput tags={tags} suggestions={suggestions} onChange={setTags} />
      <footer>
        <span className={`status ${status && !status.startsWith('已保存') ? 'error' : ''}`}>{status}</span>
      </footer>
      <UploadQueue
        items={uploads}
        onRemove={(id) => setUploads((current) => current.filter((item) => item.id !== id))}
      />
    </div>
  )
}
