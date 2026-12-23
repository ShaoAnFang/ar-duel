import {describe, expect, it} from 'vitest'
import {FEEL} from '../config'
import {stepSway, type RotationRate} from './sway'
import type {Point} from './types'

const config = FEEL.sway
const still: RotationRate = {x: 0, y: 0, z: 0}
const center: Point = {x: 0, y: 0}

/** 用固定轉速轉一段時間 */
function turn(rate: Partial<RotationRate>, angle: number, ms = 1000, step = 16, from = center): Point {
  let offset = from
  for (let t = 0; t < ms; t += step) offset = stepSway(offset, {...still, ...rate}, angle, step, config)
  return offset
}

describe('stepSway', () => {
  it('手機不動時槍留在原位', () => {
    expect(turn({}, 90)).toEqual(center)
  })

  // 右手定則：正的轉速是從軸的尖端看過去逆時針
  it('直拿往右轉，槍偏左；抬頭，槍偏下', () => {
    expect(turn({y: -40}, 0).x).toBeLessThan(-1)
    expect(turn({x: 40}, 0).y).toBeGreaterThan(1)
  })

  it('橫拿（頂端朝左，90 度）時改用另一個軸', () => {
    // 這時螢幕的上方是手機的 +x，右方是手機的 -y
    const right = turn({x: -40}, 90)
    expect(right.x).toBeLessThan(-1)
    expect(right.y).toBeCloseTo(0)
    const up = turn({y: -40}, 90)
    expect(up.y).toBeGreaterThan(1)
    expect(up.x).toBeCloseTo(0)
  })

  it('反方向橫拿（270 度）時方向仍然正確', () => {
    expect(turn({x: 40}, 270).x).toBeLessThan(-1)
    expect(turn({y: 40}, 270).y).toBeGreaterThan(1)
  })

  it('轉得再快也不會超過上限', () => {
    expect(turn({x: -5000}, 90).x).toBeCloseTo(-config.maxPercent)
  })

  it('停下來後滑回原位', () => {
    const moved = turn({x: -40}, 90)
    expect(turn({}, 90, 1000, 16, moved).x).toBeCloseTo(0, 2)
  })

  it('感測器頻率不同，結果相同', () => {
    const at60 = turn({x: -40}, 90, 96, 16)
    const at30 = turn({x: -40}, 90, 96, 32)
    expect(at60.x).toBeCloseTo(at30.x)
  })
})
