export type Fullscreen = {
  /** 這個瀏覽器能不能切換全螢幕；iPhone 不行 */
  available: boolean
  isActive: () => boolean
  /** 進入全螢幕。這次點擊的授權已經過期時，等下一次點擊再進入 */
  enter: () => void
  exit: () => void
  /** 回傳取消函式 */
  onChange: (handler: () => void) => () => void
}

/** 標準型別檔沒有 lock，因為 Safari 和桌面瀏覽器都不支援 */
type LockableOrientation = {lock?: (orientation: 'landscape') => Promise<void>}

/**
 * 隱藏網址列並鎖定橫向，Android Chrome 適用。
 * iPhone 沒有開放網頁全螢幕（只有 iPad 有），改用 iphoneViewport.ts 的做法。
 */
export function createFullscreen(): Fullscreen {
  let wanted = false
  let pending = false
  const isActive = () => document.fullscreenElement !== null

  const request = async () => {
    if (!wanted || pending || isActive() || !document.fullscreenEnabled) return
    pending = true
    try {
      await document.documentElement.requestFullscreen({navigationUI: 'hide'})
      // 一定要先進入全螢幕才能鎖定方向
      await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape')
    } catch (err) {
      // 沒有全螢幕或不能鎖定方向都還是可以玩
      console.info('無法使用全螢幕或鎖定橫向', err)
    } finally {
      pending = false
    }
  }

  // 聽冒泡階段的 click，按鈕自己的動作會先執行：分享也需要這次點擊的授權，不能被搶走
  document.addEventListener('click', () => void request())

  // 使用者自己退出後就不要再搶回來，否則會碰不到網址列。切到別的 App 造成的退出才自動恢復
  document.addEventListener('fullscreenchange', () => {
    if (!isActive() && document.visibilityState === 'visible') wanted = false
  })

  return {
    available: document.fullscreenEnabled === true,
    isActive,
    enter: () => {
      wanted = true
      void request()
    },
    exit: () => {
      wanted = false
      if (isActive()) {
        document.exitFullscreen().catch(err => console.warn('無法離開全螢幕', err))
      }
    },
    onChange: handler => {
      document.addEventListener('fullscreenchange', handler)
      return () => document.removeEventListener('fullscreenchange', handler)
    }
  }
}
