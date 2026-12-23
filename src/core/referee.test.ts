import {beforeEach, describe, expect, it} from 'vitest'
import {MATCH, WEAPONS, type WeaponId} from '../config'
import {isValidReload, isValidShot} from './messages'
import {
  lobbyState,
  referee,
  startMatch,
  toMatchState,
  type RefereeOutcome,
  type RefereeState
} from './referee'
import type {BodyPart} from './types'

/** 包一層讓測試讀起來像劇本：時間往前走、某人開槍、檢查結果 */
class Game {
  now = 1000
  state: RefereeState
  private shots = 0

  constructor(weapons: Record<string, WeaponId> = {a: 'pistol', b: 'pistol'}) {
    this.state = startMatch(weapons, this.now)
  }

  private apply(outcome: RefereeOutcome): RefereeOutcome {
    this.state = outcome.state
    return outcome
  }

  wait(ms: number): this {
    this.now += ms
    this.apply(referee(this.state, {type: 'tick'}, this.now))
    return this
  }

  toPlaying(): this {
    return this.wait(MATCH.countdownMs)
  }

  shoot(
    shooterId: string,
    targetId: string | null,
    part: BodyPart | null,
    overrides: {shotId?: string; round?: number} = {}
  ): RefereeOutcome {
    const shot = {shotId: `s${this.shots++}`, round: this.state.round, targetId, part, ...overrides}
    return this.apply(referee(this.state, {type: 'shot', shooterId, shot}, this.now))
  }

  reload(userId: string, round = this.state.round): RefereeOutcome {
    return this.apply(referee(this.state, {type: 'reload', userId, reload: {round}}, this.now))
  }

  pause(): this {
    this.apply(referee(this.state, {type: 'pause'}, this.now))
    return this
  }

  resume(): this {
    this.apply(referee(this.state, {type: 'resume'}, this.now))
    return this
  }

  /** 一直爆頭直到對方只剩最後一槍的血量 */
  weaken(shooterId: string, targetId: string): this {
    for (let i = 0; i < MATCH.maxHp / WEAPONS.pistol.damage.head - 1; i++) {
      this.shoot(shooterId, targetId, 'head')
      this.wait(WEAPONS.pistol.fireIntervalMs)
    }
    return this
  }

  kill(shooterId: string, targetId: string): RefereeOutcome {
    return this.weaken(shooterId, targetId).shoot(shooterId, targetId, 'head')
  }

  winRound(shooterId: string, targetId: string): this {
    this.kill(shooterId, targetId)
    return this.wait(MATCH.tradeWindowMs)
  }

  fighter(id: string) {
    const fighter = this.state.fighters[id]
    if (!fighter) throw new Error(`沒有 ${id}`)
    return fighter
  }
}

let game: Game
beforeEach(() => {
  game = new Game().toPlaying()
})

describe('流程', () => {
  it('倒數結束才開始', () => {
    const fresh = new Game()
    expect(fresh.wait(MATCH.countdownMs - 1).state.phase).toBe('countdown')
    expect(fresh.wait(1).state.phase).toBe('playing')
    expect(fresh.state.round).toBe(1)
  })

  it('回合結束休息後直接開始下一回合，血量和彈藥補滿、比分保留', () => {
    game.winRound('a', 'b')
    expect(game.state).toMatchObject({phase: 'roundEnd', roundWinnerId: 'a'})
    game.wait(MATCH.roundBreakMs)
    expect(game.state).toMatchObject({phase: 'playing', round: 2, roundWinnerId: null})
    expect(game.fighter('b')).toMatchObject({hp: MATCH.maxHp, alive: true, roundWins: 0})
    expect(game.fighter('a')).toMatchObject({ammo: WEAPONS.pistol.magazine, roundWins: 1})
  })

  it('先贏三回合的人獲勝', () => {
    for (const [winner, loser] of [['a', 'b'], ['b', 'a'], ['a', 'b']] as const) {
      game.winRound(winner, loser).wait(MATCH.roundBreakMs)
    }
    expect(game.state.phase).toBe('playing')
    game.winRound('a', 'b')
    expect(game.state).toMatchObject({phase: 'matchEnd', winnerId: 'a', endReason: 'score'})
    expect(game.wait(60_000).state.phase).toBe('matchEnd')
  })

  it('沒有變化時回傳同一個物件', () => {
    const before = game.state
    expect(game.wait(10).state).toBe(before)
  })
})

