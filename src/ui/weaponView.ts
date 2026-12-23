import {WEAPONS, type WeaponId} from '../config'
import type {Point} from '../core/types'
import {el} from './dom'
import {prefersReducedMotion} from './effects'
import {WEAPON_ART} from './weaponArt'

export type WeaponPose = {weaponId: WeaponId; reloading: boolean; aiming: boolean; alive: boolean}

export type WeaponView = {
  root: HTMLElement
  update: (pose: WeaponPose) => void
  /** 槍口火光和後座力 */
  fire: () => void
  /** 單位是螢幕高度的百分比 */
  setSway: (offset: Point) => void
}

/** 三層各管一種動作，才能同時晃動、換姿勢和後座：晃動 > 姿勢 > 後座力 */
export function createWeaponView(): WeaponView {
  const kick = el('div', 'weapon-kick')
  const pose = el('div', 'weapon-pose', kick)
  const root = el('div', 'weapon-view', pose)
  root.setAttribute('aria-hidden', 'true')

  let shownWeapon: WeaponId | null = null
  let flash: SVGGElement | null = null

  const draw = (weaponId: WeaponId) => {
    shownWeapon = weaponId
    const {svg, muzzle} = WEAPON_ART[weaponId]
    // 內容完全由 weaponArt 產生，沒有外部資料
    kick.innerHTML = `<svg viewBox="0 0 100 100">${svg}
      <g transform="translate(${muzzle.x} ${muzzle.y})"><g class="muzzle-flash">
        <path d="${starPath(9, 17, 6)}" fill="#ffb347"/><path d="${starPath(7, 10, 4)}" fill="#fff3c4"/>
      </g></g></svg>`
    flash = kick.querySelector('.muzzle-flash')
  }

  return {
    root,
    update: ({weaponId, reloading, aiming, alive}) => {
      if (weaponId !== shownWeapon) draw(weaponId)
      pose.classList.toggle('reloading', reloading)
      pose.classList.toggle('aiming', aiming)
      pose.classList.toggle('lowered', !alive)
    },
    fire: () => {
      if (!shownWeapon || prefersReducedMotion()) return
      const {automatic, fireIntervalMs} = WEAPONS[shownWeapon]
      restart(
        kick,
        [
          {translate: '0 0', rotate: '0deg', scale: 1},
          {
            translate: automatic ? '2.5% 2%' : '5% 3%',
            rotate: automatic ? '1.5deg' : '6deg',
            scale: automatic ? 1.02 : 1.05,
            offset: 0.2
          },
          {translate: '0 0', rotate: '0deg', scale: 1}
        ],
        {duration: Math.max(fireIntervalMs, 140), easing: 'ease-out'}
      )
      if (!flash) return
      // 每次換角度和大小，連發時才不會像同一張貼圖在閃
      const size = (automatic ? 0.7 : 1) * (0.85 + Math.random() * 0.3)
      const turn = `${Math.random() * 360}deg`
      restart(
        flash,
        [
          {opacity: 1, rotate: turn, scale: size},
          {opacity: 1, rotate: turn, scale: size, offset: 0.4},
          {opacity: 0, rotate: turn, scale: size * 0.6}
        ],
        {duration: 75}
      )
    },
    setSway: ({x, y}) => {
      // root 的邊長是螢幕高度的一半，所以百分比要乘 2
      root.style.translate = `${(x * 2).toFixed(2)}% ${(y * 2).toFixed(2)}%`
    }
  }
}

function restart(element: Element, frames: Keyframe[], options: KeyframeAnimationOptions): void {
  element.getAnimations().forEach(animation => animation.cancel())
  element.animate(frames, options)
}

function starPath(spikes: number, outer: number, inner: number): string {
  const points = Array.from({length: spikes * 2}, (_, i) => {
    const radius = i % 2 === 0 ? outer : inner
    const angle = (i * Math.PI) / spikes
    return `${(Math.cos(angle) * radius).toFixed(1)} ${(Math.sin(angle) * radius).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}
