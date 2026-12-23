import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {MATCH, NET, WEAPONS, type WeaponId} from '../config'
import type {BodyPart, MatchState, PlayerProfile, ShotResult} from '../core/types'
import {createLoopbackHub, type LoopbackHub} from '../net/loopbackTransport'
import {createClientSession, type ClientSession, type ClientView} from './clientSession'
import {createHostSession, type HostSession} from './hostSession'
import {remoteLink} from './matchLink'
import {createRoomSession, type RoomSession} from './roomSession'

const LATENCY = 20
const now = () => Date.now()

type Player = {room: RoomSession; client: ClientSession; views: ClientView[]; results: ShotResult[]}

let hub: LoopbackHub
let hostSession: HostSession

const wait = (ms: number) => vi.advanceTimersByTime(ms)

function join(userId: string, weaponId: WeaponId = 'pistol'): Player {
  const profile: PlayerProfile = {name: userId, weaponId, ready: false}
  const transport = hub.join(userId, profile)
  const room = createRoomSession({transport, profile, now})
  let shots = 0
  const createShotId = () => `${userId}-${shots++}`
  let link = remoteLink(transport)
  if (userId === 'host') {
    hostSession = createHostSession({transport, room, now})
    link = hostSession.link
  }
  const client = createClientSession({link, room, now, createShotId})
  const views: ClientView[] = []
  const results: ShotResult[] = []
  client.onChange(view => views.push(view))
  client.onShotResult(result => results.push(result))
  return {room, client, views, results}
}

const shoot = (player: Player, targetId: string, part: BodyPart | null) =>
  player.client.fire(() => ({targetId, part}))

/** 用爆頭打死對方，並等到回合結束 */
function winRound(player: Player, targetId: string): void {
  const {damage, fireIntervalMs} = WEAPONS[player.client.view().me?.weaponId ?? 'pistol']
  for (let hp: number = MATCH.maxHp; hp > 0; hp -= damage.head) {
    expect(shoot(player, targetId, 'head')).toBe('fired')
    wait(fireIntervalMs)
  }
  wait(MATCH.tradeWindowMs + MATCH.hostTickMs + LATENCY)
}

const phases = (...players: Player[]) => players.map(player => player.client.view().match.phase)

/** 兩邊看到的比賽內容必須一致，只有剩餘時間會因為延遲而不同 */
function expectInSync(host: Player, guest: Player): void {
  const strip = ({phaseRemainingMs: _ignored, ...rest}: MatchState) => rest
  expect(strip(guest.client.view().match)).toEqual(strip(host.client.view().match))
}

function startMatch(hostWeapon: WeaponId = 'pistol', guestWeapon: WeaponId = 'pistol') {
  const host = join('host', hostWeapon)
  const guest = join('guest', guestWeapon)
  wait(100)
  host.room.updateProfile({ready: true})
  guest.room.updateProfile({ready: true})
  wait(100)
  return {host, guest}
}

function startPlaying(hostWeapon?: WeaponId, guestWeapon?: WeaponId) {
  const players = startMatch(hostWeapon, guestWeapon)
  wait(MATCH.countdownMs)
  expect(phases(players.host, players.guest)).toEqual(['playing', 'playing'])
  return players
}

