import {describe, expect, it} from 'vitest'
import type {Combatant, MatchState} from '../core/types'
import type {ClientView} from './clientSession'
import {matchCues} from './matchCues'

const fighter: Combatant = {
  weaponId: 'pistol',
  hp: 500,
  ammo: 17,
  alive: true,
  reloading: false,
  roundWins: 0
}

function view(match: Partial<MatchState>, me: Partial<Combatant> | null = {}, remainingMs = 60_000): ClientView {
  return {
    match: {
      phase: 'playing',
      round: 1,
      phaseRemainingMs: remainingMs,
      combatants: {},
      roundWinnerId: null,
      winnerId: null,
      endReason: null,
      ...match
    },
    me: me && {...fighter, ...me},
    opponent: fighter,
    remainingMs
  }
}

const cues = (before: ClientView, after: ClientView) => matchCues(before, after, 'me')

describe('matchCues', () => {
  it('沒有變化就沒有提示音', () => {
    expect(cues(view({}), view({}))).toEqual([])
  })

  it('倒數最後三秒每秒一聲，同一秒內不重複', () => {
    const at = (ms: number) => view({phase: 'countdown'}, {}, ms)
    expect(cues(at(4100), at(3900))).toEqual([])
    expect(cues(at(3100), at(2900))).toEqual(['countdown'])
    expect(cues(at(2900), at(2700))).toEqual([])
    expect(cues(at(1100), at(900))).toEqual(['countdown'])
    expect(cues(at(100), at(0))).toEqual([])
  })

  it('對時讓剩餘時間變多時不會多嗶一聲', () => {
    const at = (ms: number) => view({phase: 'countdown'}, {}, ms)
    expect(cues(at(1950), at(2050))).toEqual([])
  })

  it('倒數結束或休息結束時提示開始', () => {
    expect(cues(view({phase: 'countdown'}, {}, 0), view({}))).toEqual(['roundStart'])
    expect(cues(view({phase: 'roundEnd'}, {}, 0), view({round: 2}))).toEqual(['roundStart'])
  })

  it.each([
    ['me', 'roundWin'],
    ['them', 'roundLose'],
    [null, 'roundDraw']
  ] as const)('回合贏家是 %s 時播 %s', (roundWinnerId, cue) => {
    expect(cues(view({}), view({phase: 'roundEnd', roundWinnerId}))).toEqual([cue])
  })

  it('暫停後回到休息階段，不會重播回合結果', () => {
    const after = view({phase: 'roundEnd', roundWinnerId: 'me'})
    expect(cues(view({phase: 'paused'}), after)).toEqual([])
  })

  it('整場結束時播勝負，斷線結束則不播', () => {
    const end = (winnerId: string | null) => view({phase: 'matchEnd', winnerId})
    expect(cues(view({}), end('me'))).toEqual(['matchWin'])
    expect(cues(view({}), end('them'))).toEqual(['matchLose'])
    expect(cues(view({phase: 'paused'}), end(null))).toEqual([])
  })

  it('換彈開始和完成', () => {
    const reloading = view({}, {ammo: 3, reloading: true})
    expect(cues(view({}, {ammo: 3}), reloading)).toEqual(['reloadStart'])
    expect(cues(reloading, view({}))).toEqual(['reloadDone'])
  })

  it('換彈沒成功時不播完成音', () => {
    expect(cues(view({}, {ammo: 3, reloading: true}), view({}, {ammo: 3}))).toEqual([])
  })

  it('沒有參賽的人不會聽到', () => {
    expect(cues(view({}, null), view({phase: 'roundEnd', roundWinnerId: 'a'}, null))).toEqual([])
  })
})
