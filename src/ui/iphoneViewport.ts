import {isAddressBarVisible, isIPhone, isIPhoneSafari} from '../core/addressBar'
import {el} from './dom'

/** 網址列還在畫面上時，html 會有這個 class */
const BAR_VISIBLE = 'bar-visible'

/**
 * 從主畫面圖示打開，本來就沒有網址列。
 * iOS 加入後第一次打開時 display-mode 仍可能是 browser，所以也要看 navigator.standalone。
 */
export const isInstalledApp = (): boolean => installed

// 只在載入時判斷一次：進入網頁全螢幕後 display-mode 也會變，會誤認成從圖示打開
const installed =
  (navigator as {standalone?: boolean}).standalone === true ||
  !matchMedia('(display-mode: browser)').matches

/**
 * iPhone 不開放網頁全螢幕，要靠「頁面比螢幕高」來填滿畫面：
 * - Safari 橫拿時，往上捲動頁面就會完全收起網址列。一定要用手指捲動，用程式捲動沒有效果。
 * - 橫拿著從主畫面圖示打開時，iOS 會少算一條狀態列的高度（WebKit 336512），頁面夠高才會算對。
 * 畫面內容都是 position: fixed，捲動時不會跟著移動。
 */
export function installIPhoneViewport(): void {
  if (!isIPhone(navigator.userAgent)) return
  const page = document.documentElement
  page.classList.add('tall-page')
  if (isInstalledApp() || !isIPhoneSafari(navigator.userAgent)) return

  const update = () => {
    const visible = isAddressBarVisible({
      innerWidth,
      innerHeight,
      screenWidth: screen.width,
      screenHeight: screen.height
    })
    // 網址列重新出現時回到最上面，才有空間可以再往上滑一次
    if (visible && !page.classList.contains(BAR_VISIBLE)) scrollTo(0, 0)
    page.classList.toggle(BAR_VISIBLE, visible)
  }
  addEventListener('resize', update)
  update()
}

/** 網址列還在時，除了按鈕以外的地方都要允許捲動 */
export const canSwipeAwayAddressBar = (target: EventTarget | null): boolean =>
  document.documentElement.classList.contains(BAR_VISIBLE) &&
  !(target instanceof Element && target.closest('button'))

/** 只在網址列還在時顯示，不會擋住操作 */
export const addressBarHint = (): HTMLElement => el('p', 'bar-hint', '↑ 往上滑可隱藏網址列')
