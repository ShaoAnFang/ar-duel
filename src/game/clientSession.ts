import {MATCH, WEAPONS} from '../config'
import type {BodyPart, Combatant, MatchState, ShotResult} from '../core/types'
import type {MatchLink} from './matchLink'
import type {RoomSession} from './roomSession'

export type FireOutcome = 'fired' | 'empty' | 'blocked'

/** 畫面要顯示的內容：房主的狀態，加上本機已經知道但房主還沒回覆的部分 */
export type ClientView = {
  match: MatchState
  /** 沒有參加這場比賽時是 null */
  me: Combatant | null
  opponent: Combatant | null
  remainingMs: number
}

export type ClientSession = {
  view: () => ClientView
  /** 階段或數值改變時通知；剩餘時間會一直變，要畫的時候自己呼叫 view() */
  onChange: (handler: (view: ClientView) => void) => () => void
  onShotResult: (handler: (result: ShotResult) => void) => () => void
  /** 現在能不能開火；可以的話送出並回傳 fired。aim 只在真的開火時才會呼叫。 */
  fire: (aim: () => {targetId: string | null; part: BodyPart | null}) => FireOutcome
  reload: () => boolean
  dispose: () => void
}

export type ClientOptions = {
  link: MatchLink
  room: RoomSession
  now?: () => number
  createShotId?: () => string
}

export function createClientSession(options: ClientOptions): ClientSession {
  const {link, room, now = () => performance.now(), createShotId = () => crypto.randomUUID()} = options
  const {selfId, hostId} = room.state()

  let match: MatchState | null = null
  /** 剩餘時間換算成本機時鐘的截止時間 */
  let endsAt = 0
  let ammo = 0
  /** 按下換彈到房主確認之間的空檔，先在本機顯示換彈中 */
  let reloadRequestedAt: number | null = null
  let lastShotAt = -Infinity
  /** 房主失去回應的時間；這時房主沒辦法廣播暫停，要自己判斷 */
  let hostLostAt: number | null = null
  let active = true
  const changeHandlers = new Set<(view: ClientView) => void>()
  const resultHandlers = new Set<(result: ShotResult) => void>()

  const notify = () => {
    changeHandlers.forEach(handler => handler(view()))
  }

  const isRunning = (state: MatchState) => state.phase !== 'lobby' && state.phase !== 'matchEnd'

  const view = (): ClientView => {
    const base: MatchState = match ?? EMPTY_MATCH
    const me = base.combatants[selfId] ?? null
    const opponent = Object.entries(base.combatants).find(([id]) => id !== selfId)?.[1] ?? null
    const shown = {
      me: me && {...me, ammo, reloading: me.reloading || reloadRequestedAt !== null},
      opponent
    }

    if (hostLostAt !== null && isRunning(base)) {
      const left = hostLostAt + MATCH.reconnectMs - now()
      return left > 0
        ? {...shown, match: {...base, phase: 'paused'}, remainingMs: left}
        : {
            ...shown,
            match: {...base, phase: 'matchEnd', winnerId: null, endReason: 'disconnected'},
            remainingMs: 0
          }
    }
    return {...shown, match: base, remainingMs: Math.max(0, endsAt - now())}
  }

  link.onMatch(next => {
    if (!active) return
    const mine = next.combatants[selfId]
    if (mine) {
      // 剛開過槍時，房主的數字可能還沒算到最新一槍，直接採用會讓彈藥數跳回去
      const settling = now() - lastShotAt < MATCH.ammoSettleMs && next.round === match?.round
      ammo = settling ? Math.min(ammo, mine.ammo) : mine.ammo
      const unanswered =
        reloadRequestedAt !== null && now() - reloadRequestedAt > MATCH.reloadConfirmMs
      if (mine.reloading || next.phase !== 'playing' || unanswered) reloadRequestedAt = null
    }
    match = next
    endsAt = now() + next.phaseRemainingMs
    // 進入比賽後取消準備，打完才不會自動開始下一場
    if (isRunning(next) && room.state().players[selfId]?.profile?.ready) {
      room.updateProfile({ready: false})
    }
    notify()
  })

  link.onShotResult(result => {
    if (active) resultHandlers.forEach(handler => handler(result))
  })

  let hostLostTimer: ReturnType<typeof setTimeout> | undefined
  room.onChange(({players}) => {
    if (!active || selfId === hostId) return
    const hostOnline = players[hostId]?.online ?? false
    if (hostOnline === (hostLostAt === null)) return
    hostLostAt = hostOnline ? null : now()
    clearTimeout(hostLostTimer)
    // 逾時的那一刻沒有任何訊息會進來，要自己通知畫面切到結算
    if (!hostOnline) hostLostTimer = setTimeout(notify, MATCH.reconnectMs + 20)
    notify()
  })

  return {
    view,
    onChange: handler => {
      changeHandlers.add(handler)
      handler(view())
      return () => changeHandlers.delete(handler)
    },
    onShotResult: handler => {
      resultHandlers.add(handler)
      return () => resultHandlers.delete(handler)
    },
    fire: aim => {
      const {match: current, me} = view()
      if (current.phase !== 'playing' || !me?.alive || me.reloading) return 'blocked'
      if (now() - lastShotAt < WEAPONS[me.weaponId].fireIntervalMs) return 'blocked'
      if (ammo <= 0) return 'empty'

      lastShotAt = now()
      ammo--
      const {targetId, part} = aim()
      link.sendShot({
        shotId: createShotId(),
        round: current.round,
        targetId: part ? targetId : null,
        part
      })
      notify()
      return 'fired'
    },
    reload: () => {
      const {match: current, me} = view()
      if (current.phase !== 'playing' || !me?.alive || me.reloading) return false
      if (ammo >= WEAPONS[me.weaponId].magazine) return false
      reloadRequestedAt = now()
      link.sendReload({round: current.round})
      notify()
      return true
    },
    dispose: () => {
      active = false
      clearTimeout(hostLostTimer)
      changeHandlers.clear()
      resultHandlers.clear()
    }
  }
}

const EMPTY_MATCH: MatchState = {
  phase: 'lobby',
  round: 0,
  phaseRemainingMs: 0,
  combatants: {},
  roundWinnerId: null,
  winnerId: null,
  endReason: null
}
