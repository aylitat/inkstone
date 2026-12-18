import type { ConfigStore, QcConfig } from '@qc/shared'
import { syncOriginRule } from './origin-rule'

/** 扩展配置存 chrome.storage.sync，随浏览器账号同步。 */
export const chromeConfigStore: ConfigStore = {
  async get(): Promise<QcConfig | null> {
    const result = await chrome.storage.sync.get('config')
    return (result.config as QcConfig | undefined) ?? null
  },
  async set(config: QcConfig): Promise<void> {
    await chrome.storage.sync.set({ config })
    // 保存后立即同步"移除 Origin"规则，避免用户紧接着测试时规则尚未生效。
    await syncOriginRule(config)
  },
}
