import {buildInviteUrl} from '../core/invite'
import type {PlayerProfile} from '../core/types'
import {createClientSession} from '../game/clientSession'
import {createHostSession} from '../game/hostSession'
import {matchCues} from '../game/matchCues'
import {remoteLink} from '../game/matchLink'
import {createRoomSession} from '../game/roomSession'
import type {Transport} from '../net/transport'
import type {Camera} from '../vision/camera'
import type {ModelLoader} from '../vision/modelLoader'
import type {GameAudio} from './audio'
import type {Fullscreen} from './fullscreen'
import {createBattleScreen} from './screens/battleScreen'
import {createLobbyScreen} from './screens/lobbyScreen'
import {createResultScreen} from './screens/resultScreen'
import {preloadWeaponImages} from './weaponArt'

export type RoomFlowOptions = {
  transport: Transport
  profile: PlayerProfile
  video: HTMLVideoElement
  view: HTMLElement
  camera: Camera
  model: ModelLoader
  audio: GameAudio
  debug: boolean
  fullscreen: Fullscreen
  show: (screen: HTMLElement) => void
  onExit: () => void
}

type ScreenName = 'lobby' | 'battle' | 'result'

/** 進房之後的畫面切換：大廳 → 對戰 → 結算，全部由房主的比賽狀態決定 */
export function startRoomFlow(options: RoomFlowOptions): void {
  const {transport, profile, video, view, camera, model, audio, debug, fullscreen, show, onExit} = options

  const room = createRoomSession({transport, profile})
  const host =
    transport.selfId === transport.hostId ? createHostSession({transport, room}) : null
  const client = createClientSession({link: host?.link ?? remoteLink(transport), room})
  const inspect = debug ? transport.inspect : null

  let current: {name: ScreenName; dispose: () => void} | null = null
  /** 看完結算按了「回大廳」，直到下一場開始前都留在大廳 */
  let resultDismissed = false

  const leave = () => {
    document.removeEventListener('visibilitychange', handleVisibility)
    current?.dispose()
    clearInterval(cueTimer)
    stopCues()
    stopClient()
    stopModel()
    client.dispose()
    host?.dispose()
    room.leave().catch(err => console.warn('離開房間時發生問題', err))
    onExit()
  }

  const pickScreen = (): ScreenName => {
    const {match, me} = client.view()
    if (match.phase === 'lobby' || !me) return 'lobby'
    if (match.phase === 'matchEnd') return resultDismissed ? 'lobby' : 'result'
    // 比賽中重新整理的人要等模型載入完才能上場
    return model.state().status === 'ready' ? 'battle' : 'lobby'
  }

  const createScreen = (name: ScreenName): {root: HTMLElement; dispose: () => void} => {
    const loaded = model.state()
    if (name === 'battle' && loaded.status === 'ready') {
      return createBattleScreen({
        video,
        view,
        camera,
        tracker: loaded.tracker,
        room,
        client,
        audio,
        host,
        inspect,
        onLeave: leave
      })
    }
    if (name === 'result') {
      return createResultScreen({
        room,
        client,
        onLobby: () => {
          resultDismissed = true
          update()
        },
        onLeave: leave
      })
    }
    return createLobbyScreen({
      session: room,
      inviteUrl: buildInviteUrl(location.href, transport.roomId),
      camera,
      model,
      fullscreen,
      inspect,
      onLeave: leave
    })
  }

  const update = () => {
    const {phase} = client.view().match
    if (phase !== 'matchEnd') resultDismissed = false
    const name = pickScreen()
    if (current?.name === name) return
    // 先收掉舊畫面再建新的，兩個畫面才不會搶相機事件
    current?.dispose()
    const {root, dispose} = createScreen(name)
    current = {name, dispose}
    show(root)
  }

  // 手機切到背景後網頁很快就會被凍結，房主要在那之前先把暫停送出去
  const handleVisibility = () => host?.setHidden(document.visibilityState === 'hidden')
  document.addEventListener('visibilitychange', handleVisibility)

  model.load()
  preloadWeaponImages()
  const stopModel = model.onChange(update)
  const stopClient = client.onChange(update)

  // 提示音放在這裡而不是對戰畫面：比賽結束的那一刻，對戰畫面已經被換掉了
  let lastView = client.view()
  const playCues = () => {
    const current = client.view()
    matchCues(lastView, current, transport.selfId).forEach(audio.play)
    lastView = current
  }
  const stopCues = client.onChange(playCues)
  // 倒數的秒數改變時不會有通知
  const cueTimer = setInterval(playCues, 100)
}
