import type {WeaponId} from '../config'
import type {Point} from '../core/types'

/**
 * 槍的外型：用立方體定義（單位公分），再投影成 2D SVG。
 * 這樣透視一定正確，而且槍管的延長線會剛好通過準心。
 *
 * 槍的座標：x 向右、y 向下、z 沿著槍管往前，原點在槍機後端。
 */
type Vector = readonly [number, number, number]
type Box = {
  at: Vector
  size: Vector
  /** 色相、飽和度、亮度 */
  color: Vector
  /** 前後傾斜的角度，正值代表下端往後 */
  tilt?: number
}
type Model = {
  /** 槍機後端相對於眼睛的位置 */
  position: Vector
  muzzle: Vector
  /** 由遠到近，後面的會蓋住前面的 */
  boxes: readonly Box[]
}

/** 座標以準心為原點，螢幕上緣和下緣是 ±100 */
export type WeaponArt = {svg: string; muzzle: Point}

const FOCAL_LENGTH = 215
/** 槍管延長線在這個距離和視線交會 */
const CONVERGE_AT = 300
const LIGHT: Vector = normalize([-0.45, -0.8, -0.4])

const STEEL: Vector = [212, 12, 34]
const DARK: Vector = [215, 14, 20]
const GRIP: Vector = [28, 10, 23]
const GLOVE: Vector = [205, 16, 27]
const SLEEVE: Vector = [95, 16, 30]
const ACCENT: Vector = [38, 95, 55]
const LENS: Vector = [188, 70, 45]

/** 握著握把的右手和前臂 */
const rightHand = (x: number, y: number, z: number): Box[] => [
  ...[0, 1, 2].map(
    (i): Box => ({at: [x - 1.7, y + 2 + i * 1.75, z + 1.6], size: [1.5, 1.6, 4.6], color: GLOVE, tilt: 12})
  ),
  {at: [x + 0.5, y + 3.6, z - 1.6], size: [4.2, 6.4, 3], color: GLOVE, tilt: 12},
  {at: [x - 1.7, y + 0.1, z + 1.4], size: [1.3, 1.4, 5.6], color: GLOVE},
  {at: [x + 1.6, y + 6.6, z - 7], size: [5.4, 5.4, 9], color: SLEEVE, tilt: -24}
]

const MODELS: Record<WeaponId, Model> = {
  pistol: {
    position: [8.2, 8.4, 25],
    muzzle: [0, -1.6, 19.6],
    boxes: [
      {at: [0, -1.6, 18.6], size: [1.3, 1.3, 1.6], color: DARK},
      {at: [0, 0.5, 11], size: [2.2, 1.7, 11], color: DARK},
      {at: [0, 2.9, 8], size: [0.8, 0.5, 4.4], color: DARK},
      {at: [0, 4.4, 2.6], size: [2.5, 7.4, 4.4], color: GRIP, tilt: 12},
      {at: [0, -1.6, 9], size: [2.7, 2.7, 18], color: STEEL},
      ...[0, 1, 2, 3].map(
        (i): Box => ({at: [-1.38, -1.5, 3.8 - i * 0.8], size: [0.1, 1.9, 0.35], color: DARK})
      ),
      {at: [0, -3.2, 16.8], size: [0.4, 0.6, 0.7], color: ACCENT},
      {at: [-0.75, -3.2, 1.2], size: [0.6, 0.6, 0.8], color: DARK},
      {at: [0.75, -3.2, 1.2], size: [0.6, 0.6, 0.8], color: DARK},
      ...rightHand(0, 0.8, 1.8)
    ]
  },
  rifle: {
    position: [9.4, 11.2, 25],
    muzzle: [0, -1.4, 47],
    boxes: [
      {at: [0, -1.4, 44.6], size: [1.9, 1.9, 4.4], color: DARK},
      {at: [0, -1.4, 38], size: [1.1, 1.1, 9], color: STEEL},
      {at: [0, -3.6, 33.4], size: [0.5, 2, 0.8], color: DARK},
      {at: [0, -1.2, 25.5], size: [3.7, 4, 17], color: GRIP},
      // 左手托住護木
      {at: [-0.2, 2.2, 24], size: [4.6, 2.6, 7], color: GLOVE},
      {at: [-2.3, 0, 24], size: [1.1, 3.6, 6.4], color: GLOVE},
      {at: [0, 7, 12.6], size: [2.2, 11, 5], color: DARK, tilt: -10},
      {at: [0, 0.2, 8.5], size: [4, 5, 17], color: STEEL},
      {at: [-2.05, -0.4, 10], size: [0.1, 1.5, 6], color: DARK},
      {at: [0, -2.75, 15], size: [1.7, 0.9, 30], color: DARK},
      {at: [0, -3.7, 9.5], size: [1.5, 1.2, 4], color: DARK},
      {at: [0, -5.5, 9.5], size: [3, 3, 6], color: DARK},
      {at: [0, -5.5, 6.4], size: [2.1, 2.1, 0.3], color: LENS},
      ...rightHand(0, 3, 2.4)
    ]
  }
}

