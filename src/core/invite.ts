/** 完整房間 ID 的格式是「代碼~房主 userId」，userId 固定 22 個字 */
const ROOM_ID = /^[A-Za-z0-9]{8,64}~([A-Za-z0-9]{22})$/

export const hostIdOf = (roomId: string): string | null => ROOM_ID.exec(roomId)?.[1] ?? null

/** 從網址 # 後面取出房間 ID；格式不對就當作沒有邀請 */
export function parseInvite(hash: string): string | null {
  const roomId = new URLSearchParams(hash.replace(/^#/, '')).get('room')
  return roomId && hostIdOf(roomId) ? roomId : null
}

/** 從掃描到的文字取出房間 ID。只看 # 後面，不會打開掃到的網址 */
export function parseInviteText(text: string): string | null {
  const hashAt = text.indexOf('#')
  return hashAt < 0 ? null : parseInvite(text.slice(hashAt))
}

/** 保留目前的路徑與參數（例如 ?debug=1），只換掉 # 後面的部分 */
export function buildInviteUrl(currentUrl: string, roomId: string): string {
  const url = new URL(currentUrl)
  url.hash = `room=${roomId}`
  return url.href
}
