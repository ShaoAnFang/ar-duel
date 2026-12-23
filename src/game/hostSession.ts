import {MATCH} from '../config'
import {
  lobbyState,
  referee,
  startMatch,
  toMatchState,
  type RefereeEvent,
  type RefereeState,
  type RejectReason
} from '../core/referee'
import type {MatchState, ShotResult} from '../core/types'
import type {Transport} from '../net/transport'
import type {MatchLink} from './matchLink'
import type {RoomSession, RoomState} from './roomSession'

export type HostSession = {
  /** 房主自己當玩家用的管道，和對手走同一個裁判 */
  link: MatchLink
  /** 頁面進入背景時要立刻暫停，因為手機接著就會凍結網頁 */
  setHidden: (hidden: boolean) => void
  /** debug 用：各種原因被拒絕的次數 */
  rejections: () => Readonly<Partial<Record<RejectReason, number>>>
  dispose: () => void
}

export type HostOptions = {
  transport: Transport
  room: RoomSession
  now?: () => number
}

/** 房主：收動作 → referee → 廣播 */
export function createHostSession(options: HostOptions): HostSession {
  const {transport, room, now = () => performance.now()} = options
  const {selfId} = transport

  let state: RefereeState = lobbyState()
  let hidden = false
  let lastPublishedAt = -Infinity
  const rejected: Partial<Record<RejectReason, number>> = {}
  const matchHandlers: ((state: MatchState) => void)[] = []
  const resultHandlers: ((result: ShotResult) => void)[] = []

  const publish = () => {
    lastPublishedAt = now()
    const wire = toMatchState(state, lastPublishedAt)
    transport.publishMatch(wire)
    matchHandlers.forEach(handler => handler(wire))
  }

  const apply = (event: RefereeEvent) => {
    const before = state
    const outcome = referee(state, event, now())
    state = outcome.state
    if (outcome.rejected) rejected[outcome.rejected] = (rejected[outcome.rejected] ?? 0) + 1
    // 先送結果再送狀態，射手才會先看到傷害數字
    if (outcome.shotResult) {
      const result = outcome.shotResult
      transport.publishShotResult(result)
      resultHandlers.forEach(handler => handler(result))
    }
    if (state !== before) publish()
  }

  const isIdle = () => state.phase === 'lobby' || state.phase === 'matchEnd'

  const handleRoomChange = ({players, everyoneReady}: RoomState) => {
    if (isIdle()) {
      if (!everyoneReady || hidden) return
      const weapons = Object.values(players).flatMap(({userId, profile}) =>
        profile ? [[userId, profile.weaponId] as const] : []
      )
      state = startMatch(Object.fromEntries(weapons), now())
      publish()
      return
    }

    const someoneMissing = Object.keys(state.fighters).some(id => !players[id]?.online)
    if (hidden || someoneMissing) {
      if (state.phase !== 'paused') apply({type: 'pause'})
    } else if (state.phase === 'paused') {
      apply({type: 'resume'})
    }
  }

  transport.onShot((userId, shot) => apply({type: 'shot', shooterId: userId, shot}))
  transport.onReload((userId, reload) => apply({type: 'reload', userId, reload}))
  // 重新整理後裁判狀態就沒了；先廣播一次，讓對手離開舊的比賽畫面
  publish()
  room.onChange(handleRoomChange)

  const timer = setInterval(() => {
    apply({type: 'tick'})
    if (!isIdle() && now() - lastPublishedAt >= MATCH.syncIntervalMs) publish()
  }, MATCH.hostTickMs)

  return {
    link: {
      sendShot: shot => apply({type: 'shot', shooterId: selfId, shot}),
      sendReload: reload => apply({type: 'reload', userId: selfId, reload}),
      onMatch: handler => {
        matchHandlers.push(handler)
        handler(toMatchState(state, now()))
      },
      onShotResult: handler => resultHandlers.push(handler)
    },
    setHidden: next => {
      hidden = next
      handleRoomChange(room.state())
    },
    rejections: () => rejected,
    dispose: () => {
      clearInterval(timer)
      matchHandlers.length = 0
      resultHandlers.length = 0
    }
  }
}
