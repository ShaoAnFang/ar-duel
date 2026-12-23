import type {Delegate, PoseTracker} from './poseTracker'

export type ModelState =
  | {status: 'loading'; megabytes: number}
  | {status: 'ready'; tracker: PoseTracker}
  | {status: 'failed'}

export type ModelLoader = {
  state: () => ModelState
  /** 開始下載；已經在下載或下載完成就不會重來 */
  load: () => void
  /** 狀態改變時通知；回傳取消函式 */
  onChange: (handler: (state: ModelState) => void) => () => void
}

/** 辨識模型約 20 MB，進大廳就先在背景下載，整個頁面只載入一次 */
export function createModelLoader(video: HTMLVideoElement, preferredDelegate: Delegate): ModelLoader {
  let state: ModelState = {status: 'loading', megabytes: 0}
  let started = false
  const handlers = new Set<(state: ModelState) => void>()

  const update = (next: ModelState) => {
    state = next
    handlers.forEach(handler => handler(next))
  }

  const run = async () => {
    try {
      const {createPoseTracker} = await import('./poseTracker')
      const tracker = await createPoseTracker({
        video,
        preferredDelegate,
        onProgress: megabytes => update({status: 'loading', megabytes})
      })
      update({status: 'ready', tracker})
    } catch (err) {
      console.error('辨識模型載入失敗', err)
      started = false
      update({status: 'failed'})
    }
  }

  return {
    state: () => state,
    load: () => {
      if (started) return
      started = true
      update({status: 'loading', megabytes: 0})
      void run()
    },
    onChange: handler => {
      handlers.add(handler)
      return () => handlers.delete(handler)
    }
  }
}
