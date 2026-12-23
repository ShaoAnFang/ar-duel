import {MATCH, WEAPONS, type WeaponId} from '../config'
import type {Combatant, EndReason, MatchState, Phase, ReloadMsg, ShotMsg, ShotResult} from './types'

/**
 * 比賽規則，只有房主執行。全部是純函式：時間由 now 傳入，狀態不會被就地修改，
 * 沒有變化時回傳同一個物件，呼叫端可以用 === 判斷要不要廣播。
 */

type Fighter = Combatant & {
  lastShotAt: number | null
  reloadEndsAt: number | null
}

/** 暫停前的階段，恢復時接著進行 */
type Suspended = {phase: 'countdown' | 'playing' | 'roundEnd'; remainingMs: number; pausedAt: number}

export type RefereeState = {
  phase: Phase
  round: number
  /** 目前階段的截止時間；大廳和比賽結束沒有截止時間 */
  phaseEndsAt: number | null
  fighters: Readonly<Record<string, Fighter>>
  /** 有人死亡後，實際結束回合的時間 */
  roundClosesAt: number | null
  /** 這回合處理過的射擊，防止重複計算 */
  usedShotIds: ReadonlySet<string>
  suspended: Suspended | null
  roundWinnerId: string | null
  winnerId: string | null
  endReason: EndReason | null
}

export type RefereeEvent =
  | {type: 'tick'}
  | {type: 'shot'; shooterId: string; shot: ShotMsg}
  | {type: 'reload'; userId: string; reload: ReloadMsg}
  | {type: 'pause'}
  | {type: 'resume'}

export type RejectReason =
  | 'not-playing'
  | 'wrong-round'
  | 'not-in-match'
  | 'duplicate'
  | 'dead'
  | 'reloading'
  | 'no-ammo'
  | 'too-fast'
  | 'full-magazine'

export type RefereeOutcome = {
  state: RefereeState
  /** 有效射擊的結果，要廣播給所有人 */
  shotResult?: ShotResult
  rejected?: RejectReason
}

export const lobbyState = (): RefereeState => ({
  phase: 'lobby',
  round: 0,
  phaseEndsAt: null,
  fighters: {},
  roundClosesAt: null,
  usedShotIds: new Set(),
  suspended: null,
  roundWinnerId: null,
  winnerId: null,
  endReason: null
})

/** 開始新的一場。選槍在這裡鎖定。 */
export function startMatch(weapons: Readonly<Record<string, WeaponId>>, now: number): RefereeState {
  return {
    ...lobbyState(),
    phase: 'countdown',
    round: 1,
    phaseEndsAt: now + MATCH.countdownMs,
    fighters: mapValues(weapons, weaponId => freshFighter(weaponId, 0))
  }
}

export function referee(state: RefereeState, event: RefereeEvent, now: number): RefereeOutcome {
  // 先把時間推進到現在，事件才會用正確的階段判斷
  const current = advance(state, now)
  switch (event.type) {
    case 'tick':
      return {state: current}
    case 'shot':
      return judgeShot(current, event.shooterId, event.shot, now)
    case 'reload':
      return judgeReload(current, event.userId, event.reload, now)
    case 'pause':
      return {state: pause(current, now)}
    case 'resume':
      return {state: resume(current, now)}
  }
}

export function toMatchState(state: RefereeState, now: number): MatchState {
  return {
    phase: state.phase,
    round: state.round,
    phaseRemainingMs: state.phaseEndsAt === null ? 0 : Math.max(0, Math.round(state.phaseEndsAt - now)),
    combatants: mapValues(state.fighters, ({weaponId, hp, ammo, alive, reloading, roundWins}) => ({
      weaponId,
      hp,
      ammo,
      alive,
      reloading,
      roundWins
    })),
    roundWinnerId: state.roundWinnerId,
    winnerId: state.winnerId,
    endReason: state.endReason
  }
}

// ---- 時間推進 ----

