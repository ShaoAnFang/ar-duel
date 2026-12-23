import {canSwipeAwayAddressBar} from './iphoneViewport'

/** 關閉會干擾遊戲操作的瀏覽器手勢：雙指縮放、頁面捲動、長按選單 */
export function installTouchGuards(): void {
  const block = (event: Event) => event.preventDefault()
  // gesturestart 是 Safari 專有事件，iPhone 會忽略 viewport 的 user-scalable=no
  document.addEventListener('gesturestart', block)
  document.addEventListener('contextmenu', block)
  document.addEventListener('dblclick', block)
  document.addEventListener(
    'touchmove',
    event => {
      // 大廳等內容較長的畫面仍然要能單指捲動
      const scrollable = event.target instanceof Element && event.target.closest('.scrollable')
      const allowed = scrollable || canSwipeAwayAddressBar(event.target)
      if (!allowed || event.touches.length > 1) event.preventDefault()
    },
    {passive: false}
  )
}
