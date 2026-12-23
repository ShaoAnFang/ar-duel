import {SCAN} from '../config'

export type QrScanner = {
  start: () => void
  stop: () => void
}

/**
 * 從相機畫面中央的正方形找 QR Code。影像只在本機處理。
 * iPhone Safari 沒有內建的 QR Code 辨識，所以兩個平台都用同一個套件解碼。
 */
export async function createQrScanner(
  video: HTMLVideoElement,
  onText: (text: string) => void
): Promise<QrScanner> {
  // 只有要掃描的人才需要下載
  const {decodeQR} = await import('qr/decode.js')
  const context = document.createElement('canvas').getContext('2d', {willReadFrequently: true})
  if (!context) throw new Error('無法建立掃描用的畫布')

  let timer: ReturnType<typeof setInterval> | undefined
  let attempts = 0

  const read = (): string | null => {
    const {videoWidth, videoHeight} = video
    const side = Math.min(videoWidth, videoHeight)
    if (!side) return null
    // 又小又斜的 QR Code 用原尺寸常常認不出來，每次輪流換一種放大倍率
    const scale = SCAN.scales[attempts++ % SCAN.scales.length] ?? 1
    const size = Math.round(side * scale)
    context.canvas.width = size
    context.canvas.height = size
    context.drawImage(video, (videoWidth - side) / 2, (videoHeight - side) / 2, side, side, 0, 0, size, size)
    try {
      return decodeQR(context.getImageData(0, 0, size, size))
    } catch {
      // 畫面裡沒有 QR Code 時，套件會丟出錯誤
      return null
    }
  }

  const stop = () => clearInterval(timer)

  return {
    start: () => {
      stop()
      timer = setInterval(() => {
        const text = read()
        if (text) onText(text)
      }, SCAN.intervalMs)
    },
    stop
  }
}
