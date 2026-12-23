import {describe, expect, it} from 'vitest'
import {HIT} from '../config'
import {buildHitZones, hitTest, LANDMARK} from './hitTest'
import type {Point, PoseLandmark, VideoSize} from './types'

const HD: VideoSize = {width: 1280, height: 720}
const NOW = 10_000

type Joint = keyof typeof LANDMARK
type Body = Record<Joint, Point>

/** 正面站立的人，單位是公分，原點在雙肩中央，y 往下 */
const STANDING: Body = {
  nose: {x: 0, y: -25},
  leftEar: {x: 8, y: -27},
  rightEar: {x: -8, y: -27},
  leftShoulder: {x: 18, y: 0},
  rightShoulder: {x: -18, y: 0},
  leftElbow: {x: 32, y: 26},
  rightElbow: {x: -32, y: 26},
  leftWrist: {x: 42, y: 50},
  rightWrist: {x: -42, y: 50},
  leftHip: {x: 12, y: 50},
  rightHip: {x: -12, y: 50},
  leftKnee: {x: 14, y: 92},
  rightKnee: {x: -14, y: 92},
  leftAnkle: {x: 15, y: 134},
  rightAnkle: {x: -15, y: 134}
}

type SceneOptions = {
  /** 每公分幾個像素，越大代表越近 */
  scale?: number
  video?: VideoSize
  body?: Partial<Body>
  hidden?: readonly Joint[]
}

/** 把人擺進畫面，讓身上的 aimAt（公分）剛好落在影片正中央 */
function poseAimedAt(aimAt: Point, options: SceneOptions = {}): PoseLandmark[] {
  const {scale = 2, video = HD, body = {}, hidden = []} = options
  const joints = {...STANDING, ...body}
  const landmarks: PoseLandmark[] = Array.from({length: 33}, () => ({x: 0, y: 0, visibility: 0}))
  for (const [name, index] of Object.entries(LANDMARK) as [Joint, number][]) {
    const joint = joints[name]
    landmarks[index] = {
      x: 0.5 + ((joint.x - aimAt.x) * scale) / video.width,
      y: 0.5 + ((joint.y - aimAt.y) * scale) / video.height,
      visibility: hidden.includes(name) ? 0.49 : 0.95
    }
  }
  return landmarks
}

function shootAt(aimAt: Point, options: SceneOptions = {}) {
  return hitTest({
    pose: {landmarks: poseAimedAt(aimAt, options), updatedAtMs: NOW},
    video: options.video ?? HD,
    nowMs: NOW
  })
}

describe('各部位', () => {
  it.each([
    ['鼻子', {x: 0, y: -25}, 'head'],
    ['額頭', {x: 0, y: -35}, 'head'],
    ['胸口', {x: 0, y: 15}, 'torso'],
    ['腹部', {x: 0, y: 40}, 'torso'],
    ['肩膀外緣', {x: 22, y: 6}, 'torso'],
    ['上臂', {x: 29, y: 20}, 'limb'],
    ['前臂', {x: -38, y: 40}, 'limb'],
    ['大腿', {x: 13, y: 75}, 'limb'],
    ['小腿', {x: -15, y: 115}, 'limb']
  ] as const)('%s', (_name, aimAt, part) => {
    expect(shootAt(aimAt)).toEqual({part, reason: 'hit'})
  })

  it.each([
    ['頭頂上方', {x: 0, y: -60}],
    ['身體旁邊', {x: 80, y: 20}],
    ['兩腿之間', {x: 0, y: 115}],
    ['腳下', {x: 0, y: 160}]
  ])('%s沒命中', (_name, aimAt) => {
    expect(shootAt(aimAt)).toEqual({part: null, reason: 'outside'})
  })
})

