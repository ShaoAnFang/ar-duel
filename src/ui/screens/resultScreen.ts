import type {ClientSession} from '../../game/clientSession'
import type {RoomSession, RoomState} from '../../game/roomSession'
import {button, el} from '../dom'

export type ResultScreenOptions = {
  room: RoomSession
  client: ClientSession
  onLobby: () => void
  onLeave: () => void
}

export function createResultScreen(options: ResultScreenOptions): {
  root: HTMLElement
  dispose: () => void
} {
  const {room, client, onLobby, onLeave} = options
  const {match, me, opponent} = client.view()
  const {selfId, players} = room.state()
  const opponentName =
    Object.values(players).find(player => player.userId !== selfId)?.profile?.name ?? '對手'

  const title =
    match.endReason === 'disconnected'
      ? '連線中斷，比賽結束'
      : match.winnerId === selfId
        ? '你贏了！'
        : '你輸了'

  const status = el('p', 'status')
  status.setAttribute('role', 'status')
  const again = button('再來一場', 'primary-button', () => {
    room.updateProfile({ready: !room.state().players[selfId]?.profile?.ready})
  })

  const root = el(
    'main',
    'panel-screen result-screen scrollable',
    el('h1', '', title),
    el(
      'p',
      'final-score',
      el('span', '', '你'),
      el('strong', '', `${me?.roundWins ?? 0}：${opponent?.roundWins ?? 0}`),
      el('span', '', opponentName)
    ),
    status,
    again,
    el(
      'div',
      'button-row',
      button('回大廳換槍', 'secondary-button', onLobby),
      button('離開', 'secondary-button', onLeave)
    )
  )

  const render = (state: RoomState) => {
    const mine = state.players[selfId]?.profile?.ready ?? false
    const other = Object.values(state.players).find(player => player.userId !== selfId)
    again.textContent = mine ? '取消' : '再來一場'
    status.textContent = !other?.online
      ? '對方已離線。'
      : mine
        ? '等待對方按「再來一場」…'
        : other.profile?.ready
          ? '對方想再來一場！'
          : ''
  }

  return {root, dispose: room.onChange(render)}
}
