import type {MatchState, ReloadMsg, ShotMsg, ShotResult} from '../core/types'
import type {Transport} from '../net/transport'

/**
 * 玩家和裁判之間的管道。房主的射擊不經過網路，但走的是同一個介面，
 * 所以 clientSession 不需要知道自己是不是房主。
 */
export type MatchLink = {
  sendShot: (message: ShotMsg) => void
  sendReload: (message: ReloadMsg) => void
  onMatch: (handler: (state: MatchState) => void) => void
  onShotResult: (handler: (result: ShotResult) => void) => void
}

export const remoteLink = (transport: Transport): MatchLink => ({
  sendShot: transport.sendShot,
  sendReload: transport.sendReload,
  onMatch: transport.onMatch,
  onShotResult: transport.onShotResult
})
