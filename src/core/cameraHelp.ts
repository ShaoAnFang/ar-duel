import {CAMERA} from '../config'

export type CameraDenial = {
  userAgent: string
  /** 這個網站的相機權限；瀏覽器不提供查詢時是 null */
  sitePermission: 'granted' | 'denied' | 'prompt' | null
  /** 從主畫面圖示打開，沒有網址列可以點 */
  installed: boolean
  /** 從要求相機到被拒絕花的時間 */
  elapsedMs: number
}

const isAndroid = (userAgent: string): boolean => /Android/.test(userAgent)

/** 相機被拒絕時，告訴使用者要去哪裡打開。步驟依 Android 17 的 Chrome 145 確認 */
export function describeCameraDenial(denial: CameraDenial): string {
  const {userAgent, sitePermission, installed, elapsedMs} = denial
  if (!isAndroid(userAgent)) {
    return '沒有相機權限。請在瀏覽器的網站設定中允許使用相機，再重新整理。'
  }
  if (sitePermission === 'granted' || sitePermission === 'prompt') {
    // 網站沒有被封鎖，卻快到不可能有人回答：手機系統已經封鎖 Chrome 的相機，再按也不會跳出視窗
    if (elapsedMs < CAMERA.fastestAnswerMs) {
      return '手機沒有允許 Chrome 使用相機。請到手機的「設定 → 應用程式 → Chrome → 權限 → 相機」選擇允許，再回來按一次。'
    }
    return sitePermission === 'granted'
      ? '手機還沒允許 Chrome 使用相機。請再按一次，然後按畫面上方通知的「繼續」並允許。'
      : '還沒有允許使用相機。請再按一次，然後選擇允許。'
  }
  const open = installed ? '請先用 Chrome 打開這個網址，再點' : '請點'
  return `這個網站的相機被封鎖了。${open}網址左邊的圖示 → 權限 → 打開相機，然後回來再按一次。`
}

/** 等很久都沒有回應時的提示。Android 上 Chrome 自己缺權限時，只會在上方顯示一條小通知 */
export const describeCameraWait = (userAgent: string): string =>
  isAndroid(userAgent)
    ? '正在等待相機權限…如果畫面上方出現「允許相機」通知，請按「繼續」。'
    : '正在開啟相機…'
