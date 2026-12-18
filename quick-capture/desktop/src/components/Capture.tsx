import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { QcClient, docxToMarkdown, isDocxFile, type FolderOption } from '@qc/shared'
import { tauriConfigStore } from '../lib/store'
import { tauriFetch } from '../lib/tauri-fetch'
import { applyHotkey, loadHotkey } from '../lib/shortcut'
import { restoreBounds, watchBounds } from '../lib/window'
import { TagInput, FolderSelect, UploadQueue, type UploadItem } from '@qc/ui'

const client = new QcClient(tauriConfigStore, tauriFetch)

function readAsDataURL(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
}

/** 右下角快速捕捉主窗口。 */
export function Capture() {
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [folders, setFolders] = useState<FolderOption[]>([{ id: null, name: '根目录' }])
  const [tags, setTags] = useState<string[]>([])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const [status, setStatus] = useState('')
  const [sending, setSending] = useState(false)
  const [fileDropping, setFileDropping] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const captureWindow = useRef(getCurrentWindow())

  const show = () => {
    void captureWindow.current.show()
    void captureWindow.current.setFocus()
  }

  useEffect(() => {
    let stopWatching: (() => void) | undefined
    void (async () => {
      // 文件夹/标签加载必须最先执行且独立 try：下面桌面专属的窗口 API 若抛错，
      // 不能阻断数据加载（扩展端没有这些调用，所以此前只有桌面端拉取失败）。
      try {
        const [folderList, tagList] = await Promise.all([client.listFolders(), client.listTags()])
        setFolders(folderList)
        setSuggestions(tagList.map((tag) => tag.name))
      } catch (error) {
        setStatus(`加载文件夹/标签失败：${(error as Error).message}`)
      }
      // 每步独立 try：Tauri invoke 失败抛的是字符串（非 Error），统一用 String(error) 显示。
      // 这样任一步失败都不会阻断其他步骤，且能定位到具体是哪一步。
      const runStep = async (label: string, fn: () => Promise<void> | void) => {
        try {
          await fn()
        } catch (error) {
          setStatus(`${label}失败：${String(error)}`)
        }
      }
      await runStep('恢复窗口位置', async () => { await restoreBounds() })
      await runStep('监听窗口变化', async () => { stopWatching = await watchBounds() })
      await runStep('显示窗口', async () => { show() })
      await runStep('加载热键', async () => {
        const hotkey = await loadHotkey()
        await applyHotkey(hotkey, hotkey, show)
      })
    })()
    return () => stopWatching?.()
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
    const filename = file.name || `paste-${Date.now()}.png`
    const thumbnail = await readAsDataURL(file)
    setUploads((current) => [...current, { id, filename, thumbnail, status: 'uploading' }])
    try {
      const base64 = thumbnail.slice(thumbnail.indexOf(',') + 1)
      const result = await client.uploadImage({
        base64,
        filename,
        mime: file.type || 'image/png',
      })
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

  const onDrop = async (event: DragEvent<HTMLDivElement>) => {
    const docs = Array.from(event.dataTransfer.files).filter(isDocxFile)
    setFileDropping(false)
    if (!docs.length) return
    event.preventDefault()
    for (const file of docs) {
      try {
        const markdown = await docxToMarkdown(await file.arrayBuffer())
        insertAtCursor(`\n${markdown}\n`)
      } catch (error) {
        setStatus(`导入 Word 文档失败：${String(error)}`)
      }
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

  const send = async () => {
    if (!title.trim() && !content.trim()) {
      setStatus('写点什么再保存')
      return
    }
    setSending(true)
    setStatus('')
    try {
      const result = await client.createNote({ title, content, folderId, tags })
      setStatus(`已保存：${result.title || '未命名笔记'}`)
      setTitle('')
      setContent('')
      setTags([])
      setUploads([])
      setTimeout(() => {
        void captureWindow.current.hide()
        setStatus('')
      }, 800)
    } catch (error) {
      setStatus((error as Error).message)
    } finally {
      setSending(false)
    }
  }

  const openSettings = async () => {
    try {
      let settings = await WebviewWindow.getByLabel('settings')
      if (!settings) {
        settings = new WebviewWindow('settings', { url: '/', title: '设置' })
      }
      await settings.show()
      await settings.setFocus()
    } catch (error) {
      setStatus(`打开设置失败：${(error as Error).message}`)
    }
  }

  return (
    <div
      className="capture"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setFileDropping(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setFileDropping(false)
      }}
      onDrop={(event) => void onDrop(event)}
    >
      {fileDropping && <div className="docx-drop-mask">松开以导入 Word 文档</div>}
      <header className="capture-header" data-tauri-drag-region>
        <span className="capture-title">快速捕捉</span>
        <div className="capture-actions">
          <button type="button" className="send" disabled={sending} onClick={() => void send()}>
            {sending ? '保存中…' : '保存到云端'}
          </button>
          <button type="button" onClick={() => void openSettings()}>设置</button>
          <button type="button" onClick={() => void captureWindow.current.hide()}>收起</button>
        </div>
      </header>
      <div className="capture-body">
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
          placeholder="写下想法，或直接粘贴文本 / 图片…"
          onChange={(event) => setContent(event.target.value)}
          onPaste={onPaste}
          autoFocus
        />
        <TagInput tags={tags} suggestions={suggestions} onChange={setTags} />
      </div>
      <footer className="capture-footer">
        <span className={`status ${status && !status.startsWith('已保存') ? 'error' : ''}`}>{status}</span>
      </footer>
      <UploadQueue
        items={uploads}
        onRemove={(id) => setUploads((current) => current.filter((item) => item.id !== id))}
      />
    </div>
  )
}
