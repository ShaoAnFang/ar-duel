import {button, el} from '../dom'
import {inAppBrowserNotice} from '../inAppBrowserNotice'
import {isInstalledApp} from '../iphoneViewport'
import {createNameField} from '../nameField'

export type HomeScreenOptions = {
  onCreateRoom: (name: string) => void
  /** 只在 debug 模式提供 */
  onOpenRange: (() => void) | null
}

export function createHomeScreen({onCreateRoom, onOpenRange}: HomeScreenOptions): HTMLElement {
  const name = createNameField()
  const notice = inAppBrowserNotice()
  const root = el(
    'main',
    'panel-screen scrollable',
    el('h1', '', 'AR 對戰'),
    el('p', '', '兩個人在同一個房間，各拿一支手機。由一個人開房，另一個人掃 QR Code 加入。'),
    ...notice,
    name.root,
    button('開房', 'primary-button', () => {
      const value = name.read()
      if (value) onCreateRoom(value)
    })
  )
  // App 的內建瀏覽器沒有「加入主畫面」
  if (!notice.length && !isInstalledApp())
    root.append(el('p', 'install-tip', '用瀏覽器的分享或選單「加入主畫面」，之後從圖示打開就沒有網址列。'))
  if (onOpenRange) root.append(button('單機命中測試', 'text-button', onOpenRange))
  return root
}
