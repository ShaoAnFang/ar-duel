import {joinRoom, roles, type RoomError} from 'trystero'
import {NET} from '../config'
import {hostIdOf} from '../core/invite'
import {isValidReload, isValidShot} from '../core/messages'
import {isValidProfile} from '../core/profile'
import {lobbyState, toMatchState} from '../core/referee'
import type {MatchState, PlayerProfile, ReloadMsg, ShotMsg, ShotResult} from '../core/types'
import type {Heartbeat, NetError, NetErrorCode, Transport} from './transport'

const BASE_CONFIG = {appId: NET.appId, maxUsers: NET.maxPlayers} as const

/** 房主開新房間。一定要先取得相機權限再呼叫，Safari 才會提供區網位址。 */
export const createRoom = (profile: PlayerProfile): Promise<Transport> =>
  wrapRoom(
    joinRoom({...BASE_CONFIG, use: [roles({selfAsAdmin: true})]}, randomRoomCode()),
    profile
  )

/** 用邀請連結加入。房主重新整理後也走這裡，trystero 會從 userId 認出房主身分。 */
export const joinInvitedRoom = (roomId: string, profile: PlayerProfile): Promise<Transport> =>
  wrapRoom(joinRoom({...BASE_CONFIG, use: [roles()]}, roomId), profile)

type DuelRoom = ReturnType<typeof joinRoom>

async function wrapRoom(room: DuelRoom, initialProfile: PlayerProfile): Promise<Transport> {
  // 事件從 joinRoom 之後就可能發生，要先接好再等 getSelf，才不會漏掉
  const errorHandlers: ((error: NetError) => void)[] = []
  const earlyErrors: NetError[] = []
  room.onError(error => {
    const mapped = toNetError(error)
    if (errorHandlers.length === 0) earlyErrors.push(mapped)
    errorHandlers.forEach(handler => handler(mapped))
  })

  const profiles = room.makeUserState<PlayerProfile>('profile', initialProfile, {
    maxBytes: 512,
    validate: isValidProfile
  })
  const setProfile = (profile: PlayerProfile) => {
    profiles.set(profile).catch(err => console.warn('更新玩家資料失敗', err))
  }
  // 建立時給的初始值只是本機預設值，一定要 set 過才會傳給對方
  setProfile(initialProfile)
  const heartbeat = room.makeAction<Heartbeat>('heartbeat')
  const shot = room.makeAction<ShotMsg>('shot')
  const reload = room.makeAction<ReloadMsg>('reload')
  // 有 roles 之後，makeState 預設只有房主（admin）能寫；動作則要明確指定
  const match = room.makeState<MatchState>('match', toMatchState(lobbyState(), 0))
  const shotResult = room.makeAction<ShotResult>('shot-result', {roles: ['admin']})
  const profileHandlers: ((userId: string, profile: PlayerProfile) => void)[] = []

  let self
  try {
    self = await room.getSelf()
  } catch (err) {
    await room.leave()
    throw err
  }
  const hostId = hostIdOf(self.roomId)
  if (!hostId) {
    await room.leave()
    throw new Error(`房間 ID 格式不正確：${self.roomId}`)
  }

  const connectedIds = () => Object.keys(room.getUsers()).filter(id => id !== self.userId)

  return {
    selfId: self.userId,
    hostId,
    roomId: self.roomId,
    connectedIds,
    onConnect: handler => {
      room.onUserJoin(
        ({userId}) => {
          handler(userId)
          // 資料可能比連線通知更早到，補送一次才不會漏掉
          if (profiles.has(userId)) {
            const profile = profiles.get(userId)
            profileHandlers.forEach(deliver => deliver(userId, profile))
          }
        },
        {replay: true}
      )
    },
    onDisconnect: handler => {
      room.onUserLeave(({userId}) => handler(userId))
    },
    setProfile,
    onProfile: handler => {
      profileHandlers.push(handler)
      profiles.onChange(
        (profile, {userId, self: isSelf, online}) => {
          // trystero 會同步已離開玩家的舊資料，那些不能當成對方還在線上
          if (!isSelf && online && profile) handler(userId, profile)
        },
        {replay: true}
      )
    },
    sendHeartbeat: message => {
      if (connectedIds().length === 0) return
      // 剛好斷線時會送不出去，由離線判斷處理，不需要另外回報
      heartbeat.send(message).catch(() => {})
    },
    onHeartbeat: handler => {
      heartbeat.onMessage((message, {userId}) => {
        if (typeof message?.sentAtMs === 'number') handler(userId, message)
      })
    },
    // 剛好斷線時會送不出去：比賽會因為離線而暫停，狀態也會在重連後重新同步
    sendShot: message => {
      shot.send(message, {target: hostId}).catch(err => console.warn('射擊送不出去', err))
    },
    onShot: handler => {
      shot.onMessage((message, {userId}) => {
        if (isValidShot(message)) handler(userId, message)
      })
    },
    sendReload: message => {
      reload.send(message, {target: hostId}).catch(err => console.warn('換彈送不出去', err))
    },
    onReload: handler => {
      reload.onMessage((message, {userId}) => {
        if (isValidReload(message)) handler(userId, message)
      })
    },
    publishMatch: state => {
      match.set(state).catch(err => console.warn('比賽狀態送不出去', err))
    },
    onMatch: handler => {
      match.onChange(
        (state, {userId}) => {
          if (userId !== self.userId) handler(state)
        },
        {replay: true}
      )
    },
    publishShotResult: result => {
      if (connectedIds().length === 0) return
      shotResult.send(result).catch(err => console.warn('射擊結果送不出去', err))
    },
    onShotResult: handler => {
      shotResult.onMessage(result => handler(result))
    },
    onError: handler => {
      errorHandlers.push(handler)
      earlyErrors.splice(0).forEach(handler)
    },
    inspect: async userId => {
      const pingMs = await room.ping(userId)
      const peer = Object.values(room.getPeers()).find(info => info.userId === userId)
      return {pingMs, route: peer?.connection ? await describeRoute(peer.connection) : null}
    },
    leave: () => room.leave()
  }
}

