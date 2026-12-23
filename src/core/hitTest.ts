import {HIT, type HitConfig} from '../config'
import type {BodyPart, Point, PoseFrame, PoseLandmark, VideoSize} from './types'

/** MediaPipe 骨架的關節編號（left / right 是被拍的人自己的左右） */
export const LANDMARK = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28
} as const

type Joint = keyof typeof LANDMARK

const ARM_BONES: readonly [Joint, Joint][] = [
  ['leftShoulder', 'leftElbow'],
  ['leftElbow', 'leftWrist'],
  ['rightShoulder', 'rightElbow'],
  ['rightElbow', 'rightWrist']
]

const LEG_BONES: readonly [Joint, Joint][] = [
  ['leftHip', 'leftKnee'],
  ['leftKnee', 'leftAnkle'],
  ['rightHip', 'rightKnee'],
  ['rightKnee', 'rightAnkle']
]

export type Circle = {center: Point; radius: number}
export type Capsule = {from: Point; to: Point; radius: number}
export type TorsoZone = {
  /** 依序圍成四邊形 */
  corners: readonly [Point, Point, Point, Point]
  /** 四邊形往外擴的距離 */
  margin: number
  /** 髖部看不見，位置是推估的 */
  estimated: boolean
}

/** 命中範圍，單位是影片像素。debug 疊圖直接畫這份資料，確保看到的就是判定用的。 */
export type HitZones = {
  head: Circle | null
  torso: TorsoZone | null
  limbs: readonly Capsule[]
}

export type HitReason = 'hit' | 'outside' | 'stale' | 'no-pose'
export type HitResult = {part: BodyPart | null; reason: HitReason}

export type HitTestInput = {
  pose: PoseFrame | null
  video: VideoSize
  nowMs: number
  /** 正規化瞄準點。畫面永遠以中心裁切和縮放，所以預設就是影片正中央。 */
  aim?: Point
}

const CENTER: Point = {x: 0.5, y: 0.5}
const NO_ZONES: HitZones = {head: null, torso: null, limbs: []}

export function hitTest(input: HitTestInput, config: HitConfig = HIT): HitResult {
  const {pose, video, nowMs, aim = CENTER} = input
  if (!pose || video.width <= 0 || video.height <= 0) return {part: null, reason: 'no-pose'}
  if (nowMs - pose.updatedAtMs > config.maxPoseAgeMs) return {part: null, reason: 'stale'}

  const zones = buildHitZones(pose.landmarks, video, config)
  const part = partAt(zones, {x: aim.x * video.width, y: aim.y * video.height})
  return {part, reason: part ? 'hit' : 'outside'}
}

/** 重疊時的優先順序：頭 > 軀幹 > 四肢 */
function partAt(zones: HitZones, point: Point): BodyPart | null {
  const {head, torso, limbs} = zones
  if (head && distance(point, head.center) <= head.radius) return 'head'
  if (torso && distanceToPolygon(point, torso.corners) <= torso.margin) return 'torso'
  if (limbs.some(limb => distanceToSegment(point, limb.from, limb.to) <= limb.radius)) return 'limb'
  return null
}

export function buildHitZones(
  landmarks: readonly PoseLandmark[],
  video: VideoSize,
  config: HitConfig = HIT
): HitZones {
  // 先換算成像素再算距離，否則長寬比會讓判定變形
  const joint = (name: Joint): Point | null => {
    const landmark = landmarks[LANDMARK[name]]
    if (!landmark || landmark.visibility < config.minVisibility) return null
    return {x: landmark.x * video.width, y: landmark.y * video.height}
  }

  const unit = bodyUnit(joint, config)
  if (unit <= 0) return NO_ZONES

  const capsules = (bones: readonly [Joint, Joint][], radius: number): Capsule[] =>
    bones.flatMap(([a, b]) => {
      const from = joint(a)
      const to = joint(b)
      return from && to ? [{from, to, radius: radius * unit}] : []
    })

  return {
    head: headZone(joint, unit, config),
    torso: torsoZone(joint, unit, config),
    limbs: [...capsules(ARM_BONES, config.armRadius), ...capsules(LEG_BONES, config.legRadius)]
  }
}

type JointLookup = (name: Joint) => Point | null

/**
 * 估計對方的正面肩寬（像素），當作所有命中範圍的比例尺。
 * 每種尺寸轉到某個角度都會縮短，但不會變長，所以取最大值最接近真實大小。
 */
