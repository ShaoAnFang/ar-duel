import type {Camera} from './camera'

export type CameraWatchHandlers = {
  /** 頁面進入背景 */
  onHidden: () => void
  /** 回到前景，而且相機有畫面了 */
  onResumed: () => void
  /** 相機中斷而且自動恢復失敗，message 可以直接顯示 */
  onLost: (message: string) => void
}

/** 處理切到背景、來電等相機中斷的情況；回傳停止監看的函式 */
export function watchCamera(camera: Camera, handlers: CameraWatchHandlers): () => void {
  let active = true

  camera.onInterrupted(() => {
    if (active) handlers.onLost('相機已中斷')
  })

  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      handlers.onHidden()
      return
    }
    // 回到前景時系統通常會自己恢復相機，等一下再判斷要不要重開
    setTimeout(async () => {
      if (!active || document.visibilityState !== 'visible') return
      try {
        if (!camera.isLive()) await camera.start()
        if (active) handlers.onResumed()
      } catch (err) {
        if (active) handlers.onLost(err instanceof Error ? err.message : String(err))
      }
    }, 600)
  }
  document.addEventListener('visibilitychange', handleVisibility)

  return () => {
    active = false
    document.removeEventListener('visibilitychange', handleVisibility)
  }
}
