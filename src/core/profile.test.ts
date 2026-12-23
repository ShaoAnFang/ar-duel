import {describe, expect, it} from 'vitest'
import {PROFILE} from '../config'
import {cleanName, isValidProfile} from './profile'

describe('cleanName', () => {
  it('去掉頭尾空白和看不見的字元', () => {
    expect(cleanName('  小明\u200b\n ')).toBe('小明')
  })

  it('限制長度，不會把表情符號切一半', () => {
    expect(cleanName('😀'.repeat(30))).toBe('😀'.repeat(PROFILE.maxNameLength))
  })

  it('全是空白時是空字串', () => {
    expect(cleanName(' \u200b ')).toBe('')
  })

  it('截斷後結尾剛好是空白時也會去掉，重複清理結果不變', () => {
    const once = cleanName(`${'a'.repeat(PROFILE.maxNameLength - 1)} b`)
    expect(once).toBe('a'.repeat(PROFILE.maxNameLength - 1))
    expect(cleanName(once)).toBe(once)
  })
})

describe('isValidProfile', () => {
  const valid = {name: '小明', weaponId: 'pistol', ready: false}

  it('接受正常資料', () => {
    expect(isValidProfile(valid)).toBe(true)
  })

  it.each([
    ['null', null],
    ['空名字', {...valid, name: ''}],
    ['名字太長', {...valid, name: 'a'.repeat(PROFILE.maxNameLength + 1)}],
    ['名字含換行', {...valid, name: 'a\nb'}],
    ['沒有這把槍', {...valid, weaponId: 'cannon'}],
    ['借用物件內建屬性名稱', {...valid, weaponId: 'toString'}],
    ['ready 不是布林', {...valid, ready: 1}]
  ])('拒絕%s', (_name, value) => {
    expect(isValidProfile(value)).toBe(false)
  })
})
