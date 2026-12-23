import {describe, expect, it} from 'vitest'
import {detectInAppBrowser} from './inAppBrowser'
import {buildInviteUrl, hostIdOf, parseInvite, parseInviteText} from './invite'

const HOST = '9fX2kLm8pQr7vBn3wZy4xT'
const ROOM = `AbCdEfGh23456789~${HOST}`

describe('邀請網址', () => {
  it('產生後可以解析回同一個房間', () => {
    const url = buildInviteUrl('https://example.com/ar/?debug=1', ROOM)
    expect(url).toBe(`https://example.com/ar/?debug=1#room=${ROOM}`)
    expect(parseInvite(new URL(url).hash)).toBe(ROOM)
  })

  it('蓋掉網址上原本的房間', () => {
    const url = buildInviteUrl('https://example.com/#room=old', ROOM)
    expect(parseInvite(new URL(url).hash)).toBe(ROOM)
  })

  it('部分 App 會把 ~ 編碼，仍然可以解析', () => {
    expect(parseInvite(`#room=${ROOM.replace('~', '%7E')}`)).toBe(ROOM)
  })

  it.each([['空的', ''], ['沒有房主', '#room=AbCdEfGh23456789'], ['亂填', '#room=<script>']])(
    '%s不算邀請',
    (_name, hash) => {
      expect(parseInvite(hash)).toBeNull()
    }
  )

  it('從 QR Code 的文字取出房間', () => {
    expect(parseInviteText(buildInviteUrl('https://example.com/ar/?debug=1', ROOM))).toBe(ROOM)
  })

  it.each([
    ['其他網址', 'https://example.com/#top'],
    ['沒有 # 的網址', `https://example.com/?room=${ROOM}`],
    ['純文字', 'WIFI:S:home;T:WPA;P:12345678;;'],
    ['空白', '']
  ])('掃到%s不算邀請', (_name, text) => {
    expect(parseInviteText(text)).toBeNull()
  })

  it('從房間 ID 取出房主', () => {
    expect(hostIdOf(ROOM)).toBe(HOST)
  })
})

describe('內建瀏覽器', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'

  it.each([
    [`${iphone} Mobile/15E148 Safari Line/14.10.0`, 'LINE'],
    [`${iphone} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]`, 'Facebook'],
    [`${iphone} Mobile/15E148 Instagram 350.0`, 'Instagram'],
    [`${iphone} Version/18.0 Mobile/15E148 Safari/604.1`, null],
    ['Mozilla/5.0 (Linux; Android 15) Chrome/130.0 Mobile Safari/537.36', null]
  ])('%s', (userAgent, expected) => {
    expect(detectInAppBrowser(userAgent)).toBe(expected)
  })
})