describe('重疊優先順序', () => {
  it('手擋在臉前面算頭', () => {
    const body = {leftElbow: {x: 10, y: 0}, leftWrist: {x: 0, y: -25}}
    expect(shootAt({x: 0, y: -25}, {body}).part).toBe('head')
  })

  it('手擋在胸前算軀幹', () => {
    const body = {leftElbow: {x: 20, y: 25}, leftWrist: {x: 0, y: 20}}
    expect(shootAt({x: 0, y: 20}, {body}).part).toBe('torso')
  })

  it('低頭時頭和軀幹重疊算頭', () => {
    const body = {nose: {x: 0, y: 2}, leftEar: {x: 8, y: -2}, rightEar: {x: -8, y: -2}}
    expect(shootAt({x: 0, y: 5}, {body}).part).toBe('head')
  })
})

describe('關節看不見', () => {
  it('手肘看不見，那隻手臂就打不到', () => {
    expect(shootAt({x: 29, y: 20}, {hidden: ['leftElbow']}).part).toBeNull()
  })

  it('只有手腕看不見時，上臂仍然打得到', () => {
    expect(shootAt({x: 29, y: 20}, {hidden: ['leftWrist']}).part).toBe('limb')
    expect(shootAt({x: 40, y: 45}, {hidden: ['leftWrist']}).part).toBeNull()
  })

  it('鼻子和雙耳都看不見就沒有頭', () => {
    const hidden: Joint[] = ['nose', 'leftEar', 'rightEar']
    expect(shootAt({x: 0, y: -25}, {hidden}).part).toBeNull()
  })

  it('側臉只看得到一隻耳朵時，仍然打得到頭', () => {
    expect(shootAt({x: 0, y: -25}, {hidden: ['leftEar']}).part).toBe('head')
  })

  it('可見度剛好等於門檻可以使用', () => {
    const landmarks = poseAimedAt({x: 0, y: 15}).map(l => ({...l, visibility: HIT.minVisibility}))
    const result = hitTest({pose: {landmarks, updatedAtMs: NOW}, video: HD, nowMs: NOW})
    expect(result.part).toBe('torso')
  })

  it('缺一個肩膀就沒有軀幹', () => {
    expect(shootAt({x: 0, y: 20}, {hidden: ['leftShoulder']}).part).toBeNull()
  })

  it('全部看不見時沒命中，也不會產生 NaN', () => {
    const hidden = Object.keys(LANDMARK) as Joint[]
    expect(shootAt({x: 0, y: 0}, {hidden})).toEqual({part: null, reason: 'outside'})
  })

  it('只看得到腿時仍然打得到腿', () => {
    const legs: Joint[] = ['leftHip', 'leftKnee', 'leftAnkle', 'rightHip', 'rightKnee', 'rightAnkle']
    const hidden = (Object.keys(LANDMARK) as Joint[]).filter(name => !legs.includes(name))
    expect(shootAt({x: 13, y: 75}, {hidden}).part).toBe('limb')
  })
})

describe('髖部看不見時推估軀幹', () => {
  const noHips: Joint[] = ['leftHip', 'rightHip']

  it('髖部看得見時不推估', () => {
    expect(buildHitZones(poseAimedAt({x: 0, y: 15}), HD).torso?.estimated).toBe(false)
  })

  it('近距離只看得到上半身時，胸口仍然算軀幹', () => {
    const options = {scale: 9, hidden: noHips}
    expect(shootAt({x: 0, y: 20}, options).part).toBe('torso')
    expect(buildHitZones(poseAimedAt({x: 0, y: 20}, options), HD).torso?.estimated).toBe(true)
  })

  it('推估的範圍和真實軀幹差不多長', () => {
    expect(shootAt({x: 0, y: 48}, {hidden: noHips}).part).toBe('torso')
    expect(shootAt({x: 0, y: 72}, {hidden: noHips}).part).toBeNull()
  })

  it('只缺一邊髖部也能組成軀幹', () => {
    expect(shootAt({x: 5, y: 30}, {hidden: ['leftHip']}).part).toBe('torso')
  })

  it('推估一定往身體下方，不受左右肩順序影響', () => {
    const mirrored = {leftShoulder: {x: -18, y: 0}, rightShoulder: {x: 18, y: 0}}
    expect(shootAt({x: 0, y: 30}, {hidden: noHips, body: mirrored}).part).toBe('torso')
  })

  it('側身時雙肩幾乎重疊，也不會往旁邊推估', () => {
    const body = {
      leftShoulder: {x: 1, y: -2},
      rightShoulder: {x: -1, y: 2},
      nose: {x: 12, y: -25},
      leftEar: {x: 0, y: -27},
      rightEar: {x: 1, y: -27}
    }
    expect(shootAt({x: 0, y: 25}, {hidden: noHips, body}).part).toBe('torso')
    expect(shootAt({x: 30, y: 15}, {hidden: [...noHips, 'leftElbow'], body}).part).toBeNull()
  })
})

