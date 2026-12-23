import {detectInAppBrowser} from '../core/inAppBrowser'
import {el} from './dom'

/** 在 LINE 等 App 的內建瀏覽器開啟時顯示提醒；一般瀏覽器回傳空陣列 */
export function inAppBrowserNotice(): HTMLElement[] {
  const app = detectInAppBrowser(navigator.userAgent)
  if (!app) return []
  return [
    el(
      'p',
      'notice',
      `你正在使用 ${app} 的內建瀏覽器，相機可能無法使用。請從選單選擇「用預設瀏覽器開啟」，改用 Safari 或 Chrome。`
    )
  ]
}
