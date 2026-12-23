import {MATCH, WEAPONS} from '../config'
import type {ClientView} from '../game/clientSession'
import {button, el} from './dom'

export type HudOptions = {selfId: string; opponentName: () => string; onLeave: () => void}

export type Hud = {
  root: HTMLElement
  update: (view: ClientView) => void
}

/** 對戰資訊：回合、時間、比分、血量、彈藥，以及中央的階段提示 */
export function createHud({selfId, opponentName, onLeave}: HudOptions): Hud {
  const time = el('span', 'hud-time')
  const round = el('span')
  const score = el('span')
  const name = el('span', 'hud-name')

  const hpValue = el('strong')
  const hpFill = el('div', 'hp-fill')
  const hp = el('div', 'hud-hp', hpValue, el('div', 'hp-bar', hpFill))

  const ammoValue = el('strong')
  const ammoLabel = el('span')
  const ammo = el('div', 'hud-ammo', ammoValue, ammoLabel)

  const bannerTitle = el('p', 'banner-title')
  const bannerCount = el('p', 'banner-count')
  const leave = button('離開比賽', 'secondary-button', onLeave)
  const banner = el('div', 'banner', bannerTitle, bannerCount, leave)
  banner.setAttribute('role', 'status')

  const root = el('div', 'hud', el('div', 'hud-top', round, time, score, name), hp, ammo, banner)
  let lastHp: number = MATCH.maxHp

  // 這個函式每秒會執行很多次，內容沒變就不要碰 DOM
  const setText = (element: HTMLElement, text: string) => {
    if (element.textContent !== text) element.textContent = text
  }

  return {
    root,
    update: view => {
      const {match, me, opponent, remainingMs} = view
      if (!me) return
      const weapon = WEAPONS[me.weaponId]
      const seconds = Math.ceil(remainingMs / 1000)

      setText(round, `第 ${match.round} 回合`)
      setText(time, match.phase === 'playing' ? formatTime(seconds) : '–:––')
      setText(score, `你 ${me.roundWins}：${opponent?.roundWins ?? 0}`)
      setText(name, opponentName())

      setText(hpValue, String(me.hp))
      hpFill.style.scale = `${me.hp / MATCH.maxHp} 1`
      hp.classList.toggle('low', me.hp <= MATCH.maxHp * 0.3)
      if (me.hp < lastHp) {
        hp.animate([{translate: '-6px'}, {translate: '5px'}, {translate: '0'}], {duration: 180})
      }
      lastHp = me.hp

      setText(ammoValue, me.reloading ? '換彈中' : String(me.ammo))
      setText(ammoLabel, me.reloading ? weapon.name : `/ ${weapon.magazine}　${weapon.name}`)
      ammo.classList.toggle('low', !me.reloading && me.ammo <= weapon.magazine * 0.2)

      const {title, count, canLeave} = describePhase(view, selfId, seconds)
      setText(bannerTitle, title)
      setText(bannerCount, count)
      banner.hidden = !title
      leave.hidden = !canLeave
    }
  }
}

function describePhase(
  {match, me}: ClientView,
  selfId: string,
  seconds: number
): {title: string; count: string; canLeave: boolean} {
  switch (match.phase) {
    case 'countdown':
      return {title: `第 ${match.round} 回合`, count: String(seconds), canLeave: false}
    case 'roundEnd': {
      const {roundWinnerId} = match
      return {
        title:
          roundWinnerId === null
            ? '這回合平手'
            : roundWinnerId === selfId
              ? '這回合你贏了'
              : '這回合你輸了',
        count: `${seconds} 秒後開始下一回合`,
        canLeave: true
      }
    }
    case 'paused':
      return {title: '比賽暫停', count: `等待重新連線…${seconds} 秒`, canLeave: true}
    case 'playing':
      return {title: me?.alive === false ? '你被擊倒了' : '', count: '', canLeave: false}
    case 'lobby':
    case 'matchEnd':
      return {title: '', count: '', canLeave: false}
  }
}

const formatTime = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
