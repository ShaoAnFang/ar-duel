export const isIPhone = (userAgent: string): boolean => /iPhone|iPod/.test(userAgent)

/**
 * iPhone 上的 Safari。其他 App 的內建瀏覽器和 iPhone 版 Chrome 都不算，它們的工具列行為不同。
 * 從主畫面圖示打開時也會是 true（iOS 27 的 userAgent 和 Safari 相同），要另外判斷。
 */
export function isIPhoneSafari(userAgent: string): boolean {
  return (
    isIPhone(userAgent) &&
    /Version\/[\d.]+.*Safari\//.test(userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPT\//.test(userAgent)
  )
}

export type ViewportSize = {
  innerWidth: number
  innerHeight: number
  /** iPhone 橫拿時 screen 的寬高不會對調 */
  screenWidth: number
  screenHeight: number
}

/** 小於這個差距當作測量誤差 */
const TOLERANCE_PX = 20

/** 橫拿時網址列是不是還占著空間。直拿時網址列不可能完全隱藏，不處理。 */
export function isAddressBarVisible(size: ViewportSize): boolean {
  const {innerWidth, innerHeight, screenWidth, screenHeight} = size
  if (innerWidth <= innerHeight) return false
  return Math.min(screenWidth, screenHeight) - innerHeight > TOLERANCE_PX
}
