import {button, el} from '../dom'
import {inAppBrowserNotice} from '../inAppBrowserNotice'
import {createNameField} from '../nameField'

export type HomeScreenOptions = {
  onCreateRoom: (name: string) => void
  /** 只在 debug 模式提供 */
  onOpenRange: (() => void) | null
}

export function createHomeScreen({onCreateRoom, onOpenRange}: HomeScreenOptions): HTMLElement {
  const name = createNameField()
  const root = el(
    'main',
    'panel-screen scrollable',
    el('h1', '', 'AR 對戰'),
    el('p', '', '兩個人在同一個房間，各拿一支手機。由一個人開房，另一個人掃 QR Code 加入。'),
    ...inAppBrowserNotice(),
    name.root,
    button('開房', 'primary-button', () => {
      const value = name.read()
      if (value) onCreateRoom(value)
    })
  )
  if (onOpenRange) root.append(button('單機命中測試', 'text-button', onOpenRange))
  return root
}
