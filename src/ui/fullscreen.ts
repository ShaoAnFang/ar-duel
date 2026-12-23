export type Fullscreen = {
  /** 要在使用者點擊的當下呼叫 */
  enter: () => void
  exit: () => void
}

/** 標準型別檔沒有 lock，因為 Safari 和桌面瀏覽器都不支援 */
type LockableOrientation = {lock?: (orientation: 'landscape') => Promise<void>}

/**
 * 隱藏網址列並鎖定橫向，Android Chrome 適用。
 * iPhone 沒有開放網頁全螢幕（只有 iPad 有），呼叫了也不會有作用，改用 iphoneViewport.ts 的做法。
 */
export function createFullscreen(): Fullscreen {
  let wanted = false
  let pending = false

  const request = async () => {
    if (!wanted || pending || document.fullscreenElement || !document.fullscreenEnabled) return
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

  // 系統返回手勢、權限視窗、分享選單都可能讓瀏覽器退出全螢幕，下次點擊時自動恢復。
  // 聽冒泡階段的 click，按鈕自己的動作會先執行：分享也需要這次點擊的授權，不能被搶走
  document.addEventListener('click', () => void request())

  return {
    enter: () => {
      wanted = true
      void request()
    },
    exit: () => {
      wanted = false
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(err => console.warn('無法離開全螢幕', err))
      }
    }
  }
}
