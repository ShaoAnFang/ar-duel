import flash from '../assets/weapons/flash.webp'
import pistolAim from '../assets/weapons/pistol-aim.webp'
import pistolAimOpen from '../assets/weapons/pistol-aim-open.webp'
import pistolOpen from '../assets/weapons/pistol-open.webp'
import pistol from '../assets/weapons/pistol.webp'
import rifleAim from '../assets/weapons/rifle-aim.webp'
import rifle from '../assets/weapons/rifle.webp'
import type {WeaponId} from '../config'
import type {Point} from '../core/types'

/**
 * 槍是事先算好的去背圖片，模型和渲染程式在 art/。
 * 這裡的位置、範圍和槍口會同時決定渲染的視角和畫面上的擺放，改了就要重新輸出圖片。
 *
 * 槍的座標：x 向右、y 向下、z 沿著槍管往前，單位公分，原點在槍機後端。
 */
type Vector = readonly [number, number, number]
type Model = {
  /** 平常拿著時，槍機後端相對於眼睛的位置 */
  position: Vector
  muzzle: Vector
  sight: {
    /** 瞄具比槍機後端高多少 */
    height: number
    /** 瞄準時，眼睛在槍機後端的後方多遠 */
    eyeDistance: number
    /** 眼睛到準星的距離，景深對焦在這裡 */
    focus: number
    /** 光圈半徑，越大則近處的照門越模糊 */
    aperture: number
  }
}

/** 座標以準心為原點，螢幕上緣和下緣是 ±100 */
export type Frame = {left: number; top: number; width: number; height: number}
/** hip 是平常拿著，aim 是透過瞄具看出去 */
export type Stance = 'hip' | 'aim'
export type WeaponArt = {
  image: string
  /** 滑套退到底的樣子；看不到槍機動作的槍沒有 */
  openImage: string | null
  frame: Frame
  muzzle: Point
}

export const FOCAL_LENGTH = 215
/** 平常拿著時，槍管延長線在這個距離和視線交會，所以槍永遠指著準心 */
const CONVERGE_AT = 300

const MODELS: Record<WeaponId, Model> = {
  pistol: {
    position: [8.2, 8.4, 25],
    muzzle: [0, -1.75, 18.8],
    sight: {height: 4.05, eyeDistance: 11, focus: 27, aperture: 0.1}
  },
  rifle: {
    position: [9.4, 11.2, 25],
    muzzle: [0, -0.45, 48],
    sight: {height: 6.6, eyeDistance: 1.9, focus: 35, aperture: 0.09}
  }
}

/** 圖片涵蓋的範圍。下緣要超出螢幕，後座力和晃動時才不會露出切邊 */
export const WEAPON_FRAMES: Record<WeaponId, Record<Stance, Frame>> = {
  pistol: {
    hip: {left: 0, top: 10, width: 130, height: 115},
    aim: {left: -80, top: -10, width: 160, height: 125}
  },
  rifle: {
    hip: {left: -30, top: 5, width: 165, height: 120},
    aim: {left: -100, top: -65, width: 190, height: 180}
  }
}

const IMAGES: Record<WeaponId, Record<Stance, {image: string; openImage: string | null}>> = {
  pistol: {
    hip: {image: pistol, openImage: pistolOpen},
    aim: {image: pistolAim, openImage: pistolAimOpen}
  },
  rifle: {
    hip: {image: rifle, openImage: null},
    aim: {image: rifleAim, openImage: null}
  }
}

export function weaponArt(weaponId: WeaponId, stance: Stance): WeaponArt {
  return {
    ...IMAGES[weaponId][stance],
    frame: WEAPON_FRAMES[weaponId][stance],
    muzzle: project(MODELS[weaponId].muzzle, weaponCamera(weaponId, stance))
  }
}

export const FLASH_IMAGE = flash

let preloaded: HTMLImageElement[] = []

/** 進房就先載入，比賽開始時才不會慢一拍出現 */
export function preloadWeaponImages(): void {
  if (preloaded.length) return
  preloaded = [pistol, pistolOpen, pistolAim, pistolAimOpen, rifle, rifleAim, flash].map(url => {
    const image = new Image()
    image.src = url
    return image
  })
}

type Camera = {
  /** 以下都是從眼睛看出去的座標 */
  position: Vector
  right: Vector
  down: Vector
  forward: Vector
  /** 光圈半徑和對焦距離 */
  lens: readonly [number, number]
}

/** 槍和眼睛的相對位置，art/render.js 也會用到 */
export function weaponCamera(weaponId: WeaponId, stance: Stance): Camera {
  const {position, sight} = MODELS[weaponId]
  if (stance === 'aim') {
    // 視線剛好穿過照門和準星，所以準星頂端永遠在畫面正中央
    return {
      position: [0, sight.height, sight.eyeDistance],
      right: [1, 0, 0],
      down: [0, 1, 0],
      forward: [0, 0, 1],
      lens: [sight.aperture, sight.focus]
    }
  }
  const [x, y, z] = position
  const forward = normalize([-x, -y, CONVERGE_AT - z])
  const right = normalize(cross([0, 1, 0], forward))
  return {position, right, down: cross(forward, right), forward, lens: [0, 1]}
}

function project(point: Vector, {position, right, down, forward}: Camera): Point {
  const [x, y, z] = [0, 1, 2].map(
    axis =>
      (position[axis] ?? 0) +
      (right[axis] ?? 0) * point[0] +
      (down[axis] ?? 0) * point[1] +
      (forward[axis] ?? 0) * point[2]
  ) as [number, number, number]
  return {x: (x / z) * FOCAL_LENGTH, y: (y / z) * FOCAL_LENGTH}
}

function cross(a: Vector, b: Vector): Vector {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function normalize(v: Vector): Vector {
  const length = Math.hypot(...v)
  return [v[0] / length, v[1] / length, v[2] / length]
}
