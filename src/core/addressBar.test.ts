import {describe, expect, it} from 'vitest'
import {isAddressBarVisible, isIPhoneSafari} from './addressBar'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'

describe('isIPhoneSafari', () => {
  it.each([
    ['Safari', `${IPHONE} Version/27.0 Mobile/15E148 Safari/604.1`, true],
    ['iPhone 版 Chrome', `${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, false],
    ['LINE', `${IPHONE} Mobile/15E148 Safari Line/15.0.0`, false],
    ['其他 App 的內建瀏覽器', `${IPHONE} Mobile/15E148`, false],
    [
      'Android Chrome',
      'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
      false
    ],
    [
      'Mac 的 Safari',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15',
      false
    ]
  ])('%s', (_name, userAgent, expected) => {
    expect(isIPhoneSafari(userAgent)).toBe(expected)
  })
})

// 數字是在 iPhone 17e 模擬器（iOS 27.0）的 Safari 量到的
describe('isAddressBarVisible', () => {
  const screen = {screenWidth: 390, screenHeight: 844}

  it('橫拿時網址列還在', () => {
    expect(isAddressBarVisible({innerWidth: 844, innerHeight: 326, ...screen})).toBe(true)
  })

  it('開了多個分頁，還多一排分頁列', () => {
    expect(isAddressBarVisible({innerWidth: 844, innerHeight: 280, ...screen})).toBe(true)
  })

  it('已經收起', () => {
    expect(isAddressBarVisible({innerWidth: 844, innerHeight: 390, ...screen})).toBe(false)
  })

  it('直拿時不處理', () => {
    expect(isAddressBarVisible({innerWidth: 390, innerHeight: 700, ...screen})).toBe(false)
  })
})
