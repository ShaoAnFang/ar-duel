import {NET} from '../config'
import type {PlayerProfile} from '../core/types'
import type {NetError, Transport} from '../net/transport'

export type RoomPlayer = {
  userId: string
  /** 剛連上、資料還沒到時是 null */
  profile: PlayerProfile | null
  online: boolean
}

export type RoomState = {
  selfId: string
  hostId: string
  roomId: string
  players: Readonly<Record<string, RoomPlayer>>
  /** 人到齊、都在線上而且都按了準備 */
  everyoneReady: boolean
  /** 找房主找太久了，該提示使用者檢查網路 */
  searchTimedOut: boolean
  clockSkewed: boolean
  error: NetError | null
}

export type RoomSession = {
  state: () => RoomState
  /** 立刻通知一次，之後有變化再通知；回傳取消函式 */
  onChange: (handler: (state: RoomState) => void) => () => void
  updateProfile: (changes: Partial<PlayerProfile>) => void
  /** 停止計時器並離開房間 */
  leave: () => Promise<void>
}

type Remote = {
  profile: PlayerProfile | null
  online: boolean
  lastHeardAt: number
  skewStreak: number
}

export type RoomOptions = {
  transport: Transport
  profile: PlayerProfile
  /** 只會前進的時鐘，用來計算經過多久 */
  now?: () => number
  /** 手機顯示的時間，用來比較兩支手機差多少 */
  wallClock?: () => number
}

export function createRoomSession(options: RoomOptions): RoomSession {
  const {transport, now = () => performance.now(), wallClock = () => Date.now()} = options
  const {selfId, hostId, roomId} = transport
  const isHost = selfId === hostId

  let profile = options.profile
  let error: NetError | null = null
  let searchingSince = now()
  const remotes = new Map<string, Remote>()
  const handlers = new Set<(state: RoomState) => void>()
  let timer: ReturnType<typeof setInterval> | undefined
  let leaving: Promise<void> | null = null

  /** 停止計時器並離開房間；重複呼叫只會離開一次 */
  const disconnect = (): Promise<void> => {
    clearInterval(timer)
    leaving ??= transport.leave()
    return leaving
  }

  const onlineRemotes = () => [...remotes.values()].filter(remote => remote.online)

  const state = (): RoomState => {
    const players: Record<string, RoomPlayer> = {[selfId]: {userId: selfId, profile, online: true}}
    for (const [userId, remote] of remotes) {
      players[userId] = {userId, profile: remote.profile, online: remote.online}
    }
    const all = Object.values(players)
    return {
      selfId,
      hostId,
      roomId,
      players,
      everyoneReady:
        all.length === NET.maxPlayers && all.every(player => player.online && player.profile?.ready),
      searchTimedOut:
        !isHost && !remotes.get(hostId)?.online && now() - searchingSince > NET.searchTimeoutMs,
      clockSkewed: onlineRemotes().some(remote => remote.skewStreak >= NET.clockSkewStreak),
      error
    }
  }

  let lastSent = ''
  const notify = () => {
    const next = state()
    // 心跳每秒都會進來，內容沒變就不要重畫
    const signature = JSON.stringify(next)
    if (signature === lastSent) return
    lastSent = signature
    // 處理函式可能又改了狀態（例如開賽後取消準備），每次都給最新的，才不會用舊資料蓋掉新畫面
    handlers.forEach(handler => handler(state()))
  }

  /** 收到對方任何訊息都代表還在線上 */
  const heardFrom = (userId: string): Remote => {
    const remote = remotes.get(userId) ?? {
      profile: null,
      online: false,
      lastHeardAt: 0,
      skewStreak: 0
    }
    remotes.set(userId, remote)
    remote.lastHeardAt = now()
    if (!remote.online) {
      remote.online = true
      remote.skewStreak = 0
      error = null
      // 換了別人進來時，把已經離線的舊玩家讓出位置
      for (const [id, other] of remotes) {
        if (remotes.size + 1 > NET.maxPlayers && !other.online) remotes.delete(id)
      }
    }
    return remote
  }

  const markOffline = (remote: Remote) => {
    if (!remote.online) return
    remote.online = false
    searchingSince = now()
  }

  transport.onConnect(userId => {
    heardFrom(userId)
    notify()
  })
  transport.onDisconnect(userId => {
    const remote = remotes.get(userId)
    if (remote) markOffline(remote)
    notify()
  })
  transport.onProfile((userId, next) => {
    heardFrom(userId).profile = next
    notify()
  })
  transport.onHeartbeat((userId, {sentAtMs}) => {
    const remote = heardFrom(userId)
    const skewed = Math.abs(wallClock() - sentAtMs) > NET.maxClockSkewMs
    remote.skewStreak = skewed ? remote.skewStreak + 1 : 0
    notify()
  })
  transport.onError(next => {
    // 第三個人被擋在門外時，已經在房間裡的人也會收到錯誤，不關他的事
    if (onlineRemotes().length > 0) return
    if (next.code === 'other') {
      console.warn('連線問題', next.detail)
      return
    }
    error = next
    notify()
    // 留在房間會一直重試，等原本的對手短暫斷線時就把位子搶走
    if (next.code === 'room-full') {
      disconnect().catch(err => console.warn('離開房間時發生問題', err))
    }
  })

  const beat = () => transport.sendHeartbeat({sentAtMs: wallClock()})
  const tick = () => {
    beat()
    for (const remote of remotes.values()) {
      if (now() - remote.lastHeardAt > NET.offlineAfterMs) markOffline(remote)
    }
    notify()
  }
  if (!leaving) {
    timer = setInterval(tick, NET.heartbeatIntervalMs)
    beat()
  }

  return {
    state,
    onChange: handler => {
      handlers.add(handler)
      handler(state())
      return () => handlers.delete(handler)
    },
    updateProfile: changes => {
      profile = {...profile, ...changes}
      transport.setProfile(profile)
      notify()
    },
    leave: () => {
      handlers.clear()
      return disconnect()
    }
  }
}
