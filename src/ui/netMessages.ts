import type {NetError} from '../net/transport'

const CHECK_NETWORK =
  '請確認兩支手機連到同一個 Wi-Fi，而且不是訪客網路；還是不行就改用其中一支手機的個人熱點。'

export const HOST_NOT_FOUND = `找不到房主。請確認房主的畫面還開著。${CHECK_NETWORK}`

export const CLOCK_SKEWED =
  '兩支手機的時間差太多，資料可能無法同步。請到「設定」把日期與時間改成自動設定，再重新整理。'

export function describeNetError({code}: NetError): string {
  switch (code) {
    case 'room-full':
      return '房間已經滿了，請房主重新開一間。'
    case 'peer-connect-failed':
      return `找到對方了，但兩支手機無法直接連線。${CHECK_NETWORK}`
    case 'relay-failed':
      return '連不上配對服務。請確認手機可以上網，或換一個網路再試。'
    case 'identity-failed':
      return '無法建立玩家身分。請關閉無痕瀏覽，或允許網站儲存資料後再試。'
    case 'other':
      return '連線發生問題，請重新整理後再試。'
  }
}