function advance(state: RefereeState, now: number): RefereeState {
  if (state.phase === 'playing') {
    const reloaded = finishReloads(state, now)
    // 有人剛死亡時，等射擊交換的時間過了再結算，這段時間不看回合倒數
    const closesAt = reloaded.roundClosesAt ?? reloaded.phaseEndsAt
    return closesAt !== null && now >= closesAt ? closeRound(reloaded, now) : reloaded
  }
  if (state.phaseEndsAt === null || now < state.phaseEndsAt) return state

  switch (state.phase) {
    case 'countdown':
      return state.suspended ? continueSuspended(state, state.suspended, now) : beginPlaying(state, now)
    case 'roundEnd':
      return beginPlaying(
        {
          ...state,
          round: state.round + 1,
          fighters: mapValues(state.fighters, f => freshFighter(f.weaponId, f.roundWins))
        },
        now
      )
    case 'paused':
      return endMatch(state, null, 'disconnected')
    case 'lobby':
    case 'matchEnd':
      return state
  }
}

const beginPlaying = (state: RefereeState, now: number): RefereeState => ({
  ...state,
  phase: 'playing',
  phaseEndsAt: now + MATCH.roundMs,
  roundClosesAt: null,
  usedShotIds: new Set(),
  roundWinnerId: null
})

function finishReloads(state: RefereeState, now: number): RefereeState {
  const isDone = (f: Fighter) => f.reloadEndsAt !== null && now >= f.reloadEndsAt
  if (!Object.values(state.fighters).some(isDone)) return state
  return {
    ...state,
    fighters: mapValues(state.fighters, f =>
      isDone(f)
        ? {...f, ammo: WEAPONS[f.weaponId].magazine, reloading: false, reloadEndsAt: null}
        : f
    )
  }
}

/** 剩餘血量最多的人獲勝；相同就平手。死亡的人血量是 0，所以同一條規則也適用於擊殺。 */
function closeRound(state: RefereeState, now: number): RefereeState {
  const entries = Object.entries(state.fighters)
  const highest = Math.max(...entries.map(([, f]) => f.hp))
  const leaders = entries.filter(([, f]) => f.hp === highest)
  const roundWinnerId = leaders.length === 1 ? (leaders[0]?.[0] ?? null) : null

  const closed: RefereeState = {
    ...state,
    phase: 'roundEnd',
    phaseEndsAt: now + MATCH.roundBreakMs,
    roundClosesAt: null,
    roundWinnerId,
    fighters: mapValues(state.fighters, (f, id) => ({
      ...f,
      reloading: false,
      reloadEndsAt: null,
      roundWins: f.roundWins + (id === roundWinnerId ? 1 : 0)
    }))
  }
  const wins = roundWinnerId === null ? 0 : (closed.fighters[roundWinnerId]?.roundWins ?? 0)
  return wins >= MATCH.winsNeeded ? endMatch(closed, roundWinnerId, 'score') : closed
}

const endMatch = (
  state: RefereeState,
  winnerId: string | null,
  endReason: EndReason
): RefereeState => ({
  ...state,
  phase: 'matchEnd',
  phaseEndsAt: null,
  roundClosesAt: null,
  suspended: null,
  winnerId,
  endReason
})

// ---- 射擊與換彈 ----

function judgeShot(state: RefereeState, shooterId: string, shot: ShotMsg, now: number): RefereeOutcome {
  const reject = (rejected: RejectReason): RefereeOutcome => ({state, rejected})

  if (state.phase !== 'playing') return reject('not-playing')
  if (shot.round !== state.round) return reject('wrong-round')
  const shooter = state.fighters[shooterId]
  if (!shooter) return reject('not-in-match')
  if (state.usedShotIds.has(shot.shotId)) return reject('duplicate')

  const weapon = WEAPONS[shooter.weaponId]
  const target = shot.targetId === shooterId ? undefined : state.fighters[shot.targetId ?? '']
  // 傷害只看武器表。目標不存在或已經死亡就當作沒打中，但仍然要扣彈藥。
  const damage = target?.alive && shot.part ? weapon.damage[shot.part] : 0
  const killed = target !== undefined && damage > 0 && damage >= target.hp

  // 死者的槍只有在能換掉對方時才算數；超過時間的話 advance 已經結束回合，不會走到這裡
  if (!shooter.alive && !killed) return reject('dead')
  if (shooter.reloading) return reject('reloading')
  if (shooter.ammo <= 0) return reject('no-ammo')
  const minInterval = weapon.fireIntervalMs * MATCH.minFireIntervalRatio
  if (shooter.lastShotAt !== null && now - shooter.lastShotAt < minInterval) return reject('too-fast')

  const fighters: Record<string, Fighter> = {
    ...state.fighters,
    [shooterId]: {...shooter, ammo: shooter.ammo - 1, lastShotAt: now}
  }
  let targetHp: number | null = null
  if (target && shot.targetId && damage > 0) {
    targetHp = Math.max(0, target.hp - damage)
    fighters[shot.targetId] = {
      ...target,
      hp: targetHp,
      alive: !killed,
      ...(killed ? {reloading: false, reloadEndsAt: null} : {})
    }
  }

  const next: RefereeState = {
    ...state,
    fighters,
    usedShotIds: new Set([...state.usedShotIds, shot.shotId])
  }
  const survivors = Object.values(fighters).filter(f => f.alive).length
  if (survivors <= 1) next.roundClosesAt ??= now + MATCH.tradeWindowMs

  return {
    // 全部倒下就沒有什麼好等的了
    state: survivors === 0 ? closeRound(next, now) : next,
    shotResult: {
      shotId: shot.shotId,
      shooterId,
      targetId: damage > 0 ? shot.targetId : null,
      part: damage > 0 ? shot.part : null,
      damage,
      targetHp,
      killed
    }
  }
}

