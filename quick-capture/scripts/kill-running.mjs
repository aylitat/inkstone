/**
 * 构建前退出正在运行的 Quick Capture 进程，避免占用 exe 导致 tauri build 失败。
 * 用 Windows 原生 taskkill（非 PowerShell）；进程不存在时静默忽略。
 */
import { execSync } from 'node:child_process'

const images = ['inkstone-quick-capture.exe']

for (const image of images) {
  try {
    execSync(`taskkill /F /IM ${image} /T`, { stdio: 'ignore' })
    console.log(`已退出运行中的进程: ${image}`)
  } catch {
    // 进程未运行，或 taskkill 不可用（非 Windows），忽略。
  }
}
