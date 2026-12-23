import type {BodyPart, ReloadMsg, ShotMsg} from './types'

const PARTS: readonly unknown[] = ['head', 'torso', 'limb'] satisfies BodyPart[]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isShortText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 64

/** 對手傳來的資料不可信，交給裁判前先檢查格式 */
export const isValidShot = (value: unknown): value is ShotMsg =>
  isRecord(value) &&
  isShortText(value.shotId) &&
  Number.isInteger(value.round) &&
  (value.targetId === null || isShortText(value.targetId)) &&
  (value.part === null || PARTS.includes(value.part))

export const isValidReload = (value: unknown): value is ReloadMsg =>
  isRecord(value) && Number.isInteger(value.round)
