import {parseInviteText} from '../../core/invite'
import type {Camera} from '../../vision/camera'
import {watchCamera} from '../../vision/cameraWatch'
import {createQrScanner} from '../../vision/qrScanner'
import {createCameraLostCover} from '../cameraLost'
import {button, el} from '../dom'

export type ScanScreen = {
  root: HTMLElement
  start: () => void
  showProgress: (text: string) => void
  /** 顯示錯誤，並讓使用者重新啟動相機再掃一次 */
  showError: (text: string) => void
}

export type ScanScreenOptions = {
  video: HTMLVideoElement
  camera: Camera
  /** 掃到邀請後會先停止掃描，只會呼叫一次 */
  onFound: (roomId: string) => void
  onBack: () => void
}

/** 掃描房主大廳裡的 QR Code。相機要先開好 */
export async function createScanScreen(options: ScanScreenOptions): Promise<ScanScreen> {
  const {video, camera, onFound, onBack} = options

  const status = el('p', 'status')
  status.setAttribute('role', 'status')
  const showStatus = (text: string, isError: boolean) => {
    status.textContent = text
    status.classList.toggle('error', isError)
  }

  const scanner = await createQrScanner(video, text => {
    const roomId = parseInviteText(text)
    if (!roomId) {
      showStatus('這不是 AR 對戰的邀請，請掃描房主大廳裡的 QR Code', true)
      return
    }
    stop()
    onFound(roomId)
  })

  let stopWatching = () => {}
  const stop = () => {
    scanner.stop()
    stopWatching()
  }
  const start = () => {
    stop()
    showStatus('把房主畫面上的 QR Code 放進框裡', false)
    scanner.start()
    stopWatching = watchCamera(camera, {
      onHidden: scanner.stop,
      onResumed: () => {
        lost.hide()
        scanner.start()
      },
      onLost: message => {
        scanner.stop()
        lost.show(message)
      }
    })
  }
  const lost = createCameraLostCover(camera, start)

  const root = el(
    'main',
    'scan-screen',
    el('div', 'scan-frame'),
    status,
    lost.root,
    // 放在最後面，相機中斷的提示才不會蓋住它
    button('回首頁', 'secondary-button scan-back', () => {
      stop()
      onBack()
    })
  )

  return {
    root,
    start,
    showProgress: text => showStatus(text, false),
    showError: lost.show
  }
}
