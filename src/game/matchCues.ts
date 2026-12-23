import {AUDIO, WEAPONS} from '../config'
import type {ClientView} from './clientSession'

export type Cue =
  | 'countdown'
  | 'roundStart'
  | 'reloadStart'
  | 'reloadDone'
  | 'roundWin'
  | 'roundLose'
  | 'roundDraw'
  | 'matchWin'
  | 'matchLose'

/** 比較前後兩個畫面狀態，決定要播哪些提示音 */
export function matchCues(before: ClientView, after: ClientView, selfId: string): Cue[] {
  const {match, me} = after
  // 沒有參加這場比賽的人不需要提示
  if (!me) return []
  const cues: Cue[] = []

  if (match.phase === 'countdown' || match.phase === 'roundEnd') {
    const seconds = secondsLeft(after)
    const wasCounting = before.match.phase === match.phase
    const ticked = wasCounting && seconds < secondsLeft(before)
    if (ticked && seconds >= 1 && seconds <= AUDIO.countdownFromSeconds) cues.push('countdown')
  }

  if (match.phase !== before.match.phase) {
    if (match.phase === 'playing') cues.push('roundStart')
    if (match.phase === 'roundEnd' && before.match.phase === 'playing') {
      const {roundWinnerId} = match
      cues.push(
        roundWinnerId === null ? 'roundDraw' : roundWinnerId === selfId ? 'roundWin' : 'roundLose'
      )
    }
    if (match.phase === 'matchEnd' && match.winnerId !== null) {
      cues.push(match.winnerId === selfId ? 'matchWin' : 'matchLose')
    }
  }

  if (match.phase === 'playing' && before.match.phase === 'playing' && before.me) {
    if (!before.me.reloading && me.reloading) cues.push('reloadStart')
    const refilled = me.ammo === WEAPONS[me.weaponId].magazine
    if (before.me.reloading && !me.reloading && refilled) cues.push('reloadDone')
  }
  return cues
}

const secondsLeft = ({remainingMs}: ClientView): number => Math.ceil(remainingMs / 1000)
