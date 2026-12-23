import type {BodyPart} from '../core/types'
import {el} from './dom'

export type Crosshair = {
  elements: HTMLElement[]
  /** 開火的瞬間，不等命中結果 */
  kick: () => void
  /** 準心變色並在下方顯示文字；part 是 null 代表沒命中 */
  showHit: (part: BodyPart | null, text: string) => void
}

export function createCrosshair(): Crosshair {
  const mark = el('div', 'crosshair')
  const label = el('div', 'shot-result')
  label.setAttribute('role', 'status')
  let resetTimer: ReturnType<typeof setTimeout> | undefined

  return {
    elements: [mark, label],
    kick: () => {
      mark.getAnimations().forEach(animation => animation.cancel())
      mark.animate([{scale: 1.35}, {scale: 1}], {duration: 140, easing: 'ease-out'})
    },
    showHit: (part, text) => {
      label.textContent = text
      mark.dataset.part = label.dataset.part = part ?? 'miss'
      // 重新觸發動畫：連續命中時每一槍都要有反應
      label.getAnimations().forEach(animation => animation.cancel())
      label.animate([{opacity: 1}, {opacity: 1, offset: 0.7}, {opacity: 0}], {
        duration: 900,
        fill: 'forwards'
      })
      clearTimeout(resetTimer)
      resetTimer = setTimeout(() => delete mark.dataset.part, 300)
    }
  }
}
