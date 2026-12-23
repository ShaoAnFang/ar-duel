import './styles.css'
import {parseInvite, buildInviteUrl} from './core/invite'
import type {PlayerProfile} from './core/types'
import type {Transport} from './net/transport'
import {createGameAudio} from './ui/audio'
import {el} from './ui/dom'
import {createFullscreen} from './ui/fullscreen'
import {requestMotion} from './ui/motion'
import {createHomeScreen} from './ui/screens/homeScreen'
import {createPermissionScreen, type PermissionScreen} from './ui/screens/permissionScreen'
import {createRangeScreen} from './ui/screens/rangeScreen'
import {startRoomFlow} from './ui/roomFlow'
import {installIPhoneViewport} from './ui/iphoneViewport'
import {installTouchGuards} from './ui/touchGuards'
import {createWakeLock} from './ui/wakeLock'
import {CameraError, createCamera} from './vision/camera'
import {createModelLoader} from './vision/modelLoader'
import type {PoseTracker} from './vision/poseTracker'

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

// 影片固定在最底層，換畫面時不移動它；<video> 一旦離開 DOM 就會暫停播放
const view = el('div', 'view', video)
const stage = el('div', 'stage')
app.append(view, stage)

const camera = createCamera(video)
const wakeLock = createWakeLock()
const model = createModelLoader(video, preferredDelegate)
const audio = createGameAudio()
const fullscreen = createFullscreen()

const show = (screen: HTMLElement) => stage.replaceChildren(screen)

function showHome(): void {
  camera.stop()
  wakeLock.release()
  fullscreen.exit()
  history.replaceState(null, '', location.pathname + location.search)
  show(
    createHomeScreen({
      onCreateRoom: name => {
        audio.unlock()
        showPermission({kind: 'create', name})
      },
      onOpenRange: debug ? () => showPermission({kind: 'range'}) : null
    })
  )
}

type Destination =
  | {kind: 'create'; name: string}
  | {kind: 'join'; roomId: string}
  | {kind: 'range'}

function showPermission(destination: Destination): void {
  const screen = createPermissionScreen({
    title: destination.kind === 'join' ? '加入對戰' : '開始之前',
    confirmLabel: destination.kind === 'join' ? '允許相機並加入' : '允許使用相機',
    askName: destination.kind === 'join',
    onConfirm: name => void enter(destination, name, screen),
    onBack: showHome
  })
  show(screen.root)
}

async function enter(destination: Destination, name: string, screen: PermissionScreen): Promise<void> {
  // 音效、全螢幕和動作感測器都只能在點擊的當下啟用，所以要放在任何 await 之前
  audio.unlock()
  const motionAnswered = destination.kind === 'range' ? null : requestMotion()
  fullscreen.enter()
  try {
    // 兩個權限視窗依序出現，不要同時跳
    await motionAnswered
    // 一定要先開相機再連線：Safari 取得相機權限後才會提供區網位址
    screen.showProgress('正在開啟相機…')
    await camera.start()
    if (destination.kind === 'range') await enterRange(screen)
    else await enterLobby(destination, name, screen)
    wakeLock.acquire()
  } catch (err) {
    console.error(err)
    camera.stop()
    screen.showError(err instanceof CameraError ? err.message : '載入失敗，請確認網路後再試一次。')
  }
}

async function enterRange(screen: PermissionScreen): Promise<void> {
  const tracker = await waitForModel(megabytes =>
    screen.showProgress(`正在下載辨識模型…已收到 ${megabytes.toFixed(1)} MB（約 20 MB）`)
  )
  const range = createRangeScreen({video, view, camera, tracker, debug})
  show(range.root)
  range.start()
}

function waitForModel(onProgress: (megabytes: number) => void): Promise<PoseTracker> {
  return new Promise((resolve, reject) => {
    const check = () => {
      const state = model.state()
      if (state.status === 'loading') return onProgress(state.megabytes)
      stop()
      if (state.status === 'ready') resolve(state.tracker)
      else reject(new Error('辨識模型載入失敗'))
    }
    const stop = model.onChange(check)
    model.load()
    check()
  })
}

async function enterLobby(
  destination: Extract<Destination, {kind: 'create' | 'join'}>,
  name: string,
  screen: PermissionScreen
): Promise<void> {
  screen.showProgress('正在準備連線…')
  const {createRoom, joinInvitedRoom} = await import('./net/trysteroTransport')
  const profile: PlayerProfile = {
    name: destination.kind === 'create' ? destination.name : name,
    weaponId: 'pistol',
    ready: false
  }
  const transport: Transport =
    destination.kind === 'create'
      ? await createRoom(profile)
      : await joinInvitedRoom(destination.roomId, profile)

  // 房主重新整理時，靠網址上的房間 ID 回到同一間
  history.replaceState(null, '', buildInviteUrl(location.href, transport.roomId))
  startRoomFlow({transport, profile, video, view, camera, model, audio, debug, show, onExit: showHome})
}

installTouchGuards()
installIPhoneViewport()
// 頁面開著時又點了另一個邀請連結，只會改變 # 後面，不會重新載入
addEventListener('hashchange', () => location.reload())

const invitedRoomId = parseInvite(location.hash)
if (invitedRoomId) showPermission({kind: 'join', roomId: invitedRoomId})
else showHome()
