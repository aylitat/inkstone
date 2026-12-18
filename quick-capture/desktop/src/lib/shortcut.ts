/** 全局热键注册：默认 Ctrl+Alt+K，可在设置中修改。 */
import { register, unregister } from '@tauri-apps/plugin-global-shortcut'
import { readSetting, writeSetting } from './store'

export const DEFAULT_HOTKEY = 'Ctrl+Alt+K'

export async function loadHotkey(): Promise<string> {
  return readSetting<string>('hotkey', DEFAULT_HOTKEY)
}

/** 重新注册热键；先注销旧值，避免冲突。 */
export async function applyHotkey(oldKey: string, newKey: string, onTrigger: () => void): Promise<void> {
  try {
    await unregister(oldKey)
  } catch {
    // 旧热键本就未注册，忽略
  }
  await register(newKey, (event) => {
    if (event.state === 'Pressed') onTrigger()
  })
  await writeSetting('hotkey', newKey)
}