beforeEach(() => {
  vi.useFakeTimers()
  hub = createLoopbackHub('host', LATENCY)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('一整場比賽', () => {
  it('從準備、打滿四回合、分出勝負，到再來一場', () => {
    const {host, guest} = startMatch('pistol', 'rifle')
    expect(phases(host, guest)).toEqual(['countdown', 'countdown'])
    expectInSync(host, guest)
    wait(MATCH.countdownMs)

    // 第 1 回合：加入者用步槍贏
    winRound(guest, 'host')
    expect(phases(host, guest)).toEqual(['roundEnd', 'roundEnd'])
    expect(host.client.view().match.roundWinnerId).toBe('guest')
    expectInSync(host, guest)
    wait(MATCH.roundBreakMs)

    // 第 2 回合：時間到，房主血量較多
    expect(host.client.view().match).toMatchObject({phase: 'playing', round: 2})
    shoot(host, 'guest', 'torso')
    wait(MATCH.roundMs)
    expect(guest.client.view().match).toMatchObject({phase: 'roundEnd', roundWinnerId: 'host'})
    wait(MATCH.roundBreakMs)

    // 第 3、4 回合：加入者再贏兩次，總共三勝
    winRound(guest, 'host')
    wait(MATCH.roundBreakMs)
    winRound(guest, 'host')
    expect(host.client.view().match).toMatchObject({
      phase: 'matchEnd',
      round: 4,
      winnerId: 'guest',
      endReason: 'score'
    })
    expect(host.client.view().me?.roundWins).toBe(1)
    expect(host.client.view().opponent?.roundWins).toBe(3)
    expectInSync(host, guest)
    expect(hostSession.rejections()).toEqual({})

    // 結束後不會自動開始下一場，要兩個人都按再來一場
    wait(20_000)
    expect(phases(host, guest)).toEqual(['matchEnd', 'matchEnd'])
    guest.room.updateProfile({ready: true, weaponId: 'pistol'})
    wait(100)
    expect(phases(host, guest)).toEqual(['matchEnd', 'matchEnd'])
    host.room.updateProfile({ready: true})
    wait(100)
    expect(guest.client.view().match).toMatchObject({phase: 'countdown', round: 1, winnerId: null})
    expect(guest.client.view().me).toMatchObject({weaponId: 'pistol', roundWins: 0, hp: MATCH.maxHp})
    expectInSync(host, guest)
  })

  it('比賽中改選武器不影響這一場', () => {
    const {host, guest} = startPlaying()
    guest.room.updateProfile({weaponId: 'rifle'})
    wait(100)
    shoot(guest, 'host', 'head')
    wait(100)
    expect(host.client.view().me?.hp).toBe(MATCH.maxHp - WEAPONS.pistol.damage.head)
  })
})

describe('射擊結果', () => {
  it('雙方都收到相同的結果，血量由房主決定', () => {
    const {host, guest} = startPlaying()
    shoot(guest, 'host', 'torso')
    wait(LATENCY * 3)
    expect(host.results).toEqual(guest.results)
    expect(host.results[0]).toMatchObject({shooterId: 'guest', targetId: 'host', damage: 50})
    expect(guest.client.view().opponent?.hp).toBe(450)
  })

  it('加入者按下開火時彈藥立刻減少，不等房主', () => {
    const {guest} = startPlaying()
    shoot(guest, 'host', null)
    expect(guest.client.view().me?.ammo).toBe(WEAPONS.pistol.magazine - 1)
  })

  it('連發時彈藥數只會往下，不會因為延遲跳回去', () => {
    const {guest} = startPlaying('pistol', 'rifle')
    const seen: number[] = []
    guest.client.onChange(view => seen.push(view.me?.ammo ?? -1))
    for (let i = 0; i < 20; i++) {
      shoot(guest, 'host', null)
      wait(WEAPONS.rifle.fireIntervalMs)
    }
    expect(seen).toEqual([...seen].sort((a, b) => b - a))
    wait(1500)
    expect(guest.client.view().me?.ammo).toBe(WEAPONS.rifle.magazine - 20)
    expect(hostSession.rejections()).toEqual({})
  })

  it('打光子彈後是空槍，換彈後恢復', () => {
    const {guest} = startPlaying()
    for (let i = 0; i < WEAPONS.pistol.magazine; i++) {
      expect(shoot(guest, 'host', null)).toBe('fired')
      wait(WEAPONS.pistol.fireIntervalMs)
    }
    expect(shoot(guest, 'host', null)).toBe('empty')
    expect(guest.client.reload()).toBe(true)
    expect(guest.client.view().me?.reloading).toBe(true)
    expect(shoot(guest, 'host', null)).toBe('blocked')
    expect(guest.client.reload()).toBe(false)
    wait(WEAPONS.pistol.reloadMs + 100)
    expect(guest.client.view().me).toMatchObject({ammo: WEAPONS.pistol.magazine, reloading: false})
    expect(shoot(guest, 'host', null)).toBe('fired')
  })

  it('換彈訊息遺失時不會永遠卡在換彈中', () => {
    const {guest} = startPlaying()
    shoot(guest, 'host', null)
    wait(500)
    hub.setFrozen('guest', true)
    expect(guest.client.reload()).toBe(true)
    hub.setFrozen('guest', false)
    wait(MATCH.reloadConfirmMs + MATCH.syncIntervalMs + 100)
    expect(guest.client.view().me?.reloading).toBe(false)
    expect(guest.client.reload()).toBe(true)
  })

  it('本機就會擋下射太快，不會送出去', () => {
    const {host} = startPlaying()
    expect(shoot(host, 'guest', 'torso')).toBe('fired')
    expect(shoot(host, 'guest', 'torso')).toBe('blocked')
    expect(hostSession.rejections()).toEqual({})
  })

  it('兩人幾乎同時打死對方時算平手', () => {
    const {host, guest} = startPlaying()
    for (let i = 0; i < 3; i++) {
      shoot(host, 'guest', 'head')
      shoot(guest, 'host', 'head')
      wait(WEAPONS.pistol.fireIntervalMs)
    }
    // 房主的槍立刻生效；加入者同時開的槍晚 20 ms 才送到，仍然算數
    shoot(host, 'guest', 'head')
    shoot(guest, 'host', 'head')
    wait(LATENCY * 3)
    expect(guest.client.view().match).toMatchObject({phase: 'roundEnd', roundWinnerId: null})
    expectInSync(host, guest)
  })
})

describe('離線', () => {
  it('對手離線就暫停，重連後倒數再繼續，血量保留', () => {
    const {host, guest} = startPlaying()
    shoot(host, 'guest', 'torso')
    wait(1000)
    hub.setConnected('guest', false)
    expect(phases(host, guest)).toEqual(['paused', 'paused'])
    wait(5000)
    hub.setConnected('guest', true)
    wait(100)
    expect(phases(host, guest)).toEqual(['countdown', 'countdown'])
    wait(MATCH.resumeCountdownMs)
    expect(phases(host, guest)).toEqual(['playing', 'playing'])
    expect(guest.client.view().me?.hp).toBe(450)
    expectInSync(host, guest)
  })

  it('10 秒內沒回來就結束比賽，雙方都看得到', () => {
    const {host, guest} = startPlaying()
    hub.setConnected('guest', false)
    wait(MATCH.reconnectMs + 100)
    for (const player of [host, guest]) {
      expect(player.client.view().match).toMatchObject({
        phase: 'matchEnd',
        winnerId: null,
        endReason: 'disconnected'
      })
      expect(player.views.at(-1)?.match.phase).toBe('matchEnd')
    }
  })

  it('房主切到背景時立刻暫停，回來後繼續', () => {
    const {host, guest} = startPlaying()
    hostSession.setHidden(true)
    wait(LATENCY + 1)
    expect(phases(host, guest)).toEqual(['paused', 'paused'])
    wait(2000)
    hostSession.setHidden(false)
    wait(MATCH.resumeCountdownMs + 200)
    expect(phases(host, guest)).toEqual(['playing', 'playing'])
  })

  it('房主被凍結、來不及通知時，加入者自己判斷暫停與結束', () => {
    const {guest} = startPlaying()
    wait(500)
    hub.setFrozen('host', true)
    wait(NET.offlineAfterMs + NET.heartbeatIntervalMs + 500)
    expect(guest.client.view().match.phase).toBe('paused')
    expect(shoot(guest, 'host', 'head')).toBe('blocked')
    wait(MATCH.reconnectMs)
    expect(guest.views.at(-1)?.match).toMatchObject({phase: 'matchEnd', endReason: 'disconnected'})
  })
})

describe('不可信的對手', () => {
  it('繞過本機限制狂發射擊時，房主只接受合理的次數', () => {
    const {host} = startPlaying()
    // 直接呼叫房主收訊息的介面，模擬被改過的客戶端
    const cheat = hub.join('guest', {name: 'x', weaponId: 'pistol', ready: false})
    for (let i = 0; i < 50; i++) {
      cheat.sendShot({shotId: `c${i}`, round: 1, targetId: 'host', part: 'head'})
    }
    wait(100)
    expect(host.client.view().me?.hp).toBe(MATCH.maxHp - WEAPONS.pistol.damage.head)
    expect(hostSession.rejections()['too-fast']).toBe(49)
  })

  it('只有房主能送出比賽狀態', () => {
    startPlaying()
    const cheat = hub.join('guest', {name: 'x', weaponId: 'pistol', ready: false})
    expect(() =>
      cheat.publishShotResult({
        shotId: 'x',
        shooterId: 'guest',
        targetId: 'host',
        part: 'head',
        damage: 500,
        targetHp: 0,
        killed: true
      })
    ).toThrow()
  })
})
