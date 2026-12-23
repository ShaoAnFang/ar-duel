import type {MatchState, PlayerProfile, ReloadMsg, ShotMsg, ShotResult} from '../core/types'
import type {Heartbeat, NetError, Transport} from './transport'

type Member = {
  transport: Transport
  profile: PlayerProfile
  connected: boolean
  frozen: boolean
  handlers: {
    connect: ((userId: string) => void)[]
    disconnect: ((userId: string) => void)[]
    profile: ((userId: string, profile: PlayerProfile) => void)[]
    heartbeat: ((userId: string, message: Heartbeat) => void)[]
    shot: ((userId: string, message: ShotMsg) => void)[]
    reload: ((userId: string, message: ReloadMsg) => void)[]
    match: ((state: MatchState) => void)[]
    shotResult: ((result: ShotResult) => void)[]
    error: ((error: NetError) => void)[]
  }
}

export type LoopbackHub = {
  join: (userId: string, profile: PlayerProfile) => Transport
  /** 模擬斷線與重新連上 */
  setConnected: (userId: string, connected: boolean) => void
  /** 模擬手機被切到背景：連線還在，但送不出任何訊息 */
  setFrozen: (userId: string, frozen: boolean) => void
  emitError: (userId: string, error: NetError) => void
}

/** 測試用：在記憶體內互傳，不需要網路。訊息會延遲 latencyMs 送達，並複製一份避免共用物件。 */
export function createLoopbackHub(hostId: string, latencyMs = 5): LoopbackHub {
  const members = new Map<string, Member>()
  let lastMatch: MatchState | null = null

  const others = (userId: string) => {
    if (!members.get(userId)?.connected) return []
    return [...members].filter(([id, member]) => id !== userId && member.connected)
  }

  const broadcast = (fromId: string, deliver: (receiver: Member) => void) => {
    if (members.get(fromId)?.frozen) return
    for (const [, receiver] of others(fromId)) {
      setTimeout(() => {
        if (receiver.connected && members.get(fromId)?.connected) deliver(receiver)
      }, latencyMs)
    }
  }

  const announce = (userId: string, member: Member) => {
    for (const [otherId, other] of others(userId)) {
      other.handlers.connect.forEach(handler => handler(userId))
      member.handlers.connect.forEach(handler => handler(otherId))
      other.handlers.profile.forEach(handler => handler(userId, structuredClone(member.profile)))
      member.handlers.profile.forEach(handler => handler(otherId, structuredClone(other.profile)))
    }
    // 和 trystero 的 makeState 一樣，重新連上會拿到最近一次的狀態
    if (userId !== hostId) replayMatch(member.handlers.match)
  }

  const replayMatch = (handlers: ((state: MatchState) => void)[]) => {
    if (lastMatch) handlers.forEach(handler => handler(structuredClone(lastMatch as MatchState)))
  }

  /** 送給特定一人 */
  const sendTo = (fromId: string, toId: string, deliver: (receiver: Member) => void) => {
    const receiver = members.get(toId)
    broadcast(fromId, other => {
      if (other === receiver) deliver(other)
    })
  }

  const assertHost = (userId: string) => {
    if (userId !== hostId) throw new Error('只有房主可以送出比賽狀態')
  }

  const setConnected = (userId: string, connected: boolean) => {
    const member = members.get(userId)
    if (!member || member.connected === connected) return
    if (connected) {
      member.connected = true
      announce(userId, member)
      return
    }
    const affected = others(userId)
    member.connected = false
    for (const [otherId, other] of affected) {
      other.handlers.disconnect.forEach(handler => handler(userId))
      member.handlers.disconnect.forEach(handler => handler(otherId))
    }
  }

  return {
    setConnected,
    setFrozen: (userId, frozen) => {
      const member = members.get(userId)
      if (member) member.frozen = frozen
    },
    emitError: (userId, error) => {
      members.get(userId)?.handlers.error.forEach(handler => handler(error))
    },
    join: (userId, profile) => {
      const handlers: Member['handlers'] = {
        connect: [],
        disconnect: [],
        profile: [],
        heartbeat: [],
        shot: [],
        reload: [],
        match: [],
        shotResult: [],
        error: []
      }
      const transport: Transport = {
        selfId: userId,
        hostId,
        roomId: `loopback~${hostId}`,
        connectedIds: () => others(userId).map(([id]) => id),
        onConnect: handler => {
          handlers.connect.push(handler)
          others(userId).forEach(([id]) => handler(id))
        },
        onDisconnect: handler => handlers.disconnect.push(handler),
        setProfile: next => {
          member.profile = structuredClone(next)
          broadcast(userId, receiver =>
            receiver.handlers.profile.forEach(handler => handler(userId, structuredClone(next)))
          )
        },
        onProfile: handler => {
          handlers.profile.push(handler)
          others(userId).forEach(([id, other]) => handler(id, structuredClone(other.profile)))
        },
        sendHeartbeat: message =>
          broadcast(userId, receiver =>
            receiver.handlers.heartbeat.forEach(handler => handler(userId, {...message}))
          ),
        onHeartbeat: handler => handlers.heartbeat.push(handler),
        sendShot: message =>
          sendTo(userId, hostId, host =>
            host.handlers.shot.forEach(handler => handler(userId, {...message}))
          ),
        onShot: handler => handlers.shot.push(handler),
        sendReload: message =>
          sendTo(userId, hostId, host =>
            host.handlers.reload.forEach(handler => handler(userId, {...message}))
          ),
        onReload: handler => handlers.reload.push(handler),
        publishMatch: state => {
          assertHost(userId)
          lastMatch = structuredClone(state)
          broadcast(userId, receiver =>
            receiver.handlers.match.forEach(handler => handler(structuredClone(state)))
          )
        },
        onMatch: handler => {
          handlers.match.push(handler)
          if (userId !== hostId) replayMatch([handler])
        },
        publishShotResult: result => {
          assertHost(userId)
          broadcast(userId, receiver =>
            receiver.handlers.shotResult.forEach(handler => handler({...result}))
          )
        },
        onShotResult: handler => handlers.shotResult.push(handler),
        onError: handler => handlers.error.push(handler),
        inspect: async () => ({pingMs: latencyMs * 2, route: '記憶體'}),
        leave: async () => {
          setConnected(userId, false)
          members.delete(userId)
        }
      }
      const member: Member = {
        transport,
        profile: structuredClone(profile),
        connected: true,
        frozen: false,
        handlers
      }
      members.set(userId, member)
      announce(userId, member)
      return transport
    }
  }
}
