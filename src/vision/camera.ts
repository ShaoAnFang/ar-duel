import {CAMERA} from '../config'
import {describeCameraDenial} from '../core/cameraHelp'
import {isInstalledApp} from '../ui/iphoneViewport'

/** 已經轉成使用者看得懂的說明，可以直接顯示 */
export class CameraError extends Error {
  override name = 'CameraError'
}

export type Camera = {
  /** 開啟後鏡頭並等到有畫面。重複呼叫會先釋放舊的再重開。 */
  start: () => Promise<void>
  stop: () => void
  /** 目前真的有畫面在更新 */
  isLive: () => boolean
  /** 相機被系統中斷（切到背景、來電、被其他 App 占用）時呼叫 */
  onInterrupted: (handler: () => void) => void
}

export function createCamera(video: HTMLVideoElement): Camera {
  let stream: MediaStream | null = null
  let interrupted: () => void = () => {}
  /** start() 進行中又呼叫 stop() 或 start() 時，讓舊的那次作廢 */
  let generation = 0

  const release = (target: MediaStream | null) => {
    target?.getTracks().forEach(track => track.stop())
  }

  const stop = () => {
    generation++
    release(stream)
    stream = null
    video.srcObject = null
  }

  return {
    stop,
    isLive: () =>
      !video.paused &&
      (stream?.getVideoTracks().some(track => track.readyState === 'live' && !track.muted) ?? false),
    onInterrupted: handler => {
      interrupted = handler
    },
    start: async () => {
      stop()
      const current = generation
      const next = await openRearCamera()
      if (current !== generation) {
        release(next)
        return
      }

      stream = next
      // 自己呼叫 track.stop() 不會觸發 ended，所以收到就代表是系統中斷
      next.getVideoTracks().forEach(track => {
        track.addEventListener('ended', () => {
          if (stream === next) interrupted()
        })
      })

      video.srcObject = next
      try {
        await video.play()
      } catch (err) {
        if (current !== generation) return
        stop()
        throw new CameraError('相機畫面無法播放，請再按一次開始。', {cause: err})
      }
    }
  }
}

async function openRearCamera(): Promise<MediaStream> {
  if (!window.isSecureContext) {
    throw new CameraError('相機只能在 HTTPS 網址使用，請改用 https:// 開頭的網址。')
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError('這個瀏覽器不支援相機，請改用 Safari 或 Chrome 開啟。')
  }
  const requestedAt = performance.now()
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: {ideal: 'environment'},
        width: {ideal: CAMERA.idealWidth},
        height: {ideal: CAMERA.idealHeight}
      }
    })
  } catch (err) {
    throw new CameraError(await describeCameraError(err, performance.now() - requestedAt), {cause: err})
  }
}

async function describeCameraError(err: unknown, elapsedMs: number): Promise<string> {
  const name = err instanceof DOMException ? err.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return describeCameraDenial({
        userAgent: navigator.userAgent,
        sitePermission: await querySitePermission(),
        installed: isInstalledApp(),
        elapsedMs
      })
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '找不到可用的相機。'
    case 'NotReadableError':
    case 'AbortError':
      return '相機正被其他 App 使用，請關閉其他 App 後再試一次。'
    default:
      return `相機無法開啟（${name || String(err)}）。`
  }
}

async function querySitePermission(): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions.query({name: 'camera'})).state
  } catch {
    // 舊版瀏覽器不支援查詢相機權限
    return null
  }
}
