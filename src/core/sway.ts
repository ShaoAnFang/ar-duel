import type {SwayConfig} from '../config'
import type {Point} from './types'

/** 手機繞自己三個軸的轉速（度/秒），軸的方向以直拿時為準 */
export type RotationRate = {x: number; y: number; z: number}

/**
 * 槍跟著手機轉動時的偏移，單位是螢幕高度的百分比。
 * 往右轉時槍會慢半拍留在左邊，停下來就滑回原位。
 */
export function stepSway(
  offset: Point,
  rate: RotationRate,
  screenAngle: number,
  elapsedMs: number,
  config: SwayConfig
): Point {
  const {percentPerDegreePerSecond, maxPercent, followMs} = config
  // 手機橫拿時，螢幕的右和上對應到手機的不同軸
  const radians = (screenAngle * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const pitch = rate.x * cos - rate.y * sin
  const yaw = rate.x * sin + rate.y * cos

  // 用時間常數計算，感測器頻率不同的手機看起來才會一樣
  const follow = 1 - Math.exp(-Math.max(0, elapsedMs) / followMs)
  const approach = (from: number, degreesPerSecond: number): number => {
    const target = clamp(degreesPerSecond * percentPerDegreePerSecond, maxPercent)
    return from + (target - from) * follow
  }
  return {x: approach(offset.x, yaw), y: approach(offset.y, pitch)}
}

const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value))