describe('傷害', () => {
  it.each([
    ['pistol', 'head', 125],
    ['pistol', 'torso', 50],
    ['pistol', 'limb', 30],
    ['rifle', 'head', 90],
    ['rifle', 'torso', 35],
    ['rifle', 'limb', 20]
  ] as const)('%s 打中 %s 扣 %i', (weaponId, part, damage) => {
    game = new Game({a: weaponId, b: 'pistol'}).toPlaying()
    expect(game.shoot('a', 'b', part).shotResult).toMatchObject({
      shooterId: 'a',
      targetId: 'b',
      part,
      damage,
      targetHp: MATCH.maxHp - damage,
      killed: false
    })
    expect(game.fighter('b').hp).toBe(MATCH.maxHp - damage)
  })

  it('沒打中也扣彈藥', () => {
    const {shotResult} = game.shoot('a', null, null)
    expect(shotResult).toMatchObject({damage: 0, targetId: null, targetHp: null})
    expect(game.fighter('a').ammo).toBe(WEAPONS.pistol.magazine - 1)
  })

  it.each([['自己', 'a'], ['不存在的人', 'nobody'], ['物件內建屬性', 'constructor']])(
    '目標是%s時當作沒打中',
    (_name, targetId) => {
      expect(game.shoot('a', targetId, 'head').shotResult?.damage).toBe(0)
      expect(game.fighter('a').hp).toBe(MATCH.maxHp)
      expect(Object.keys(game.state.fighters)).toEqual(['a', 'b'])
    }
  )

  it('血量不會變成負數', () => {
    expect(game.kill('a', 'b').shotResult).toMatchObject({targetHp: 0, killed: true})
  })
})

describe('拒絕不合理的射擊', () => {
  const expectRejected = (outcome: RefereeOutcome, reason: string) => {
    expect(outcome.rejected).toBe(reason)
    expect(outcome.shotResult).toBeUndefined()
  }

  it.each(['pistol', 'rifle'] as const)('%s 射太快', weaponId => {
    game = new Game({a: weaponId, b: 'pistol'}).toPlaying()
    const limit = WEAPONS[weaponId].fireIntervalMs * MATCH.minFireIntervalRatio
    game.shoot('a', 'b', 'torso')
    game.wait(limit - 1)
    expectRejected(game.shoot('a', 'b', 'torso'), 'too-fast')
    game.wait(1)
    expect(game.shoot('a', 'b', 'torso').shotResult).toBeDefined()
    expect(game.fighter('a').ammo).toBe(WEAPONS[weaponId].magazine - 2)
  })

  it('兩個人的射擊間隔分開計算', () => {
    game.shoot('a', 'b', 'torso')
    expect(game.shoot('b', 'a', 'torso').shotResult).toBeDefined()
  })

  it('沒子彈', () => {
    for (let i = 0; i < WEAPONS.pistol.magazine; i++) {
      game.shoot('a', null, null)
      game.wait(200)
    }
    expectRejected(game.shoot('a', 'b', 'head'), 'no-ammo')
    expect(game.fighter('b').hp).toBe(MATCH.maxHp)
  })

  it('換彈中開槍', () => {
    game.shoot('a', null, null)
    game.wait(200).reload('a')
    game.wait(WEAPONS.pistol.reloadMs - 1)
    expectRejected(game.shoot('a', 'b', 'head'), 'reloading')
    game.wait(1)
    expect(game.fighter('a').ammo).toBe(WEAPONS.pistol.magazine)
    expect(game.shoot('a', 'b', 'head').shotResult).toBeDefined()
  })

  it('重複的 shotId 只算一次', () => {
    game.shoot('a', 'b', 'head', {shotId: 'same'})
    game.wait(1000)
    expectRejected(game.shoot('a', 'b', 'head', {shotId: 'same'}), 'duplicate')
    expect(game.fighter('b').hp).toBe(MATCH.maxHp - 125)
  })

  it('舊回合的訊息', () => {
    game.winRound('a', 'b').wait(MATCH.roundBreakMs)
    expectRejected(game.shoot('b', 'a', 'head', {round: 1}), 'wrong-round')
    expect(game.reload('b', 1).rejected).toBe('wrong-round')
  })

  it.each([
    ['倒數中', () => new Game()],
    ['回合之間', () => new Game().toPlaying().winRound('a', 'b')],
    ['暫停中', () => new Game().toPlaying().pause()]
  ])('%s', (_name, setup) => {
    game = setup()
    expectRejected(game.shoot('a', 'b', 'head'), 'not-playing')
  })

  it('不在比賽裡的人', () => {
    expectRejected(game.shoot('stranger', 'a', 'head'), 'not-in-match')
  })

  it('還沒開始比賽', () => {
    const shot = {shotId: 'x', round: 0, targetId: 'b', part: 'head'} as const
    expect(referee(lobbyState(), {type: 'shot', shooterId: 'a', shot}, 0).rejected).toBe('not-playing')
  })
})

