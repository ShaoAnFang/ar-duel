import {FEEL} from '../config'
import {el} from './dom'

/** 使用者在系統設定開了「減少動態效果」：不播後座力、火光、晃動 */
export const prefersReducedMotion = (): boolean =>
  matchMedia('(prefers-reduced-motion: reduce)').matches

export type HurtEffect = {
  root: HTMLElement
  hurt: () => void
  dispose: () => void
}

/**
 * 被打中時的紅色邊框和畫面晃動（iPhone 網頁不能震動）。
 * shaken 要同時包含影片和準心所在的元素，一起晃才不會讓準心偏離影片中央。
 */
export function createHurtEffect(shaken: readonly HTMLElement[]): HurtEffect {
  const root = el('div', 'hurt-border')
  let fadeTimer: ReturnType<typeof setTimeout> | undefined
  let shakes: Animation[] = []

  const shake = () => {
    if (prefersReducedMotion() || shakes.some(({playState}) => playState === 'running')) return
    const px = FEEL.shakePx
    const frames = [
      {translate: '0 0'},
      {translate: `${px}px ${-px * 0.6}px`},
      {translate: `${-px * 0.8}px ${px * 0.5}px`},
      {translate: `${px * 0.4}px ${-px * 0.2}px`},
      {translate: '0 0'}
    ]
    shakes = shaken.map(element => element.animate(frames, {duration: FEEL.shakeMs, easing: 'ease-out'}))
  }

  return {
    root,
    hurt: () => {
      // 連續受傷時只延長時間，不重新閃一次
      root.classList.add('visible')
      clearTimeout(fadeTimer)
      fadeTimer = setTimeout(() => root.classList.remove('visible'), FEEL.hurtHoldMs)
      shake()
    },
    dispose: () => {
      clearTimeout(fadeTimer)
      shakes.forEach(animation => animation.cancel())
    }
  }
}
