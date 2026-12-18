import { useEffect, useState } from 'react'
import { QcClient, type QcConfig } from '@qc/shared'
import { chromeConfigStore } from './config-store'
import '../../ui/styles.css'
import './styles.css'

/** 扩展选项页：远端地址 + API Key。 */
export function Options() {
  const [serverUrl, setServerUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [status, setStatus] = useState('')

  useEffect(() => {
    void chromeConfigStore.get().then((config) => {
      setServerUrl(config?.serverUrl ?? '')
      setApiKey(config?.apiKey ?? '')
    })
  }, [])

  const save = async () => {
    setStatus('')
    if (!serverUrl.trim() || !apiKey.trim()) {
      setStatus('请填写远端地址与 API Key')
      return
    }
    const config: QcConfig = { serverUrl: serverUrl.trim(), apiKey: apiKey.trim() }
    await chromeConfigStore.set(config)
    setStatus('已保存')
  }

  const test = async () => {
    setStatus('')
    try {
      const folders = await new QcClient(chromeConfigStore).listFolders()
      setStatus(`连接成功，共 ${folders.length} 个文件夹选项`)
    } catch (error) {
      setStatus(`连接失败：${(error as Error).message}`)
    }
  }

  return (
    <div className="options">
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
      <div className="options-actions">
        <button type="button" onClick={() => void save()}>保存</button>
        <button type="button" onClick={() => void test()}>测试连接</button>
      </div>
      {status && <p className="options-status">{status}</p>}
      <p className="options-hint">在网页版「设置 → MCP」中生成 API Key，并开启 notes:write 写入权限。</p>
    </div>
  )
}
