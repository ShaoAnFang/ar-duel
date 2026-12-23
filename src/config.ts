/** 所有可調數值集中在這裡。 */

export const CAMERA = {
  idealWidth: 1280,
  idealHeight: 720
} as const

export const POSE = {
  /** 每秒最多推論幾次 */
  maxInferencesPerSecond: 20,
  numPoses: 1
} as const

/**
 * 命中範圍。長度一律以「身體單位」的倍數表示：
 * 身體單位 = 估計的正面肩寬（像素），會隨對方遠近自動縮放。
 */
export const HIT = {
  /** 關節可見度低於這個值就不使用 */
  minVisibility: 0.5,
  /** 骨架超過這個時間沒更新，就當作沒命中 */
  maxPoseAgeMs: 200,

  headRadius: 0.36,
  /** 軀幹四邊形往外擴的距離 */
  torsoMargin: 0.18,
  armRadius: 0.15,
  legRadius: 0.22,

  /** 髖部看不見時的推估：軀幹長度，以及髖寬占肩寬的比例 */
  estimatedTorsoLength: 1.4,
  estimatedHipWidthRatio: 0.65,

  /**
   * 從各種身體尺寸換算身體單位的倍率，取最大值。
   * 側身時肩寬會縮短，所以不能只看肩寬。
   */
  unitFrom: {
    shoulders: 1,
    ears: 2.2,
    noseToEar: 2.8,
    torsoLength: 0.7,
    /** 只看得到腿時才使用 */
    thigh: 0.85,
    shin: 0.85
  }
} as const

export type HitConfig = typeof HIT
