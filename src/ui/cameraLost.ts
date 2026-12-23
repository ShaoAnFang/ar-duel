import type {Camera} from '../vision/camera'
import {button, el} from './dom'

/** 相機中斷時蓋在畫面上的提示，按下按鈕重新啟動 */
export function createCameraLostCover(
  camera: Camera,
  onRestarted: () => void
): {root: HTMLElement; show: (message: string) => void; hide: () => void} {
  const text = el('p')
  const restart = async () => {
    try {
      await camera.start()
      root.hidden = true
      onRestarted()
    } catch (err) {
      text.textContent = err instanceof Error ? err.message : String(err)
    }
  }
  const root = el(
    'div',
    'cover',
    text,
    button('重新啟動相機', 'primary-button', () => void restart())
  )
  root.hidden = true

  return {
    root,
    show: message => {
      text.textContent = message
      root.hidden = false
    },
    hide: () => {
      root.hidden = true
    }
  }
}
