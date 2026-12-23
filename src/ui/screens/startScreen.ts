import {button, el} from '../dom'

export type StartScreen = {
  root: HTMLElement
  showProgress: (text: string) => void
  showError: (text: string) => void
}

export function createStartScreen(onStart: () => void): StartScreen {
  const status = el('p', 'status')
  status.setAttribute('role', 'status')
  const start = button('開始測試', 'primary-button', onStart)

  const root = el(
    'main',
    'start-screen',
    el('h1', '', 'AR 對戰：命中測試'),
    el('p', '', '需要使用後鏡頭。影像只在這支手機上處理，不會上傳或錄影。'),
    el(
      'ul',
      'safety',
      el('li', '', '先清空場地，不要奔跑'),
      el('li', '', '遠離樓梯和玻璃'),
      el('li', '', '只在私人空間玩')
    ),
    start,
    status
  )

  return {
    root,
    showProgress: text => {
      start.disabled = true
      status.classList.remove('error')
      status.textContent = text
    },
    showError: text => {
      start.disabled = false
      status.classList.add('error')
      status.textContent = text
    }
  }
}
