/** 關閉會干擾遊戲操作的瀏覽器手勢：雙指縮放、頁面捲動、長按選單 */
export function installTouchGuards(): void {
  const block = (event: Event) => event.preventDefault()
  // gesturestart 是 Safari 專有事件，iPhone 會忽略 viewport 的 user-scalable=no
  document.addEventListener('gesturestart', block)
  document.addEventListener('contextmenu', block)
  document.addEventListener('dblclick', block)
  document.addEventListener('touchmove', block, {passive: false})
}
