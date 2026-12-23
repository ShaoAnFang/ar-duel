import {describe, expect, it} from 'vitest'
import {describeCameraDenial, describeCameraWait} from './cameraHelp'

const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Mobile Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1'

describe('describeCameraDenial', () => {
  /** 有看到視窗、過一陣子才拒絕 */
  const android = {userAgent: ANDROID, installed: false, elapsedMs: 3000}

  it('網站被封鎖：不管多快被拒都指引到網址列', () => {
    expect(describeCameraDenial({...android, sitePermission: 'denied'})).toContain('網址左邊的圖示')
    expect(describeCameraDenial({...android, sitePermission: 'denied', elapsedMs: 100})).toContain(
      '網址左邊的圖示'
    )
  })

  it('從主畫面圖示打開沒有網址列，要先用 Chrome 打開', () => {
    const text = describeCameraDenial({...android, sitePermission: 'denied', installed: true})
    expect(text).toContain('先用 Chrome 打開')
  })

  it('網站已允許但沒按到上方的通知：再按一次', () => {
    const text = describeCameraDenial({...android, sitePermission: 'granted'})
    expect(text).toContain('繼續')
    expect(text).not.toContain('網址')
  })

  it.each(['granted', 'prompt'] as const)(
    '手機系統封鎖了 Chrome（%s，瞬間被拒）：指引到手機設定',
    sitePermission => {
      const text = describeCameraDenial({...android, sitePermission, elapsedMs: 120})
      expect(text).toContain('設定 → 應用程式 → Chrome')
      expect(text).not.toContain('網址')
    }
  )

  it('只是關掉視窗：再按一次就會重新詢問', () => {
    expect(describeCameraDenial({...android, sitePermission: 'prompt'})).toContain('再按一次')
  })

  it('查不到權限狀態時當作被封鎖', () => {
    expect(describeCameraDenial({...android, sitePermission: null})).toContain('網址左邊的圖示')
  })

  it('iPhone 不提 Chrome', () => {
    const text = describeCameraDenial({...android, userAgent: IPHONE, sitePermission: 'denied'})
    expect(text).not.toContain('Chrome')
  })
})

describe('describeCameraWait', () => {
  it('只有 Android 會提到上方的通知', () => {
    expect(describeCameraWait(ANDROID)).toContain('繼續')
    expect(describeCameraWait(IPHONE)).toBe('正在開啟相機…')
  })
})
