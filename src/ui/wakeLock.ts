export type WakeLock = {acquire: () => void; release: () => void}

/** 防止螢幕自動鎖定。切到背景時系統會自動釋放，回到前景再重新申請。 */
export function createWakeLock(): WakeLock {
  let wanted = false
  let sentinel: WakeLockSentinel | null = null

  const request = async () => {
    if (!wanted || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
    if (sentinel && !sentinel.released) return
    try {
      const next = await navigator.wakeLock.request('screen')
      if (wanted) sentinel = next
      else await next.release()
    } catch (err) {
      // 低電量模式會拒絕，不影響遊戲
      console.warn('無法防止螢幕鎖定', err)
    }
  }

  document.addEventListener('visibilitychange', () => void request())

  return {
    acquire: () => {
      wanted = true
      void request()
    },
    release: () => {
      wanted = false
      void sentinel?.release()
      sentinel = null
    }
  }
}
