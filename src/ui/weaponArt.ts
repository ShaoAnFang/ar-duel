import flash from '../assets/weapons/flash.webp'
import pistolOpen from '../assets/weapons/pistol-open.webp'
import pistol from '../assets/weapons/pistol.webp'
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
  /** 槍機後端相對於眼睛的位置 */
  position: Vector
  muzzle: Vector
}

/** 座標以準心為原點，螢幕上緣和下緣是 ±100 */
export type Frame = {left: number; top: number; width: number; height: number}
export type WeaponArt = {
  image: string
  /** 滑套退到底的樣子；看不到槍機動作的槍沒有 */
  openImage: string | null
  frame: Frame
  muzzle: Point
}

export const FOCAL_LENGTH = 215
/** 槍管延長線在這個距離和視線交會，所以槍永遠指著準心 */
const CONVERGE_AT = 300

const MODELS: Record<WeaponId, Model> = {
  pistol: {position: [8.2, 8.4, 25], muzzle: [0, -1.75, 18.8]},
  rifle: {position: [9.4, 11.2, 25], muzzle: [0, -0.45, 48]}
}

/** 圖片涵蓋的範圍。下緣要超出螢幕，後座力和晃動時才不會露出切邊 */
export const WEAPON_FRAMES: Record<WeaponId, Frame> = {
  pistol: {left: 0, top: 10, width: 130, height: 115},
  rifle: {left: -30, top: 5, width: 165, height: 120}
}

export const WEAPON_ART: Record<WeaponId, WeaponArt> = {
  pistol: {
    image: pistol,
    openImage: pistolOpen,
    frame: WEAPON_FRAMES.pistol,
    muzzle: projectMuzzle(MODELS.pistol)
  },
  rifle: {
    image: rifle,
    openImage: null,
    frame: WEAPON_FRAMES.rifle,
    muzzle: projectMuzzle(MODELS.rifle)
  }
}

export const FLASH_IMAGE = flash

let preloaded: HTMLImageElement[] = []

/** 進房就先載入，比賽開始時才不會慢一拍出現 */
export function preloadWeaponImages(): void {
  if (preloaded.length) return
  preloaded = [pistol, pistolOpen, rifle, flash].map(url => {
    const image = new Image()
    image.src = url
    return image
  })
}

/** 渲染時的視角，art/render.js 也會用到 */
export function weaponCamera(weaponId: WeaponId) {
  return cameraFor(MODELS[weaponId].position)
}

function cameraFor(position: Vector) {
  const [x, y, z] = position
  const forward = normalize([-x, -y, CONVERGE_AT - z])
  const right = normalize(cross([0, 1, 0], forward))
  return {position, forward, right, down: cross(forward, right)}
}

function projectMuzzle({position, muzzle}: Model): Point {
  const {forward, right, down} = cameraFor(position)
  const [x, y, z] = [0, 1, 2].map(
    axis =>
      (position[axis] ?? 0) +
      (right[axis] ?? 0) * muzzle[0] +
      (down[axis] ?? 0) * muzzle[1] +
      (forward[axis] ?? 0) * muzzle[2]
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