function judgeReload(
  state: RefereeState,
  userId: string,
  reload: ReloadMsg,
  now: number
): RefereeOutcome {
  const reject = (rejected: RejectReason): RefereeOutcome => ({state, rejected})

  if (state.phase !== 'playing') return reject('not-playing')
  if (reload.round !== state.round) return reject('wrong-round')
  const fighter = state.fighters[userId]
  if (!fighter) return reject('not-in-match')
  if (!fighter.alive) return reject('dead')
  if (fighter.reloading) return reject('reloading')
  const weapon = WEAPONS[fighter.weaponId]
  if (fighter.ammo >= weapon.magazine) return reject('full-magazine')

  return {
    state: {
      ...state,
      fighters: {
        ...state.fighters,
        [userId]: {...fighter, reloading: true, reloadEndsAt: now + weapon.reloadMs}
      }
    }
  }
}

// ---- 暫停與恢復 ----

function pause(state: RefereeState, now: number): RefereeState {
  // 已經有人死亡就先結算，不要讓暫停把死者卡在場上
  const settled = state.phase === 'playing' && state.roundClosesAt !== null ? closeRound(state, now) : state
  const {phase, phaseEndsAt} = settled
  if (phase !== 'countdown' && phase !== 'playing' && phase !== 'roundEnd') return settled

  return {
    ...settled,
    phase: 'paused',
    phaseEndsAt: now + MATCH.reconnectMs,
    // 恢復倒數中又斷線時，保留最初暫停的內容
    suspended: settled.suspended ?? {
      phase,
      remainingMs: Math.max(0, (phaseEndsAt ?? now) - now),
      pausedAt: now
    }
  }
}

function resume(state: RefereeState, now: number): RefereeState {
  const {suspended} = state
  if (state.phase !== 'paused' || !suspended) return state
  if (suspended.phase === 'roundEnd') return continueSuspended(state, suspended, now)

  const countdown: RefereeState = {
    ...state,
    phase: 'countdown',
    phaseEndsAt: now + MATCH.resumeCountdownMs
  }
  if (suspended.phase === 'playing') return countdown
  // 本來就在倒數，不需要再倒數兩次
  return {
    ...countdown,
    phaseEndsAt: now + Math.max(MATCH.resumeCountdownMs, suspended.remainingMs),
    suspended: null
  }
}

function continueSuspended(state: RefereeState, suspended: Suspended, now: number): RefereeState {
  const pausedFor = now - suspended.pausedAt
  return {
    ...state,
    phase: suspended.phase,
    phaseEndsAt: now + suspended.remainingMs,
    suspended: null,
    // 換彈進度也要跟著暫停，不能靠斷線偷時間
    fighters: mapValues(state.fighters, f =>
      f.reloadEndsAt === null ? f : {...f, reloadEndsAt: f.reloadEndsAt + pausedFor}
    )
  }
}

// ---- 工具 ----

const freshFighter = (weaponId: WeaponId, roundWins: number): Fighter => ({
  weaponId,
  hp: MATCH.maxHp,
  ammo: WEAPONS[weaponId].magazine,
  alive: true,
  reloading: false,
  roundWins,
  lastShotAt: null,
  reloadEndsAt: null
})

const mapValues = <T, U>(
  record: Readonly<Record<string, T>>,
  transform: (value: T, key: string) => U
): Record<string, U> =>
  Object.fromEntries(Object.entries(record).map(([key, value]) => [key, transform(value, key)]))
