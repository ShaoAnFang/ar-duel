import {PROFILE, WEAPONS, type WeaponId} from '../config'
import type {PlayerProfile} from './types'

/** 去掉頭尾空白與控制字元，並限制長度（以字為單位，不會把表情符號切一半） */
export function cleanName(input: string): string {
  const visible = input.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim()
  return [...visible].slice(0, PROFILE.maxNameLength).join('').trim()
}

export const isWeaponId = (value: unknown): value is WeaponId =>
  typeof value === 'string' && Object.hasOwn(WEAPONS, value)

/** 對手傳來的資料不可信，使用前一律檢查 */
export function isValidProfile(value: unknown): value is PlayerProfile {
  if (typeof value !== 'object' || value === null) return false
  const {name, weaponId, ready} = value as Record<string, unknown>
  return (
    typeof name === 'string' &&
    name !== '' &&
    cleanName(name) === name &&
    isWeaponId(weaponId) &&
    typeof ready === 'boolean'
  )
}
