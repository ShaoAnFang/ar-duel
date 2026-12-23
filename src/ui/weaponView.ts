import {WEAPONS, type WeaponId} from '../config'
import type {Point} from '../core/types'
import {el} from './dom'
import {prefersReducedMotion} from './effects'
import {FLASH_IMAGE, WEAPON_ART, type Frame} from './weaponArt'

export type WeaponPose = {
  weaponId: WeaponId
  ammo: number
  reloading: boolean
  aiming: boolean
  alive: boolean
}

/** 槍口火光的直徑，單位和 weaponArt 的座標相同。太大會擋住瞄準的目標 */
const FLASH_SIZE = 66
/** 滑套後退的時間 */
const SLIDE_OPEN_MS = 65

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

  const flash = picture(FLASH_IMAGE, 'muzzle-flash')
  const closed = picture('', '')
  const open = picture('', '')
  // 火光在槍的後面，會被槍身擋住一部分
  kick.append(flash, closed, open)

  let shownWeapon: WeaponId | null = null
  let lockedOpen = false

  const draw = (weaponId: WeaponId) => {
    shownWeapon = weaponId
    const {image, openImage, frame, muzzle} = WEAPON_ART[weaponId]
    closed.src = image
    open.src = openImage ?? image
    place(closed, frame)
    place(open, frame)
    place(flash, {
      left: muzzle.x - FLASH_SIZE / 2,
      top: muzzle.y - FLASH_SIZE / 2,
      width: FLASH_SIZE,
      height: FLASH_SIZE
    })
  }

  return {
    root,
    update: ({weaponId, ammo, reloading, aiming, alive}) => {
      if (weaponId !== shownWeapon) draw(weaponId)
      // 打空後滑套會停在後面，換好彈才回來
      lockedOpen = ammo === 0
      closed.style.opacity = lockedOpen ? '0' : '1'
      open.style.opacity = lockedOpen ? '1' : '0'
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
      if (!lockedOpen) {
        restart(closed, [{opacity: 0}, {opacity: 0}], {duration: SLIDE_OPEN_MS})
        restart(open, [{opacity: 1}, {opacity: 1}], {duration: SLIDE_OPEN_MS})
      }
      // 每次換角度和大小，連發時才不會像同一張貼圖在閃
      const size = (automatic ? 0.8 : 1) * (0.85 + Math.random() * 0.3)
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

function picture(url: string, className: string): HTMLImageElement {
  const image = el('img', className)
  image.alt = ''
  image.draggable = false
  if (url) image.src = url
  return image
}

/** 外層的邊長是 100 單位，所以座標可以直接當百分比 */
function place(image: HTMLImageElement, {left, top, width, height}: Frame): void {
  Object.assign(image.style, {left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`})
}
