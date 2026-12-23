import {hitTest, type HitReason, type HitResult} from '../../core/hitTest'
import type {BodyPart} from '../../core/types'
import type {Camera} from '../../vision/camera'
import type {PoseTracker} from '../../vision/poseTracker'
import {createDebugOverlay} from '../debugOverlay'
import {button, el} from '../dom'

const PART_LABEL: Record<BodyPart, string> = {head: '頭部', torso: '軀幹', limb: '四肢'}
const MISS_LABEL: Record<Exclude<HitReason, 'hit'>, string> = {
  outside: '沒命中',
  stale: '沒命中（骨架過期）',
  'no-pose': '沒命中（沒偵測到人）'
}

export type RangeScreenOptions = {
  video: HTMLVideoElement
  camera: Camera
  tracker: PoseTracker
  debug: boolean
}

/** 單機命中測試畫面：對準、開火、顯示打中的部位 */
export function createRangeScreen(options: RangeScreenOptions): {root: HTMLElement; start: () => void} {
  const {video, camera, tracker, debug} = options

  const overlay = debug ? createDebugOverlay(video, tracker) : null
  const crosshair = el('div', 'crosshair')
  const result = el('div', 'shot-result')
  result.setAttribute('role', 'status')

  const interruptedText = el('p', '', '相機已中斷')
  const interrupted = el(
    'div',
    'cover',
    interruptedText,
    button('重新啟動相機', 'primary-button', () => void restartCamera())
  )
  interrupted.hidden = true

  const fire = el('button', 'fire-button', '開火')
  fire.type = 'button'
  // click 在手機上要等放開手指才觸發，開火要按下就反應
  fire.addEventListener('pointerdown', event => {
    event.preventDefault()
    shoot()
  })

  const root = el('main', 'range-screen', el('div', 'view', video, ...(overlay ? [overlay.canvas] : [])))
  root.append(crosshair, result, fire)
  if (overlay) root.append(overlay.panel)
  root.append(interrupted, el('div', 'cover rotate-hint', el('p', '', '請把手機轉橫')))

  const shoot = () => {
    const shot = hitTest({
      pose: tracker.latest(),
      video: {width: video.videoWidth, height: video.videoHeight},
      nowMs: performance.now()
    })
    showResult(shot)
    overlay?.recordShot(shot)
  }

  const showResult = ({part, reason}: HitResult) => {
    result.textContent = part ? PART_LABEL[part] : reason === 'hit' ? '' : MISS_LABEL[reason]
    for (const element of [crosshair, result]) {
      element.dataset.part = part ?? 'miss'
      // 重新觸發動畫：連續開火時每一槍都要有反應
      element.getAnimations().forEach(animation => animation.cancel())
    }
    crosshair.animate([{scale: 1.35}, {scale: 1}], {duration: 140, easing: 'ease-out'})
    result.animate([{opacity: 1}, {opacity: 1, offset: 0.7}, {opacity: 0}], {
      duration: 1200,
      fill: 'forwards'
    })
  }

  const showInterrupted = (message: string) => {
    tracker.stop()
    interruptedText.textContent = message
    interrupted.hidden = false
  }

  const restartCamera = async () => {
    try {
      await camera.start()
      interrupted.hidden = true
      tracker.start()
    } catch (err) {
      showInterrupted(err instanceof Error ? err.message : String(err))
    }
  }

  camera.onInterrupted(() => showInterrupted('相機已中斷'))

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      tracker.stop()
      return
    }
    if (!interrupted.hidden) return
    // 回到前景時系統通常會自己恢復相機，等一下再判斷要不要重開
    setTimeout(() => {
      if (document.visibilityState !== 'visible' || !interrupted.hidden) return
      if (camera.isLive()) tracker.start()
      else void restartCamera()
    }, 600)
  })

  return {
    root,
    start: () => {
      tracker.start()
      overlay?.start()
    }
  }
}
