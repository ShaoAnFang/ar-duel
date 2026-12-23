import type {MatchState, PlayerProfile, ReloadMsg, ShotMsg, ShotResult} from '../core/types'

export type NetErrorCode =
  | 'room-full'
  | 'peer-connect-failed'
  | 'relay-failed'
  | 'identity-failed'
  | 'other'

export type NetError = {code: NetErrorCode; detail: string}

/** sentAtMs 是送出者的時鐘，只用來發現兩支手機時間差太多，不拿來計時 */
export type Heartbeat = {sentAtMs: number}

export type ConnectionInfo = {
  pingMs: number
  /** 資料實際走的路徑，例如「區網直連」；查不到時是 null */
  route: string | null
}

/**
 * 遊戲邏輯只認得這個介面，不直接使用 trystero。
 * 玩家一律用 userId 識別；所有 on* 都只會收到其他玩家的事件。
 */
export interface Transport {
  readonly selfId: string
  readonly hostId: string
  readonly roomId: string

  /** 目前連著的其他玩家 */
  connectedIds: () => string[]
  /** 已經連著的玩家也會立刻通知 */
  onConnect: (handler: (userId: string) => void) => void
  onDisconnect: (handler: (userId: string) => void) => void

  setProfile: (profile: PlayerProfile) => void
  /** 已經收到的資料也會立刻通知；內容已檢查過格式 */
  onProfile: (handler: (userId: string, profile: PlayerProfile) => void) => void

  sendHeartbeat: (message: Heartbeat) => void
  onHeartbeat: (handler: (userId: string, message: Heartbeat) => void) => void

  /** 玩家送給房主；內容已檢查過格式 */
  sendShot: (message: ShotMsg) => void
  onShot: (handler: (userId: string, message: ShotMsg) => void) => void
  sendReload: (message: ReloadMsg) => void
  onReload: (handler: (userId: string, message: ReloadMsg) => void) => void

  /** 只有房主能送；其他人送出會被拒絕 */
  publishMatch: (state: MatchState) => void
  /** 只會收到別人（也就是房主）的狀態；最近一次的狀態也會立刻通知 */
  onMatch: (handler: (state: MatchState) => void) => void
  publishShotResult: (result: ShotResult) => void
  onShotResult: (handler: (result: ShotResult) => void) => void

  onError: (handler: (error: NetError) => void) => void
  inspect: (userId: string) => Promise<ConnectionInfo>
  leave: () => Promise<void>
}
