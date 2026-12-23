import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {NET} from '../config'
import type {PlayerProfile} from '../core/types'
import {createLoopbackHub, type LoopbackHub} from '../net/loopbackTransport'
import {createLobbySession, type LobbySession} from './lobbySession'

const profile = (name: string): PlayerProfile => ({name, weaponId: 'pistol', ready: false})

let hub: LoopbackHub

beforeEach(() => {
  vi.useFakeTimers()
  hub = createLoopbackHub('host')
})

afterEach(() => {
  vi.useRealTimers()
})

const join = (userId: string, wallClock?: () => number): LobbySession =>
  createLobbySession({
    transport: hub.join(userId, profile(userId)),
    profile: profile(userId),
    now: () => Date.now(),
    ...(wallClock ? {wallClock} : {})
  })

const wait = (ms: number) => vi.advanceTimersByTime(ms)

describe('加入', () => {
  it('雙方都看得到對方的資料', () => {
    const host = join('host')
    const guest = join('guest')
    wait(50)
    expect(host.state().players.guest).toEqual({
      userId: 'guest',
      profile: profile('guest'),
      online: true
    })
    expect(guest.state().players.host?.profile?.name).toBe('host')
  })

  it('選槍和準備會同步給對方', () => {
    const host = join('host')
    const guest = join('guest')
    guest.updateProfile({weaponId: 'rifle'})
    guest.updateProfile({ready: true})
    wait(50)
    expect(host.state().players.guest?.profile).toEqual({name: 'guest', weaponId: 'rifle', ready: true})
  })
})

describe('準備', () => {
  it('兩人都準備才算到齊', () => {
    const host = join('host')
    const guest = join('guest')
    host.updateProfile({ready: true})
    wait(50)
    expect(host.state().everyoneReady).toBe(false)
    guest.updateProfile({ready: true})
    wait(50)
    expect(host.state().everyoneReady).toBe(true)
    expect(guest.state().everyoneReady).toBe(true)
  })

  it('只有自己準備時不算', () => {
    const host = join('host')
    host.updateProfile({ready: true})
    expect(host.state().everyoneReady).toBe(false)
  })

  it('對方離線就不算到齊', () => {
    const host = join('host')
    const guest = join('guest')
    host.updateProfile({ready: true})
    guest.updateProfile({ready: true})
    wait(50)
    hub.setConnected('guest', false)
    expect(host.state().everyoneReady).toBe(false)
  })
})

describe('離線', () => {
  it('斷線時立刻標示離線，並保留名字', () => {
    const host = join('host')
    join('guest')
    wait(50)
    hub.setConnected('guest', false)
    expect(host.state().players.guest).toMatchObject({online: false, profile: {name: 'guest'}})
  })

  it('連線還在但收不到心跳，超過期限就算離線，恢復後自動回來', () => {
    const host = join('host')
    join('guest')
    wait(2000)
    hub.setFrozen('guest', true)
    wait(NET.offlineAfterMs - 1500)
    expect(host.state().players.guest?.online).toBe(true)
    wait(3000)
    expect(host.state().players.guest?.online).toBe(false)
    hub.setFrozen('guest', false)
    wait(NET.heartbeatIntervalMs + 50)
    expect(host.state().players.guest?.online).toBe(true)
  })

  it('重新連上後恢復在線', () => {
    const host = join('host')
    join('guest')
    wait(50)
    hub.setConnected('guest', false)
    hub.setConnected('guest', true)
    wait(50)
    expect(host.state().players.guest?.online).toBe(true)
  })

  it('換另一個人加入時，移除已離線的舊玩家', () => {
    const host = join('host')
    join('first')
    wait(50)
    hub.setConnected('first', false)
    join('second')
    wait(50)
    expect(Object.keys(host.state().players).sort()).toEqual(['host', 'second'])
  })
})

describe('找不到房主', () => {
  it('加入者超過期限才提示，找到後提示消失', () => {
    const guest = join('guest')
    wait(NET.searchTimeoutMs)
    expect(guest.state().searchTimedOut).toBe(false)
    wait(1500)
    expect(guest.state().searchTimedOut).toBe(true)
    join('host')
    wait(50)
    expect(guest.state().searchTimedOut).toBe(false)
  })

  it('房主等人時不會提示', () => {
    const host = join('host')
    wait(NET.searchTimeoutMs * 2)
    expect(host.state().searchTimedOut).toBe(false)
  })
})

describe('連線錯誤', () => {
  it('還沒連上時顯示錯誤，連上後清除', () => {
    const host = join('host')
    hub.emitError('host', {code: 'peer-connect-failed', detail: ''})
    expect(host.state().error?.code).toBe('peer-connect-failed')
    join('guest')
    wait(50)
    expect(host.state().error).toBeNull()
  })

  it('已經有對手時，忽略第三個人被擋下的錯誤', () => {
    const host = join('host')
    join('guest')
    wait(50)
    hub.emitError('host', {code: 'room-full', detail: ''})
    expect(host.state().error).toBeNull()
  })
})

describe('房間已滿', () => {
  it('被擋下的人退出房間，不會等別人斷線時搶位子', () => {
    const third = join('third')
    hub.emitError('third', {code: 'room-full', detail: ''})
    expect(third.state().error?.code).toBe('room-full')
    const host = join('host')
    wait(5000)
    expect(Object.keys(host.state().players)).toEqual(['host'])
    expect(third.state().error?.code).toBe('room-full')
  })
})

describe('時鐘差太多', () => {
  it('對方時間快很多時提醒', () => {
    const host = join('host')
    join('guest', () => Date.now() + NET.maxClockSkewMs + 5000)
    wait(NET.heartbeatIntervalMs * (NET.clockSkewStreak + 1))
    expect(host.state().clockSkewed).toBe(true)
  })

  it('差距在範圍內不提醒', () => {
    const host = join('host')
    join('guest', () => Date.now() - NET.maxClockSkewMs + 1000)
    wait(NET.heartbeatIntervalMs * 6)
    expect(host.state().clockSkewed).toBe(false)
  })
})

describe('通知', () => {
  it('內容沒變時不重複通知', () => {
    const host = join('host')
    join('guest')
    wait(50)
    const handler = vi.fn()
    host.onChange(handler)
    wait(5000)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('離開後不再通知，對方看到離線', async () => {
    const host = join('host')
    const guest = join('guest')
    wait(50)
    const handler = vi.fn()
    guest.onChange(handler)
    await guest.leave()
    wait(5000)
    expect(handler).toHaveBeenCalledTimes(1)
    expect(host.state().players.guest?.online).toBe(false)
  })
})