function bodyUnit(joint: JointLookup, config: HitConfig): number {
  const {unitFrom} = config
  const between = (a: Joint, b: Joint): number => {
    const from = joint(a)
    const to = joint(b)
    return from && to ? distance(from, to) : 0
  }

  const unit = Math.max(
    between('leftShoulder', 'rightShoulder') * unitFrom.shoulders,
    between('leftEar', 'rightEar') * unitFrom.ears,
    between('nose', 'leftEar') * unitFrom.noseToEar,
    between('nose', 'rightEar') * unitFrom.noseToEar,
    between('leftShoulder', 'leftHip') * unitFrom.torsoLength,
    between('rightShoulder', 'rightHip') * unitFrom.torsoLength
  )
  if (unit > 0) return unit

  // 手臂常朝鏡頭伸直，近大遠小會嚴重失真，所以只用腿備援
  return Math.max(
    between('leftHip', 'leftKnee') * unitFrom.thigh,
    between('rightHip', 'rightKnee') * unitFrom.thigh,
    between('leftKnee', 'leftAnkle') * unitFrom.shin,
    between('rightKnee', 'rightAnkle') * unitFrom.shin
  )
}

function headZone(joint: JointLookup, unit: number, config: HitConfig): Circle | null {
  const visible = [joint('nose'), joint('leftEar'), joint('rightEar')].filter(p => p !== null)
  if (visible.length === 0) return null
  return {center: average(visible), radius: config.headRadius * unit}
}

function torsoZone(joint: JointLookup, unit: number, config: HitConfig): TorsoZone | null {
  const leftShoulder = joint('leftShoulder')
  const rightShoulder = joint('rightShoulder')
  if (!leftShoulder || !rightShoulder) return null

  let leftHip = joint('leftHip')
  let rightHip = joint('rightHip')
  const estimated = !leftHip || !rightHip
  if (!leftHip || !rightHip) {
    const guess = estimateHips(leftShoulder, rightShoulder, unit, config)
    leftHip ??= guess.left
    rightHip ??= guess.right
  }

  // 身體扭轉時左右髖會和肩膀反向，交換後四邊形才不會變成蝴蝶結
  const across = subtract(rightShoulder, leftShoulder)
  const crossed = dot(across, subtract(rightHip, leftHip)) < 0
  return {
    corners: crossed
      ? [leftShoulder, rightShoulder, leftHip, rightHip]
      : [leftShoulder, rightShoulder, rightHip, leftHip],
    margin: config.torsoMargin * unit,
    estimated
  }
}

/** 近距離時髖部常在畫面外，從雙肩往身體下方推估 */
function estimateHips(
  leftShoulder: Point,
  rightShoulder: Point,
  unit: number,
  config: HitConfig
): {left: Point; right: Point} {
  const across = subtract(rightShoulder, leftShoulder)
  const width = Math.hypot(across.x, across.y)

  // 相機畫面一定是正的，所以身體下方大致就是畫面下方。
  // 肩線夠長時改用它的垂線，才跟得上歪斜的身體；側身時肩線太短，方向不可靠。
  let down: Point = {x: 0, y: 1}
  if (width > unit * 0.5) {
    const normal = {x: -across.y / width, y: across.x / width}
    down = normal.y >= 0 ? normal : {x: -normal.x, y: -normal.y}
  }

  const middle = average([leftShoulder, rightShoulder])
  const length = config.estimatedTorsoLength * unit
  const half = config.estimatedHipWidthRatio / 2
  const hip = (side: number): Point => ({
    x: middle.x + down.x * length + across.x * side,
    y: middle.y + down.y * length + across.y * side
  })
  return {left: hip(-half), right: hip(half)}
}

const subtract = (a: Point, b: Point): Point => ({x: a.x - b.x, y: a.y - b.y})
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

const average = (points: readonly Point[]): Point => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length
})

function distanceToSegment(point: Point, from: Point, to: Point): number {
  const line = subtract(to, from)
  const lengthSquared = dot(line, line)
  if (lengthSquared === 0) return distance(point, from)
  const t = Math.min(1, Math.max(0, dot(subtract(point, from), line) / lengthSquared))
  return distance(point, {x: from.x + line.x * t, y: from.y + line.y * t})
}

/** 在多邊形裡面是 0，外面則是到最近一邊的距離 */
function distanceToPolygon(point: Point, corners: readonly Point[]): number {
  let inside = false
  let nearest = Infinity
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % corners.length] ?? from
    nearest = Math.min(nearest, distanceToSegment(point, from, to))
    if (
      from.y > point.y !== to.y > point.y &&
      point.x < ((to.x - from.x) * (point.y - from.y)) / (to.y - from.y) + from.x
    ) {
      inside = !inside
    }
  })
  return inside ? 0 : nearest
}
