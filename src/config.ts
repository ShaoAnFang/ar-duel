/** 所有可調數值集中在這裡。 */
import type {BodyPart} from './core/types'

export const CAMERA = {
  idealWidth: 1280,
  idealHeight: 720,
  /** 超過這個時間還沒有畫面，就提示使用者去允許權限 */
  slowStartMs: 1500,
  /** 權限在這個時間內就被拒絕，代表根本沒有跳出視窗讓人回答 */
  fastestAnswerMs: 500
} as const

export const SCAN = {
  /** 每隔多久掃描一次 QR Code */
  intervalMs: 120,
  /** 輪流使用的放大倍率 */
  scales: [1, 1.5, 2]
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

export const NET = {
  /** 公共中繼站是所有 App 共用的，名稱要夠獨特才不會連到別人的房間 */
  appId: 'ar-duel-7f3c1e9b',
  /** 改這個數字就能放寬人數上限 */
  maxPlayers: 2,
  roomCodeLength: 16,

  heartbeatIntervalMs: 1000,
  /** 這麼久沒收到心跳就當作對方離線。trystero 自己要 5 秒以上才會通知 */
  offlineAfterMs: 3000,
  /** 加入者找不到房主多久後，顯示排除問題的提示 */
  searchTimeoutMs: 20_000,

  /** trystero 會默默丟掉時間快 10 秒以上的資料，在那之前先提醒使用者 */
  maxClockSkewMs: 8000,
  /** 連續幾次心跳都超過才算，避免把剛從背景回來的舊訊息當成時間錯誤 */
  clockSkewStreak: 3
} as const

export const PROFILE = {
  maxNameLength: 12
} as const

export const WEAPONS = {
  pistol: {
    name: '手槍',
    magazine: 17,
    damage: {head: 125, torso: 50, limb: 30},
    fireIntervalMs: 200,
    reloadMs: 1600,
    automatic: false
  },
  rifle: {
    name: '步槍',
    magazine: 30,
    damage: {head: 90, torso: 35, limb: 20},
    fireIntervalMs: 110,
    reloadMs: 2400,
    automatic: true
  }
} as const

export type WeaponId = keyof typeof WEAPONS

export const MATCH = {
  maxHp: 500,
  roundMs: 90_000,
  winsNeeded: 3,
  countdownMs: 5000,
  /** 回合之間的休息，結束後直接開始下一回合 */
  roundBreakMs: 5000,

  /** 有人死亡後等這麼久才結束回合。死者在這段時間送到的致命一槍仍然算數，該回合平手 */
  tradeWindowMs: 150,
  /** 射擊間隔最短可以是武器規格的幾倍，容許網路造成的誤差 */
  minFireIntervalRatio: 0.8,

  /** 對手離線後等待重連的時間，逾時就結束比賽 */
  reconnectMs: 10_000,
  /** 重連後的倒數，讓雙方有時間重新瞄準 */
  resumeCountdownMs: 3000,

  hostTickMs: 50,
  /** 沒有變化時也定期廣播，讓各手機校正剩餘時間 */
  syncIntervalMs: 1000,
  /** 剛開過槍的這段時間內，房主的彈藥數可能還沒算到最新一槍，先相信本機的數字 */
  ammoSettleMs: 400,
  /** 按下換彈後這麼久房主都沒有回應，就讓玩家可以再按一次 */
  reloadConfirmMs: 1000
} as const

/** 只影響畫面和聲音，不影響判定 */
export const FEEL = {
  /** 按住瞄準時的放大倍率。相機畫面是用放大的，倍率越高越模糊 */
  aimZoom: {pistol: 2, rifle: 2.5} satisfies Record<WeaponId, number>,

  /**
   * 受傷紅框至少亮這麼久才開始淡出。連續受傷時會一直亮著而不是閃爍，
   * 所以最多每 350 ms 才會明暗一次，低於每秒 3 次的安全上限。
   */
  hurtHoldMs: 350,
  shakePx: 7,
  shakeMs: 220,
  /**
   * 被打中時手機震動多久，越痛越久。太短的話馬達還沒轉起來，感覺不到；
   * 身體和四肢要比步槍的射擊間隔短，連續中彈時才分得出每一槍。
   */
  vibrateMs: {limb: 50, torso: 75, head: 150, killed: 400} satisfies Record<BodyPart | 'killed', number>,

  sway: {
    /** 手機每秒轉一度，槍偏移多少（螢幕高度的百分比） */
    percentPerDegreePerSecond: 0.05,
    maxPercent: 5,
    /** 跟上手機轉動的速度，越大越遲鈍 */
    followMs: 110
  }
} as const

export type SwayConfig = typeof FEEL.sway

export const AUDIO = {
  /** 0 到 1 */
  volume: 0.8,
  /** 倒數剩幾秒開始嗶聲 */
  countdownFromSeconds: 3
} as const
