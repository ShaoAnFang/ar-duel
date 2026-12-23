import {WEAPONS, type WeaponId} from '../config'
import type {Point} from '../core/types'
import {el} from './dom'
import {prefersReducedMotion} from './effects'
import {FLASH_IMAGE, weaponArt, type Frame, type Stance} from './weaponArt'

export type WeaponPose = {
  weaponId: WeaponId
  ammo: number
  reloading: boolean
  /** 正透過瞄具看出去；換彈時要傳 false */
  aiming: boolean
  alive: boolean
}

/** 槍口火光的直徑，單位和 weaponArt 的座標相同。太大會擋住瞄準的目標 */
const FLASH_SIZE: Record<Stance, number> = {hip: 66, aim: 38}
/** 滑套後退的時間 */
const SLIDE_OPEN_MS = 65

type Kick = {translate: string; rotate: string; scale: number}
const REST: Kick = {translate: '0 0', rotate: '0deg', scale: 1}
/**
 * 後座力最大時的樣子。瞄準時連發只能以準心為中心放大，不能移動，
 * 否則準星會一直偏離真正的瞄準點。
 */
const KICKS: Record<Stance, {automatic: Kick; single: Kick}> = {
  hip: {
    automatic: {translate: '2.5% 2%', rotate: '1.5deg', scale: 1.02},
    single: {translate: '5% 3%', rotate: '6deg', scale: 1.05}
  },
  aim: {
    automatic: {translate: '0 0', rotate: '0deg', scale: 1.05},
    single: {translate: '0 -4%', rotate: '0deg', scale: 1.1}
  }
}
/** 瞄準時手機轉動只讓槍微微傾斜：槍每偏移 1% 傾斜幾度 */
const AIM_TILT = 0.35

export type WeaponView = {
  root: HTMLElement
  update: (pose: WeaponPose) => void
  /** 槍口火光和後座力 */
  fire: () => void
  /** 單位是螢幕高度的百分比 */
  setSway: (offset: Point) => void
}

/**
 * 平常拿著和瞄準是兩組圖片，瞄準時切換。
 * 平常那組有三層，才能同時晃動、換姿勢和後座：晃動 > 姿勢 > 後座力。
 */
export function createWeaponView(): WeaponView {
  const hip = createGun('hip')
  const aim = createGun('aim')
  const pose = el('div', 'weapon-pose', hip.root)
  const sway = el('div', 'weapon-sway', pose)
  const sight = el('div', 'weapon-sight', aim.root)
  const root = el('div', 'weapon-view', sway, sight)
  root.setAttribute('aria-hidden', 'true')

  let shownWeapon: WeaponId | null = null
  let isAiming = false

  return {
    root,
    update: ({weaponId, ammo, reloading, aiming, alive}) => {
      if (weaponId !== shownWeapon) {
        shownWeapon = weaponId
        hip.draw(weaponId)
        aim.draw(weaponId)
      }
      // 打空後滑套會停在後面，換好彈才回來
      hip.lockOpen(ammo === 0)
      aim.lockOpen(ammo === 0)
      isAiming = aiming
      root.classList.toggle('aiming', aiming)
      pose.classList.toggle('reloading', reloading)
      pose.classList.toggle('lowered', !alive)
    },
    fire: () => {
      if (!shownWeapon || prefersReducedMotion()) return
      const gun = isAiming ? aim : hip
      gun.fire(WEAPONS[shownWeapon])
    },
    setSway: ({x, y}) => {
      // 外層的邊長是螢幕高度的一半，所以百分比要乘 2
      sway.style.translate = `${(x * 2).toFixed(2)}% ${(y * 2).toFixed(2)}%`
      // 以準心為中心傾斜，準星頂端不會離開瞄準點
      sight.style.rotate = `${(x * AIM_TILT).toFixed(2)}deg`
    }
  }
}

function createGun(stance: Stance) {
  const flash = picture('muzzle-flash')
  flash.src = FLASH_IMAGE
  const closed = picture()
  const open = picture()
  // 火光在槍的後面，會被槍身擋住一部分
  const root = el('div', `weapon-kick ${stance}`, flash, closed, open)
  let lockedOpen = false

  return {
    root,
    draw: (weaponId: WeaponId) => {
      const {image, openImage, frame, muzzle} = weaponArt(weaponId, stance)
      closed.src = image
      open.src = openImage ?? image
      place(closed, frame)
      place(open, frame)
      const size = FLASH_SIZE[stance]
      place(flash, {left: muzzle.x - size / 2, top: muzzle.y - size / 2, width: size, height: size})
    },
    lockOpen: (locked: boolean) => {
      lockedOpen = locked
      closed.style.opacity = locked ? '0' : '1'
      open.style.opacity = locked ? '1' : '0'
    },
    fire: ({automatic, fireIntervalMs}: {automatic: boolean; fireIntervalMs: number}) => {
      const kick = KICKS[stance][automatic ? 'automatic' : 'single']
      restart(root, [REST, {...kick, offset: 0.2}, REST], {
        duration: Math.max(fireIntervalMs, 140),
        easing: 'ease-out'
      })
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
    }
  }
}

function restart(element: Element, frames: Keyframe[], options: KeyframeAnimationOptions): void {
  element.getAnimations().forEach(animation => animation.cancel())
  element.animate(frames, options)
}

function picture(className = ''): HTMLImageElement {
  const image = el('img', className)
  image.alt = ''
  image.draggable = false
  // 第一次瞄準時就要立刻出現，不能先空一格
  image.decoding = 'sync'
  return image
}

/** 外層的邊長是 100 單位，所以座標可以直接當百分比 */
function place(image: HTMLImageElement, {left, top, width, height}: Frame): void {
  Object.assign(image.style, {left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%`})
}
