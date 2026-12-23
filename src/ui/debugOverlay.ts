import {HIT} from '../config'
import {buildHitZones, type HitResult, type HitZones} from '../core/hitTest'
import type {BodyPart} from '../core/types'
import type {PoseTracker} from '../vision/poseTracker'
import {button, el} from './dom'

const COLORS = {
  head: '#ff4d6d',
  torso: '#ffb703',
  torsoEstimated: '#c77dff',
  limb: '#4cc9f0',
  joint: '#ffffff'
} as const

export type DebugOverlay = {
  /** 疊在影片上，要和影片使用相同的裁切方式 */
  canvas: HTMLCanvasElement
  panel: HTMLElement
  recordShot: (result: HitResult) => void
  start: () => void
  stop: () => void
}

export function createDebugOverlay(
  video: HTMLVideoElement,
  tracker: PoseTracker,
  /** 附加在面板最後的內容，例如連線延遲 */
  extraLines: () => string[] = () => []
): DebugOverlay {
  const canvas = el('canvas', 'video-layer debug-canvas')
  const stats = el('pre', 'debug-stats')
  const shots = el('pre', 'debug-stats')
  const panel = el(
    'div',
    'debug-panel',
    stats,
    shots,
    button('歸零', 'debug-reset', () => resetTally())
  )

  let frameId = 0
  let frames = 0
  let fps = 0
  let measuredSince = 0
  let tally: Record<BodyPart | 'outside' | 'stale' | 'no-pose', number>

  const resetTally = () => {
    tally = {head: 0, torso: 0, limb: 0, outside: 0, stale: 0, 'no-pose': 0}
    renderTally()
  }

  const renderTally = () => {
    shots.textContent = [
      `頭 ${tally.head}  軀幹 ${tally.torso}  四肢 ${tally.limb}`,
      `打偏 ${tally.outside}  過期 ${tally.stale}  沒偵測到人 ${tally['no-pose']}`
    ].join('\n')
  }

  const renderStats = () => {
    const {delegate, inferenceMs, inferencesPerSecond, latencyMs} = tracker.stats()
    stats.textContent = [
      `畫面 ${fps} FPS`,
      `推論 ${inferenceMs.toFixed(0)} ms × ${inferencesPerSecond}/秒（${delegate}）`,
      `骨架延遲 ${latencyMs === null ? '—' : `${latencyMs.toFixed(0)} ms`}`,
      `影片 ${video.videoWidth}×${video.videoHeight}`,
      ...extraLines()
    ].join('\n')
  }

  const drawPose = () => {
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
    }
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)

    const pose = tracker.latest()
    // 過期的骨架不畫，畫面上看得到的就是打得到的
    if (!pose || performance.now() - pose.updatedAtMs > HIT.maxPoseAgeMs) return
    drawZones(context, buildHitZones(pose.landmarks, canvas))
    context.fillStyle = COLORS.joint
    for (const landmark of pose.landmarks) {
      if (landmark.visibility < HIT.minVisibility) continue
      context.beginPath()
      context.arc(landmark.x * canvas.width, landmark.y * canvas.height, 4, 0, Math.PI * 2)
      context.fill()
    }
  }

  const tick = (now: number) => {
    frameId = requestAnimationFrame(tick)
    frames++
    if (now - measuredSince >= 500) {
      fps = Math.round((frames * 1000) / (now - measuredSince))
      frames = 0
      measuredSince = now
      renderStats()
    }
    drawPose()
  }

  resetTally()

  return {
    canvas,
    panel,
    recordShot: ({part, reason}) => {
      if (part) tally[part]++
      else if (reason !== 'hit') tally[reason]++
      renderTally()
    },
    start: () => {
      cancelAnimationFrame(frameId)
      frames = 0
      measuredSince = performance.now()
      frameId = requestAnimationFrame(tick)
    },
    stop: () => {
      cancelAnimationFrame(frameId)
      canvas.remove()
    }
  }
}

/** 由低到高的優先順序畫，重疊處看到的就是判定結果 */
function drawZones(context: CanvasRenderingContext2D, zones: HitZones): void {
  context.lineJoin = 'round'
  context.lineCap = 'round'

  context.strokeStyle = COLORS.limb
  for (const {from, to, radius} of zones.limbs) {
    context.lineWidth = radius * 2
    context.beginPath()
    context.moveTo(from.x, from.y)
    context.lineTo(to.x, to.y)
    context.stroke()
  }

  if (zones.torso) {
    const {corners, margin, estimated} = zones.torso
    context.fillStyle = context.strokeStyle = estimated ? COLORS.torsoEstimated : COLORS.torso
    context.lineWidth = margin * 2
    context.beginPath()
    corners.forEach(({x, y}, i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)))
    context.closePath()
    context.fill()
    context.stroke()
  }

  if (zones.head) {
    const {center, radius} = zones.head
    context.fillStyle = COLORS.head
    context.beginPath()
    context.arc(center.x, center.y, radius, 0, Math.PI * 2)
    context.fill()
  }
}
