import type {WeaponId} from '../config'


export type BodyPart = 'head' | 'torso' | 'limb'

export type Point = {x: number; y: number}

/** 正規化座標（0 到 1），x 以影片寬、y 以影片高為單位 */
export type PoseLandmark = {x: number; y: number; visibility: number}

export type VideoSize = {width: number; height: number}

export type PoseFrame = {
  landmarks: readonly PoseLandmark[]
  /** 這份骨架算完的時間，用來判斷是否過期 */
  updatedAtMs: number
}

export type PlayerProfile = {name: string; weaponId: WeaponId; ready: boolean}