describe('換彈', () => {
  it('彈匣全滿時無效', () => {
    expect(game.reload('a').rejected).toBe('full-magazine')
  })

  it('換彈中再按不會重新計時', () => {
    game.shoot('a', null, null)
    game.reload('a')
    game.wait(1000)
    expect(game.reload('a').rejected).toBe('reloading')
    expect(game.wait(600).fighter('a').reloading).toBe(false)
  })
})

describe('擊殺與同時擊殺', () => {
  it('死亡後等 150 ms 才結束回合', () => {
    game.kill('a', 'b')
    expect(game.state.phase).toBe('playing')
    expect(game.fighter('b').alive).toBe(false)
    expect(game.wait(MATCH.tradeWindowMs - 1).state.phase).toBe('playing')
    expect(game.wait(1).state).toMatchObject({phase: 'roundEnd', roundWinnerId: 'a'})
  })

  it('死者在 150 ms 內送到的致命一槍算平手', () => {
    game.weaken('b', 'a').kill('a', 'b')
    game.wait(MATCH.tradeWindowMs - 1)
    expect(game.shoot('b', 'a', 'head').shotResult).toMatchObject({killed: true, targetHp: 0})
    expect(game.state).toMatchObject({phase: 'roundEnd', roundWinnerId: null})
    expect([game.fighter('a').roundWins, game.fighter('b').roundWins]).toEqual([0, 0])
  })

  it('剛好 150 ms 就太晚了', () => {
    game.weaken('b', 'a').kill('a', 'b')
    game.wait(MATCH.tradeWindowMs)
    expect(game.shoot('b', 'a', 'head').rejected).toBe('not-playing')
    expect(game.state.roundWinnerId).toBe('a')
  })

  it('死者打不死對方的槍完全無效', () => {
    game.kill('a', 'b')
    expect(game.shoot('b', 'a', 'head').rejected).toBe('dead')
    expect(game.fighter('a').hp).toBe(MATCH.maxHp)
  })

  it('死者的致命一槍仍然要遵守射擊間隔', () => {
    game.weaken('b', 'a').weaken('a', 'b')
    game.shoot('b', 'a', 'limb')
    game.shoot('a', 'b', 'head')
    // a 只剩 95，再一發爆頭會死，但 b 剛開過槍
    expect(game.shoot('b', 'a', 'head').rejected).toBe('too-fast')
  })

  it('等待期間再打死者不會重複擊殺，也不會延後結算', () => {
    game.kill('a', 'b')
    game.wait(MATCH.tradeWindowMs - 1)
    game.state = {...game.state, fighters: {...game.state.fighters, a: {...game.fighter('a'), lastShotAt: null}}}
    expect(game.shoot('a', 'b', 'head').shotResult).toMatchObject({damage: 0, killed: false})
    expect(game.wait(1).state.phase).toBe('roundEnd')
  })

  it('最後一刻的擊殺，不會因為時間到而少了 150 ms', () => {
    game.weaken('b', 'a').weaken('a', 'b')
    game.wait((game.state.phaseEndsAt ?? 0) - game.now - 10)
    game.shoot('a', 'b', 'head')
    game.wait(50)
    expect(game.state.phase).toBe('playing')
    expect(game.shoot('b', 'a', 'head').shotResult?.killed).toBe(true)
    expect(game.state.roundWinnerId).toBeNull()
  })

  it('平手三次也不會結束比賽', () => {
    for (let i = 0; i < 3; i++) {
      game.weaken('b', 'a').kill('a', 'b')
      game.shoot('b', 'a', 'head')
      game.wait(MATCH.roundBreakMs)
    }
    expect(game.state).toMatchObject({phase: 'playing', round: 4})
  })
})

describe('時間到', () => {
  it('剩餘血量多的人贏', () => {
    game.shoot('b', 'a', 'limb')
    expect(game.wait(MATCH.roundMs).state).toMatchObject({phase: 'roundEnd', roundWinnerId: 'b'})
  })

  it('血量相同算平手', () => {
    expect(game.wait(MATCH.roundMs).state).toMatchObject({phase: 'roundEnd', roundWinnerId: null})
  })

  it('時間剛好到時送來的射擊無效', () => {
    game.now += MATCH.roundMs
    expect(game.shoot('a', 'b', 'head').rejected).toBe('not-playing')
  })
})