describe('側身', () => {
  const sideways = {
    nose: {x: 12, y: -25},
    leftEar: {x: 0, y: -27},
    rightEar: {x: 1, y: -27},
    leftShoulder: {x: 1, y: 0},
    rightShoulder: {x: -1, y: 0},
    leftHip: {x: 1, y: 50},
    rightHip: {x: -1, y: 50}
  }

  it('肩寬縮成一條線時，仍然打得到軀幹和頭', () => {
    expect(shootAt({x: 5, y: 25}, {body: sideways}).part).toBe('torso')
    expect(shootAt({x: 5, y: -25}, {body: sideways}).part).toBe('head')
  })

  it('身體扭轉讓左右髖部交叉時，軀幹兩側仍然打得到', () => {
    const body = {leftHip: {x: -12, y: 50}, rightHip: {x: 12, y: 50}}
    expect(shootAt({x: 13, y: 25}, {body}).part).toBe('torso')
  })
})

describe('骨架過期', () => {
  const landmarks = poseAimedAt({x: 0, y: 15})
  const shootAfter = (ageMs: number) =>
    hitTest({pose: {landmarks, updatedAtMs: NOW - ageMs}, video: HD, nowMs: NOW})

  it('剛好 200 ms 還有效', () => {
    expect(shootAfter(200)).toEqual({part: 'torso', reason: 'hit'})
  })

  it('超過 200 ms 當作沒命中', () => {
    expect(shootAfter(201)).toEqual({part: null, reason: 'stale'})
  })

  it('沒有骨架', () => {
    expect(hitTest({pose: null, video: HD, nowMs: NOW})).toEqual({part: null, reason: 'no-pose'})
  })

  it('影片還沒有尺寸時當作沒有骨架', () => {
    const pose = {landmarks, updatedAtMs: NOW}
    expect(hitTest({pose, video: {width: 0, height: 0}, nowMs: NOW}).reason).toBe('no-pose')
  })
})

describe('不同長寬比', () => {
  const targets = [
    {x: 0, y: -25},
    {x: 0, y: 15},
    {x: 29, y: 20},
    {x: 0, y: -60},
    {x: 0, y: 115}
  ]

  it.each([
    ['橫向 16:9', {width: 1280, height: 720}],
    ['直向 9:16', {width: 720, height: 1280}],
    ['4:3', {width: 640, height: 480}],
    ['正方形', {width: 720, height: 720}]
  ])('%s 的判定結果相同', (_name, video) => {
    expect(targets.map(target => shootAt(target, {video}).part)).toEqual([
      'head',
      'torso',
      'limb',
      null,
      null
    ])
  })
})

describe('遠近大小', () => {
  it.each([
    ['很近', 8],
    ['中距離', 2],
    ['很遠', 0.5]
  ])('%s 時，命中範圍跟著身體縮放', (_name, scale) => {
    expect(shootAt({x: 0, y: -25}, {scale}).part).toBe('head')
    expect(shootAt({x: 0, y: -60}, {scale}).part).toBeNull()
    expect(shootAt({x: 0, y: 15}, {scale}).part).toBe('torso')
    expect(shootAt({x: 60, y: 15}, {scale}).part).toBeNull()
  })

  it('頭的半徑和距離成正比', () => {
    const radius = (scale: number) =>
      buildHitZones(poseAimedAt({x: 0, y: 0}, {scale}), HD).head?.radius ?? NaN
    expect(radius(4) / radius(1)).toBeCloseTo(4)
  })
})
