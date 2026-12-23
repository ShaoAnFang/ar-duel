/**
 * 判斷準心打到的是哪一位玩家。
 * 1v1 時畫面裡的人就是對手，直接回傳；之後要支援多人，改這裡就好。
 */
export function resolveTarget(selfId: string, playerIds: readonly string[]): string | null {
  return playerIds.find(id => id !== selfId) ?? null
}
