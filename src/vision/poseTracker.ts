import {FilesetResolver, PoseLandmarker, type WasmFileset} from '@mediapipe/tasks-vision'
import {HIT, POSE} from '../config'
import type {PoseFrame} from '../core/types'
import {clearBinaryCache, loadBinary} from './loadBinary'

export type Delegate = 'GPU' | 'CPU'

export type PoseStats = {
  delegate: Delegate
  /** 最近一次推論花的時間 */
  inferenceMs: number
  /** 最近一秒實際推論幾次 */
  inferencesPerSecond: number
  /** 目前這份骨架對應的影格，距離現在多久 */
  latencyMs: number | null
}

export type PoseTracker = {
  /** 最近一次成功偵測到人的骨架；是否過期由 hitTest 判斷 */
  latest: () => PoseFrame | null
  stats: () => PoseStats
  start: () => void
  stop: () => void
}

export type PoseTrackerOptions = {
  video: HTMLVideoElement
  /** 指定 CPU 時不嘗試 GPU，方便在同一支手機比較 */
  preferredDelegate: Delegate
  /** 已下載的 MB 數 */
  onProgress: (receivedMegabytes: number) => void
}

const ASSET_BASE = import.meta.env.BASE_URL

export async function createPoseTracker(options: PoseTrackerOptions): Promise<PoseTracker> {
  const {video, preferredDelegate, onProgress} = options
  const {landmarker, delegate} = await loadLandmarker(preferredDelegate, onProgress)

  const minIntervalMs = 1000 / POSE.maxInferencesPerSecond
  let running = false
  let cancelNextFrame: () => void = () => {}
  let latest: PoseFrame | null = null
  let latestFrameAt = 0
  let lastStartedAt = -Infinity
  let lastTimestamp = 0
  let inferenceMs = 0
  let recentRuns: number[] = []

  const detect = () => {
    const startedAt = performance.now()
    // 影格間隔會抖動，留一點餘裕，否則 30 fps 的相機會從 15 次/秒掉到 10 次/秒
    if (startedAt - lastStartedAt < minIntervalMs - 4) return
    if (video.videoWidth === 0 || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
    lastStartedAt = startedAt

    // MediaPipe 要求時間戳嚴格遞增
    lastTimestamp = Math.max(lastTimestamp + 1, Math.round(startedAt))
    const landmarks = landmarker.detectForVideo(video, lastTimestamp).landmarks[0]

    const finishedAt = performance.now()
    inferenceMs = finishedAt - startedAt
    recentRuns.push(finishedAt)
    // 偶爾漏偵測一格時先保留上一份骨架，避免判定閃爍
    if (landmarks) {
      latest = {landmarks, updatedAtMs: finishedAt}
      latestFrameAt = startedAt
    } else if (latest && finishedAt - latest.updatedAtMs > HIT.maxPoseAgeMs) {
      // 清掉後 hitTest 會回報「沒偵測到人」，才分得出是人不見了，還是推論太慢
      latest = null
    }
  }

  const loop = () => {
    if (!running) return
    cancelNextFrame = onNextVideoFrame(video, () => {
      if (!running) return
      try {
        detect()
      } catch (err) {
        // 單一影格失敗（例如相機正在重啟）不該讓偵測永久停掉
        console.error('骨架偵測失敗', err)
      }
      loop()
    })
  }

  return {
    latest: () => latest,
    stats: () => {
      const now = performance.now()
      recentRuns = recentRuns.filter(at => at > now - 1000)
      return {
        delegate,
        inferenceMs,
        inferencesPerSecond: recentRuns.length,
        latencyMs: latest ? now - latestFrameAt : null
      }
    },
    start: () => {
      if (running) return
      running = true
      loop()
    },
    stop: () => {
      running = false
      cancelNextFrame()
      latest = null
    }
  }
}

/** 等下一個新影格；回傳取消函式 */
function onNextVideoFrame(video: HTMLVideoElement, callback: () => void): () => void {
  if ('requestVideoFrameCallback' in video) {
    const id = video.requestVideoFrameCallback(callback)
    return () => video.cancelVideoFrameCallback(id)
  }

  // 舊瀏覽器：每次畫面更新時看影片時間有沒有前進
  const element: HTMLVideoElement = video
  const before = element.currentTime
  let id = requestAnimationFrame(function check() {
    if (element.currentTime !== before) callback()
    else id = requestAnimationFrame(check)
  })
  return () => cancelAnimationFrame(id)
}

async function loadLandmarker(
  preferred: Delegate,
  onProgress: (receivedMegabytes: number) => void
): Promise<{landmarker: PoseLandmarker; delegate: Delegate}> {
  const fileset = await FilesetResolver.forVisionTasks(`${ASSET_BASE}mediapipe/wasm`)

  // 自己下載才能顯示進度，MediaPipe 內建的載入方式不會回報
  const received = {wasm: 0, model: 0}
  const track = (key: keyof typeof received) => (bytes: number) => {
    received[key] = bytes
    onProgress((received.wasm + received.model) / 1e6)
  }
  const [wasm, model] = await Promise.all([
    loadBinary(fileset.wasmBinaryPath, track('wasm')),
    loadBinary(`${ASSET_BASE}models/pose_landmarker_lite.task`, track('model'))
  ])

  const wasmUrl = URL.createObjectURL(new Blob([wasm], {type: 'application/wasm'}))
  const localFileset: WasmFileset = {...fileset, wasmBinaryPath: wasmUrl}
  const create = (delegate: Delegate) =>
    PoseLandmarker.createFromOptions(localFileset, {
      // MediaPipe 可能會接管這塊記憶體，給副本才能在 GPU 失敗後再用一次
      baseOptions: {modelAssetBuffer: model.slice(), delegate},
      runningMode: 'VIDEO',
      numPoses: POSE.numPoses
    })

  try {
    if (preferred === 'GPU') {
      try {
        return {landmarker: await create('GPU'), delegate: 'GPU'}
      } catch (err) {
        console.warn('GPU 初始化失敗，改用 CPU', err)
      }
    }
    return {landmarker: await create('CPU'), delegate: 'CPU'}
  } catch (err) {
    await clearBinaryCache()
    throw err
  } finally {
    URL.revokeObjectURL(wasmUrl)
  }
}