function toNetError(error: RoomError): NetError {
  const known: readonly string[] = [
    'room-full',
    'peer-connect-failed',
    'relay-failed',
    'identity-failed'
  ] satisfies NetErrorCode[]
  return {
    code: known.includes(error.code) ? (error.code as NetErrorCode) : 'other',
    detail: `${error.code}: ${error.message}`
  }
}

const ROUTE_LABEL: Record<string, string> = {
  host: '區網直連',
  prflx: '區網直連',
  srflx: '經由外網直連',
  relay: '轉送'
}

/** 從 WebRTC 統計找出目前使用的路徑，用來判斷是不是真的走同一個 Wi-Fi */
async function describeRoute(connection: RTCPeerConnection): Promise<string | null> {
  const reports = new Map<string, Record<string, unknown>>()
  ;(await connection.getStats()).forEach(report => reports.set(report.id, report))
  const pairs = [...reports.values()].filter(report => report.type === 'candidate-pair')
  const active = pairs.find(pair => pair.nominated && pair.state === 'succeeded')
  if (!active) return null

  const types = [active.localCandidateId, active.remoteCandidateId].map(id =>
    String(reports.get(String(id))?.candidateType ?? '?')
  )
  const worst = ['relay', 'srflx', 'prflx', 'host'].find(type => types.includes(type))
  return `${(worst && ROUTE_LABEL[worst]) ?? '未知'}（${types.join(' / ')}）`
}

function randomRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  // 房間 ID 同時是加密金鑰的來源，要用安全亂數
  const random = crypto.getRandomValues(new Uint32Array(NET.roomCodeLength))
  return Array.from(random, value => alphabet[value % alphabet.length]).join('')
}