describe('暫停與重連', () => {
  it('重連後倒數，再打完剩下的時間', () => {
    game.wait(30_000).pause()
    expect(game.wait(4000).state.phase).toBe('paused')
    game.resume()
    expect(game.state.phase).toBe('countdown')
    game.wait(MATCH.resumeCountdownMs)
    expect(game.state).toMatchObject({phase: 'playing', round: 1})
    expect(toMatchState(game.state, game.now).phaseRemainingMs).toBe(MATCH.roundMs - 30_000)
  })

  it('逾時就結束比賽，不判勝負，保留比分', () => {
    game.winRound('a', 'b').wait(MATCH.roundBreakMs).pause()
    expect(game.wait(MATCH.reconnectMs - 1).state.phase).toBe('paused')
    game.wait(1)
    expect(game.state).toMatchObject({phase: 'matchEnd', winnerId: null, endReason: 'disconnected'})
    expect(game.fighter('a').roundWins).toBe(1)
  })

  it('手機被凍結、超過時限才恢復時，不會繼續打已經結束的比賽', () => {
    const game = new Game().wait(MATCH.countdownMs).pause()
    // 凍結期間沒有任何 tick，醒來後第一個事件就是 resume
    game.now += MATCH.reconnectMs * 3
    expect(game.resume().state).toMatchObject({phase: 'matchEnd', endReason: 'disconnected'})
  })

  it('恢復倒數中又斷線，剩餘時間不變', () => {
    game.wait(30_000).pause().wait(1000)
    game.resume().wait(1000).pause().wait(1000).resume().wait(MATCH.resumeCountdownMs)
    expect(toMatchState(game.state, game.now).phaseRemainingMs).toBe(MATCH.roundMs - 30_000)
  })

  it('換彈進度跟著暫停', () => {
    game.shoot('a', null, null)
    game.reload('a')
    game.wait(600).pause().wait(5000).resume().wait(MATCH.resumeCountdownMs)
    expect(game.wait(999).fighter('a').reloading).toBe(true)
    expect(game.wait(1).fighter('a').reloading).toBe(false)
  })

  it('擊殺後立刻斷線，回合照樣結算', () => {
    game.kill('a', 'b')
    game.pause()
    expect(game.state).toMatchObject({phase: 'paused', roundWinnerId: 'a'})
    expect(game.resume().state.phase).toBe('roundEnd')
    expect(game.fighter('a').roundWins).toBe(1)
  })

  it('決勝擊殺後立刻斷線，比賽正常結束', () => {
    game.winRound('a', 'b').wait(MATCH.roundBreakMs).winRound('a', 'b').wait(MATCH.roundBreakMs)
    game.kill('a', 'b')
    expect(game.pause().state).toMatchObject({phase: 'matchEnd', winnerId: 'a', endReason: 'score'})
  })

  it('開場倒數時斷線，恢復後只倒數一次', () => {
    game = new Game().wait(1000).pause().wait(1000).resume()
    expect(game.wait(MATCH.countdownMs - 1000).state.phase).toBe('playing')
    expect(toMatchState(game.state, game.now).phaseRemainingMs).toBe(MATCH.roundMs)
  })

  it('大廳和比賽結束後不能暫停', () => {
    expect(referee(lobbyState(), {type: 'pause'}, 0).state.phase).toBe('lobby')
  })
})

describe('廣播用的狀態', () => {
  it('不包含裁判的內部資料', () => {
    game.shoot('a', 'b', 'torso')
    const wire = toMatchState(game.state, game.now)
    expect(JSON.parse(JSON.stringify(wire))).toEqual(wire)
    expect(Object.keys(wire.combatants.a ?? {}).sort()).toEqual(
      ['alive', 'ammo', 'hp', 'reloading', 'roundWins', 'weaponId'].sort()
    )
  })
})

describe('訊息格式檢查', () => {
  const shot = {shotId: 'x', round: 1, targetId: 'b', part: 'head'}

  it('接受正常訊息與沒打中的訊息', () => {
    expect(isValidShot(shot)).toBe(true)
    expect(isValidShot({...shot, targetId: null, part: null})).toBe(true)
    expect(isValidReload({round: 1})).toBe(true)
  })

  it.each([
    ['null', null],
    ['沒有 shotId', {...shot, shotId: ''}],
    ['shotId 太長', {...shot, shotId: 'x'.repeat(65)}],
    ['回合不是整數', {...shot, round: 1.5}],
    ['不存在的部位', {...shot, part: 'tail'}],
    ['目標不是文字', {...shot, targetId: 5}]
  ])('拒絕%s', (_name, value) => {
    expect(isValidShot(value)).toBe(false)
  })
})
