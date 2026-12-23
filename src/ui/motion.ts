import type {RotationRate} from '../core/sway'

/** iPhone 才有的權限函式，標準型別檔裡沒有 */
type MotionEventConstructor = {requestPermission?: () => Promise<PermissionState>}

const motionEvent = (): MotionEventConstructor | null =>
  typeof DeviceMotionEvent === 'undefined'
    ? null
    : (DeviceMotionEvent as unknown as MotionEventConstructor)

export const needsMotionPermission = (): boolean => Boolean(motionEvent()?.requestPermission)

/**
 * 要在使用者點擊的當下呼叫。拒絕或失敗都沒關係：
 * 之後只是收不到感測器資料，槍不會晃動，遊戲照常進行。
 */
export async function requestMotion(): Promise<void> {
  try {
    await motionEvent()?.requestPermission?.()
  } catch (err) {
    console.warn('無法使用動作感測器', err)
  }
}

/** 回傳停止函式 */
export function watchMotion(
  onRate: (rate: RotationRate, screenAngle: number, elapsedMs: number) => void
): () => void {
  let lastAt: number | null = null
  const handle = ({rotationRate, timeStamp}: DeviceMotionEvent) => {
    if (!rotationRate) return
    const elapsedMs = lastAt === null ? 0 : timeStamp - lastAt
    lastAt = timeStamp
    // alpha、beta、gamma 依序是繞手機的 x、y、z 軸，和 deviceorientation 的定義不同
    const {alpha, beta, gamma} = rotationRate
    onRate({x: alpha ?? 0, y: beta ?? 0, z: gamma ?? 0}, screenAngle(), elapsedMs)
  }
  addEventListener('devicemotion', handle)
  return () => removeEventListener('devicemotion', handle)
}

// 舊版 Safari 沒有 screen.orientation
const screenAngle = (): number =>
  (screen.orientation as ScreenOrientation | undefined)?.angle ?? window.orientation ?? 0
