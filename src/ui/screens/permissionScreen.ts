import {button, el} from '../dom'
import {inAppBrowserNotice} from '../inAppBrowserNotice'
import {needsMotionPermission} from '../motion'
import {createNameField} from '../nameField'

export type PermissionScreen = {
  root: HTMLElement
  showProgress: (text: string) => void
  showError: (text: string) => void
}

export type PermissionScreenOptions = {
  title: string
  confirmLabel: string
  /** 用邀請連結進來的人沒有經過首頁，在這裡輸入暱稱 */
  askName: boolean
  /** askName 是 false 時，name 會是空字串 */
  onConfirm: (name: string) => void
  onBack: () => void
}

export function createPermissionScreen(options: PermissionScreenOptions): PermissionScreen {
  const {title, confirmLabel, askName, onConfirm, onBack} = options
  const name = askName ? createNameField() : null

  const status = el('p', 'status')
  status.setAttribute('role', 'status')
  const confirm = button(confirmLabel, 'primary-button', () => {
    const value = name ? name.read() : ''
    if (value !== null) onConfirm(value)
  })

  const root = el(
    'main',
    'panel-screen scrollable',
    el('h1', '', title),
    ...inAppBrowserNotice(),
    ...(name ? [name.root] : []),
    el('p', '', '需要使用後鏡頭。影像只在這支手機上處理，不會上傳、錄影或傳給對手。'),
    ...(needsMotionPermission()
      ? [el('p', '', '也會詢問動作感測，用來讓槍隨手機晃動；不允許也可以玩。')]
      : []),
    el(
      'ul',
      'safety',
      el('li', '', '先清空場地，不要奔跑'),
      el('li', '', '遠離樓梯和玻璃'),
      el('li', '', '只在私人空間玩')
    ),
    confirm,
    status,
    button('回首頁', 'text-button', onBack)
  )

  const show = (text: string, isError: boolean) => {
    confirm.disabled = !isError
    status.classList.toggle('error', isError)
    status.textContent = text
  }

  return {
    root,
    showProgress: text => show(text, false),
    showError: text => show(text, true)
  }
}
