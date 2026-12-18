/** 基于 Tauri store 的配置持久化，实现 shared 的 ConfigStore 接口。 */
import { load, type Store } from '@tauri-apps/plugin-store'
import type { ConfigStore, QcConfig } from '@qc/shared'

let storePromise: Promise<Store> | null = null

function getStore(): Promise<Store> {
  if (!storePromise) storePromise = load('quick-capture.json')
  return storePromise
}

export const tauriConfigStore: ConfigStore = {
  async get(): Promise<QcConfig | null> {
    const store = await getStore()
    return (await store.get<QcConfig>('config')) ?? null
  },
  async set(config: QcConfig): Promise<void> {
    const store = await getStore()
    await store.set('config', config)
    await store.save()
  },
}

export async function readSetting<T>(key: string, fallback: T): Promise<T> {
  const store = await getStore()
  return (await store.get<T>(key)) ?? fallback
}

export async function writeSetting<T>(key: string, value: T): Promise<void> {
  const store = await getStore()
  await store.set(key, value)
  await store.save()
}
