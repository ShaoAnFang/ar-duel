import {toCanvas} from 'qrcode'
import {WEAPONS, type WeaponId} from '../../config'
import type {LobbyPlayer, LobbySession, LobbyState} from '../../game/lobbySession'
import type {ConnectionInfo} from '../../net/transport'
import type {Camera} from '../../vision/camera'
import {watchCamera} from '../../vision/cameraWatch'
import {createCameraLostCover} from '../cameraLost'
import {button, el} from '../dom'
import {CLOCK_SKEWED, describeNetError, HOST_NOT_FOUND} from '../netMessages'

export type LobbyScreenOptions = {
  session: LobbySession
  inviteUrl: string
  camera: Camera
  /** debug 模式才有：查詢與對手的延遲和連線路徑 */
  inspect: ((userId: string) => Promise<ConnectionInfo>) | null
  onLeave: () => void
}

export function createLobbyScreen(options: LobbyScreenOptions): {
  root: HTMLElement
  dispose: () => void
} {
  const {session, inviteUrl, camera, inspect, onLeave} = options
  const {selfId, hostId} = session.state()
  const isHost = selfId === hostId

  const players = el('div', 'players')
  const status = el('p', 'status')
  status.setAttribute('role', 'status')
  const lost = createCameraLostCover(camera, () => {})

  const weaponButtons = (Object.keys(WEAPONS) as WeaponId[]).map(id => {
    const {name, magazine, damage, automatic} = WEAPONS[id]
    const element = el(
      'button',
      'weapon',
      el('strong', '', name),
      el('span', '', `${magazine} 發・軀幹 ${damage.torso}・${automatic ? '連發' : '單發'}`)
    )
    element.type = 'button'
    element.addEventListener('click', () => session.updateProfile({weaponId: id}))
    return {id, element}
  })

  const ready = button('準備', 'primary-button ready-button', () => {
    const current = session.state().players[selfId]?.profile
    session.updateProfile({ready: !current?.ready})
  })

  const root = el(
    'main',
    'lobby-screen scrollable',
    el('header', 'lobby-header', el('h1', '', '大廳'), button('離開', 'text-button', onLeave))
  )
  const main = el(
    'section',
    'lobby-main',
    players,
    el('div', 'weapons', ...weaponButtons.map(({element}) => element)),
    ready,
    status
  )
  root.append(el('div', 'lobby-body', ...(isHost ? [invitePanel(inviteUrl)] : []), main), lost.root)

  const render = (state: LobbyState) => {
    const everyone = Object.values(state.players)
    const placeholder = state.error ? '尚未連上' : isHost ? '等待對手加入…' : '等待房主…'
    players.replaceChildren(
      ...everyone.map(player => playerCard(player, state)),
      ...(everyone.length < 2 ? [el('div', 'player empty', placeholder)] : [])
    )

    const mine = state.players[selfId]?.profile
    for (const {id, element} of weaponButtons) {
      element.setAttribute('aria-pressed', String(mine?.weaponId === id))
      element.disabled = mine?.ready ?? false
    }
    ready.textContent = mine?.ready ? '取消準備' : '準備'
    ready.classList.toggle('is-ready', mine?.ready ?? false)

    const {text, isError} = describeStatus(state)
    status.textContent = text
    status.classList.toggle('error', isError)
  }
  session.onChange(render)

  const stopWatching = watchCamera(camera, {
    onHidden: () => {},
    onResumed: () => lost.hide(),
    onLost: message => lost.show(message)
  })
  const stopDebug = inspect ? showConnectionInfo(main, session, inspect) : () => {}

  return {
    root,
    dispose: () => {
      stopWatching()
      stopDebug()
    }
  }
}

function playerCard(player: LobbyPlayer, {selfId, hostId}: LobbyState): HTMLElement {
  const {profile, online, userId} = player
  const tags = [userId === hostId ? '房主' : '', userId === selfId ? '你' : ''].filter(Boolean)
  const condition = !online ? '離線' : !profile ? '讀取資料中…' : profile.ready ? '已準備' : '選擇中'

  const card = el(
    'div',
    'player',
    el('strong', '', profile?.name ?? '對手'),
    ...tags.map(tag => el('span', 'tag', tag)),
    el('span', 'player-weapon', profile ? WEAPONS[profile.weaponId].name : ''),
    el('span', 'player-state', condition)
  )
  card.dataset.state = !online ? 'offline' : profile?.ready ? 'ready' : 'idle'
  return card
}

function describeStatus(state: LobbyState): {text: string; isError: boolean} {
  const {selfId, hostId, players, error, everyoneReady, searchTimedOut, clockSkewed} = state
  const opponent = Object.values(players).find(player => player.userId !== selfId)

  if (error) return {text: describeNetError(error), isError: true}
  if (clockSkewed) return {text: CLOCK_SKEWED, isError: true}
  if (searchTimedOut) return {text: HOST_NOT_FOUND, isError: true}
  if (opponent && !opponent.online) return {text: '對方離線，正在等待重新連線…', isError: true}
  if (!opponent) {
    const text = selfId === hostId ? '請對方用手機相機掃描 QR Code。' : '正在尋找房主…'
    return {text, isError: false}
  }
  if (everyoneReady) return {text: '雙方都準備好了！（對戰在階段 3 加入）', isError: false}
  return {text: '選好武器後按「準備」。', isError: false}
}

function invitePanel(inviteUrl: string): HTMLElement {
  const canvas = el('canvas', 'qr')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', '邀請連結的 QR Code')
  toCanvas(canvas, inviteUrl, {width: 440, margin: 2, errorCorrectionLevel: 'M'}).catch(err =>
    console.error('QR Code 產生失敗', err)
  )
  // 套件會寫死像素尺寸，清掉才能由 CSS 決定大小
  canvas.removeAttribute('style')

  const share = button('分享邀請連結', 'secondary-button', () => {
    void shareInvite(inviteUrl).then(message => {
      if (message) share.textContent = message
    })
  })
  return el('section', 'invite', canvas, share)
}

async function shareInvite(url: string): Promise<string | null> {
  if (navigator.share) {
    try {
      await navigator.share({title: 'AR 對戰', url})
      return null
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    return '已複製連結'
  } catch {
    return '無法複製，請改用 QR Code'
  }
}

function showConnectionInfo(
  parent: HTMLElement,
  session: LobbySession,
  inspect: (userId: string) => Promise<ConnectionInfo>
): () => void {
  const output = el('pre', 'debug-stats')
  parent.append(output)

  const update = async () => {
    const {players, selfId} = session.state()
    const opponent = Object.values(players).find(player => player.userId !== selfId && player.online)
    if (!opponent) {
      output.textContent = '延遲 —'
      return
    }
    try {
      const {pingMs, route} = await inspect(opponent.userId)
      output.textContent = `延遲 ${pingMs} ms（來回）\n路徑 ${route ?? '—'}`
    } catch {
      output.textContent = '延遲 測不到'
    }
  }
  void update()
  const timer = setInterval(() => void update(), 2000)
  return () => clearInterval(timer)
}
