import { useEffect, useState } from 'react'
import { WebviewWindow } from '@tauri-apps/api/webviewWindow'
import { enable as enableAutostart, disable as disableAutostart, isEnabled as isAutostartEnabled } from '@tauri-apps/plugin-autostart'
import { QcClient, type QcConfig } from '@qc/shared'
import { tauriConfigStore } from '../lib/store'
import { tauriFetch } from '../lib/tauri-fetch'
import { applyHotkey, DEFAULT_HOTKEY, loadHotkey } from '../lib/shortcut'

/** 设置窗口：远端地址、API Key、全局热键。 */
export function Settings() {
  const [serverUrl, setServerUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [hotkey, setHotkey] = useState(DEFAULT_HOTKEY)
  const [oldHotkey, setOldHotkey] = useState(DEFAULT_HOTKEY)
  const [autostartEnabled, setAutostartEnabled] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    void (async () => {
      const [config, savedHotkey, autostart] = await Promise.all([
        tauriConfigStore.get(),
        loadHotkey(),
        isAutostartEnabled().catch(() => false),
      ])
      setServerUrl(config?.serverUrl ?? '')
      setApiKey(config?.apiKey ?? '')
      setHotkey(savedHotkey)
      setOldHotkey(savedHotkey)
      setAutostartEnabled(autostart)
    })()
  }, [])

  /** 切换开机自启，独立于"保存"按钮，勾选即时生效。 */
  const onAutostartChange = async (checked: boolean) => {
    setAutostartEnabled(checked)
    setStatus('')
    try {
      if (checked) await enableAutostart()
      else await disableAutostart()
      setStatus(checked ? '已开启开机自启' : '已关闭开机自启')
    } catch (error) {
      setAutostartEnabled(!checked)
      setStatus(`开机自启设置失败：${(error as Error).message}`)
    }
  }

  const showCapture = async () => {
    const capture = await WebviewWindow.getByLabel('capture')
    if (capture) {
      void capture.show()
      void capture.setFocus()
    }
  }

  const save = async () => {
    setStatus('')
    if (!serverUrl.trim() || !apiKey.trim()) {
      setStatus('请填写远端地址与 API Key')
      return
    }
    const config: QcConfig = { serverUrl: serverUrl.trim(), apiKey: apiKey.trim() }
    await tauriConfigStore.set(config)
    if (hotkey.trim() && hotkey !== oldHotkey) {
      try {
        await applyHotkey(oldHotkey, hotkey.trim(), () => void showCapture())
        setOldHotkey(hotkey.trim())
      } catch (error) {
        setStatus(`热键注册失败：${(error as Error).message}`)
        return
      }
    }
    setStatus('已保存')
  }

  const test = async () => {
    setStatus('')
    try {
      const folders = await new QcClient(tauriConfigStore, tauriFetch).listFolders()
      setStatus(`连接成功，共 ${folders.length} 个文件夹选项`)
    } catch (error) {
      setStatus(`连接失败：${(error as Error).message}`)
    }
  }

  return (
    <div className="settings">
      <h2>Inkstone Quick Capture 设置</h2>
      <label>
        远端后端地址
        <input
          value={serverUrl}
          placeholder="https://your-inkstone.example.com"
          onChange={(event) => setServerUrl(event.target.value)}
        />
      </label>
      <label>
        API Key（ink_ 开头）
        <input
          type="password"
          value={apiKey}
          placeholder="ink_..."
          onChange={(event) => setApiKey(event.target.value)}
        />
      </label>
      <label>
        全局热键
        <input value={hotkey} onChange={(event) => setHotkey(event.target.value)} />
        <small>格式如 Ctrl+Alt+K、Ctrl+Shift+Space</small>
      </label>
      <label className="settings-checkbox">
        <span>
          <input
            type="checkbox"
            checked={autostartEnabled}
            onChange={(event) => void onAutostartChange(event.target.checked)}
          />
          开机自启
        </span>
        <small>登录 Windows 后自动在托盘启动</small>
      </label>
      <div className="settings-actions">
        <button type="button" onClick={() => void save()}>保存</button>
        <button type="button" onClick={() => void test()}>测试连接</button>
      </div>
      {status && <p className="settings-status">{status}</p>}
      <p className="settings-hint">在网页版「设置 → MCP」中生成 API Key，并开启 notes:write 写入权限。</p>
    </div>
  )
}
