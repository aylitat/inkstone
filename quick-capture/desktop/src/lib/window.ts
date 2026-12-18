/** 弹窗定位：首次放主屏右下角；之后记忆用户调整过的尺寸与位置。 */
import { currentMonitor, getCurrentWindow, type Monitor } from '@tauri-apps/api/window'
import { PhysicalPosition, PhysicalSize } from '@tauri-apps/api/dpi'
import { readSetting, writeSetting } from './store'

export interface WindowBounds {
  size: { width: number; height: number }
  position: { x: number; y: number }
}

export async function restoreBounds(): Promise<void> {
  const window = getCurrentWindow()
  const saved = await readSetting<WindowBounds | null>('bounds', null)
  if (saved?.size && saved?.position) {
    await window.setSize(new PhysicalSize(saved.size.width, saved.size.height))
    await window.setPosition(new PhysicalPosition(saved.position.x, saved.position.y))
    return
  }
  const monitor: Monitor | null = await currentMonitor()
  const size = await window.innerSize()
  if (monitor?.workArea) {
    const area = monitor.workArea
    await window.setPosition(new PhysicalPosition(
      area.position.x + area.size.width - size.width - 24,
      area.position.y + area.size.height - size.height - 24,
    ))
  }
}

/** 监听拖拽/缩放，防抖保存尺寸和位置。 */
export async function watchBounds(): Promise<() => void> {
  const window = getCurrentWindow()
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const size = await window.innerSize()
      const position = await window.outerPosition()
      await writeSetting<WindowBounds>('bounds', {
        size: { width: size.width, height: size.height },
        position: { x: position.x, y: position.y },
      })
    }, 400)
  }
  const unResize = await window.onResized(schedule)
  const unMove = await window.onMoved(schedule)
  return () => {
    unResize()
    unMove()
  }
}
