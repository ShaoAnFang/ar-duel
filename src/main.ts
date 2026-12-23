import './styles.css'
import {el} from './ui/dom'
import {createRangeScreen} from './ui/screens/rangeScreen'
import {createStartScreen} from './ui/screens/startScreen'
import {installTouchGuards} from './ui/touchGuards'
import {createWakeLock} from './ui/wakeLock'
import {CameraError, createCamera} from './vision/camera'
import {createPoseTracker, type PoseTracker} from './vision/poseTracker'

const query = new URLSearchParams(location.search)
const debug = query.get('debug') === '1'
const preferredDelegate = query.get('delegate') === 'cpu' ? 'CPU' : 'GPU'

const app = document.querySelector<HTMLElement>('#app')
if (!app) throw new Error('找不到 #app')

const video = el('video', 'video-layer')
// iPhone 沒有 playsinline 會跳出全螢幕播放器；屬性和 property 都設，舊版 Safari 才吃得到
video.playsInline = true
video.muted = true
video.autoplay = true
video.setAttribute('playsinline', '')
video.setAttribute('muted', '')

const camera = createCamera(video)
const wakeLock = createWakeLock()
/** 相機失敗重試時，不用重新下載模型 */
let tracker: PoseTracker | null = null

const startScreen = createStartScreen(() => void begin())

async function begin(): Promise<void> {
  try {
    startScreen.showProgress('正在開啟相機…')
    await camera.start()

    startScreen.showProgress('正在下載辨識模型…')
    tracker ??= await createPoseTracker({
      video,
      preferredDelegate,
      onProgress: megabytes =>
        startScreen.showProgress(`正在下載辨識模型…已收到 ${megabytes.toFixed(1)} MB（約 20 MB）`)
    })

    const range = createRangeScreen({video, camera, tracker, debug})
    app?.replaceChildren(range.root)
    range.start()
    wakeLock.acquire()
  } catch (err) {
    console.error(err)
    camera.stop()
    startScreen.showError(
      err instanceof CameraError ? err.message : '辨識模型載入失敗，請確認網路後再試一次。'
    )
  }
}

installTouchGuards()
app.replaceChildren(startScreen.root)
