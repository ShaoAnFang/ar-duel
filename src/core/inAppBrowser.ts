/** 判斷是不是聊天或社群 App 的內建瀏覽器，這些環境常常不能用相機 */
export function detectInAppBrowser(userAgent: string): string | null {
  if (/\bLine\//i.test(userAgent)) return 'LINE'
  if (/Instagram/i.test(userAgent)) return 'Instagram'
  if (/FBAN|FBAV|FB_IAB/.test(userAgent)) return 'Facebook'
  return null
}
