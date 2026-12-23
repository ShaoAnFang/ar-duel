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

export type Phase = 'lobby' | 'countdown' | 'playing' | 'roundEnd' | 'paused' | 'matchEnd'

export type Combatant = {
  /** 比賽開始時鎖定，中途改選不影響這場 */
  weaponId: WeaponId
  hp: number
  ammo: number
  alive: boolean
  reloading: boolean
  roundWins: number
}

export type EndReason = 'score' | 'disconnected'

/** 房主廣播的比賽狀態。時間只傳剩餘毫秒，因為兩支手機的時鐘不一定一致。 */
export type MatchState = {
  phase: Phase
  round: number
  phaseRemainingMs: number
  combatants: Record<string, Combatant>
  /** 最近結束的回合由誰獲勝；null 代表平手或還沒結束 */
  roundWinnerId: string | null
  winnerId: string | null
  endReason: EndReason | null
}

export type ReloadMsg = {round: number}

export type ShotMsg = {
  shotId: string
  round: number
  targetId: string | null
  part: BodyPart | null
}

export type ShotResult = {
  shotId: string
  shooterId: string
  targetId: string | null
  part: BodyPart | null
  damage: number
  targetHp: number | null
  killed: boolean
}