export const WEAPON_ART: Record<WeaponId, WeaponArt> = {
  pistol: draw(MODELS.pistol),
  rifle: draw(MODELS.rifle)
}

function draw({position, muzzle, boxes}: Model): WeaponArt {
  const forward = normalize(subtract([0, 0, CONVERGE_AT], position))
  const right = normalize(cross([0, 1, 0], forward))
  const down = cross(forward, right)
  const toWorld = ([x, y, z]: Vector): Vector => [
    position[0] + right[0] * x + down[0] * y + forward[0] * z,
    position[1] + right[1] * x + down[1] * y + forward[1] * z,
    position[2] + right[2] * x + down[2] * y + forward[2] * z
  ]
  const project = ([x, y, z]: Vector): Point => ({
    x: round((x / z) * FOCAL_LENGTH),
    y: round((y / z) * FOCAL_LENGTH)
  })

  const polygons = boxes.flatMap(box =>
    boxFaces(box).flatMap(face => {
      const corners = face.map(toWorld)
      const [a, b, c] = corners
      if (!a || !b || !c) return []
      const normal = normalize(cross(subtract(b, a), subtract(c, a)))
      // 背對眼睛的面不用畫
      if (dot(normal, a) >= 0) return []
      const [hue, saturation, lightness] = box.color
      const shade = 0.55 + 0.75 * Math.max(0, dot(normal, LIGHT))
      const fill = `hsl(${hue} ${saturation}% ${round(lightness * shade)}%)`
      const points = corners.map(project).map(({x, y}) => `${x},${y}`).join(' ')
      return [`<polygon points="${points}" fill="${fill}" stroke="${fill}"/>`]
    })
  )
  return {
    svg: `<g stroke-width="0.7" stroke-linejoin="round">${polygons.join('')}</g>`,
    muzzle: project(toWorld(muzzle))
  }
}

/** 六個面，頂點順序讓法向量朝外 */
function boxFaces({at, size, tilt = 0}: Box): Vector[][] {
  const angle = (tilt * Math.PI) / 180
  const corner = (sx: number, sy: number, sz: number): Vector => {
    const y = (size[1] / 2) * sy
    const z = (size[2] / 2) * sz
    return [
      at[0] + (size[0] / 2) * sx,
      at[1] + y * Math.cos(angle) + z * Math.sin(angle),
      at[2] - y * Math.sin(angle) + z * Math.cos(angle)
    ]
  }
  const quads: Vector[][] = [
    [corner(-1, -1, -1), corner(-1, 1, -1), corner(1, 1, -1), corner(1, -1, -1)],
    [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1)],
    [corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1)],
    [corner(-1, 1, -1), corner(-1, 1, 1), corner(1, 1, 1), corner(1, 1, -1)],
    [corner(-1, -1, -1), corner(-1, -1, 1), corner(-1, 1, 1), corner(-1, 1, -1)],
    [corner(1, -1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(1, -1, 1)]
  ]
  return quads
}

function subtract(a: Vector, b: Vector): Vector {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

function dot(a: Vector, b: Vector): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function cross(a: Vector, b: Vector): Vector {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function normalize(v: Vector): Vector {
  const length = Math.hypot(...v)
  return [v[0] / length, v[1] / length, v[2] / length]
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
