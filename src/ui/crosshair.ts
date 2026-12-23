import type {BodyPart} from '../core/types'
import {el} from './dom'

export type Crosshair = {
  elements: HTMLElement[]
  /** 開火的瞬間，不等命中結果 */
  kick: () => void
  /** 準心變色、顯示命中標記，並在下方顯示文字；part 是 null 代表沒命中 */
  showHit: (part: BodyPart | null, text: string, killed?: boolean) => void
}

export function createCrosshair(): Crosshair {
  const mark = el('div', 'crosshair')
  const marker = el('div', 'hit-marker')
  const label = el('div', 'shot-result')
  label.setAttribute('role', 'status')
  let resetTimer: ReturnType<typeof setTimeout> | undefined

  return {
    elements: [mark, marker, label],
    kick: () => {
      mark.getAnimations().forEach(animation => animation.cancel())
      mark.animate([{scale: 1.35}, {scale: 1}], {duration: 140, easing: 'ease-out'})
    },
    showHit: (part, text, killed = false) => {
      label.textContent = text
      mark.dataset.part = marker.dataset.part = label.dataset.part = part ?? 'miss'
      // 重新觸發動畫：連續命中時每一槍都要有反應
      label.getAnimations().forEach(animation => animation.cancel())
      label.animate([{opacity: 1}, {opacity: 1, offset: 0.7}, {opacity: 0}], {
        duration: 900,
        fill: 'forwards'
      })
      if (part) {
        marker.getAnimations().forEach(animation => animation.cancel())
        const size = killed ? 1.5 : 1
        marker.animate(
          [
            {opacity: 1, scale: size * 1.35},
            {opacity: 1, scale: size, offset: 0.35},
            {opacity: 0, scale: size}
          ],
          {duration: killed ? 600 : 260, easing: 'ease-out'}
        )
      }
      clearTimeout(resetTimer)
      resetTimer = setTimeout(() => delete mark.dataset.part, 300)
    }
  }
}
