import type {RoomSession} from '../game/roomSession'
import type {ConnectionInfo} from '../net/transport'

/** debug 用：定期測量與對手的延遲；回傳停止函式 */
export function pollConnection(
  room: RoomSession,
  inspect: (userId: string) => Promise<ConnectionInfo>,
  onUpdate: (lines: string[]) => void
): () => void {
  let active = true
  const update = async () => {
    const {players, selfId} = room.state()
    const opponent = Object.values(players).find(player => player.userId !== selfId && player.online)
    let lines = ['延遲 —']
    if (opponent) {
      try {
        const {pingMs, route} = await inspect(opponent.userId)
        lines = [`延遲 ${pingMs} ms（來回）`, `路徑 ${route ?? '—'}`]
      } catch {
        lines = ['延遲 測不到']
      }
    }
    if (active) onUpdate(lines)
  }
  void update()
  const timer = setInterval(() => void update(), 2000)
  return () => {
    active = false
    clearInterval(timer)
  }
}
