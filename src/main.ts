import './styles.css'
import {CAMERA} from './config'
import {describeCameraWait} from './core/cameraHelp'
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
import {createScanScreen} from './ui/screens/scanScreen'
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
      onJoinRoom: name => {
        audio.unlock()
        showPermission({kind: 'scan', name})
      },
      onOpenRange: debug ? () => showPermission({kind: 'range'}) : null
    })
  )
}

type Destination =
  | {kind: 'create'; name: string}
  /** 從邀請連結進來 */
  | {kind: 'join'; roomId: string}
  /** 用這個網頁掃描房主的 QR Code */
  | {kind: 'scan'; name: string}
  | {kind: 'range'}

/** 進入大廳或測試畫面之前的畫面，用來顯示進度和錯誤 */
type EntryScreen = Pick<PermissionScreen, 'root' | 'showProgress' | 'showError'>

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
  // 音效和動作感測器都只能在點擊的當下啟用，所以要放在任何 await 之前
  audio.unlock()
  const motionAnswered = destination.kind === 'range' ? null : requestMotion()
  await attempt(screen, async () => {
    // 兩個權限視窗依序出現，不要同時跳
    await motionAnswered
    // 一定要先開相機再連線：Safari 取得相機權限後才會提供區網位址
    screen.showProgress('正在開啟相機…')
    await startCamera(screen)
    if (isAbandoned(screen)) return
    if (destination.kind === 'scan') return enterScan(destination.name, screen)
    beginPlay()
    if (destination.kind === 'range') await enterRange(screen)
    else await enterLobby(destination, name, screen)
  })
}

/** 有相機畫面後才能呼叫：權限視窗、通知和網址列都要看得到，使用者才有辦法允許相機 */
function beginPlay(): void {
  fullscreen.enter()
  wakeLock.acquire()
}

async function attempt(screen: EntryScreen, task: () => Promise<void>): Promise<void> {
  try {
    await task()
  } catch (err) {
    console.error(err)
    if (isAbandoned(screen)) return
    camera.stop()
    wakeLock.release()
    fullscreen.exit()
    screen.showError(err instanceof CameraError ? err.message : '載入失敗，請確認網路後再試一次。')
  }
}

/** 等待期間按了「回首頁」，後面的步驟都不用做了 */
const isAbandoned = (screen: EntryScreen): boolean => !screen.root.isConnected

async function startCamera(screen: PermissionScreen): Promise<void> {
  const waiting = setTimeout(
    () => screen.showProgress(describeCameraWait(navigator.userAgent)),
    CAMERA.slowStartMs
  )
  try {
    await camera.start()
  } finally {
    clearTimeout(waiting)
  }
}

async function enterScan(name: string, screen: PermissionScreen): Promise<void> {
  screen.showProgress('正在準備掃描…')
  const scan = await createScanScreen({
    video,
    camera,
    onFound: roomId =>
      void attempt(scan, async () => {
        // 掃描時不進全螢幕：會鎖定橫向，但大家習慣直拿手機掃描
        beginPlay()
        await enterLobby({kind: 'join', roomId}, name, scan)
      }),
    onBack: showHome
  })
  if (isAbandoned(screen)) return
  show(scan.root)
  scan.start()
}

async function enterRange(screen: PermissionScreen): Promise<void> {
  const tracker = await waitForModel(megabytes =>
    screen.showProgress(`正在下載辨識模型…已收到 ${megabytes.toFixed(1)} MB（約 20 MB）`)
  )
  if (isAbandoned(screen)) return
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
  screen: EntryScreen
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
  if (isAbandoned(screen)) {
    await transport.leave()
    return
  }

  // 房主重新整理時，靠網址上的房間 ID 回到同一間
  history.replaceState(null, '', buildInviteUrl(location.href, transport.roomId))
  startRoomFlow({transport, profile, video, view, camera, model, audio, debug, fullscreen, show, onExit: showHome})
}

installTouchGuards()
// Chrome 的安裝通知會蓋住「允許相機」的通知，首頁已經有加入主畫面的說明
addEventListener('beforeinstallprompt', event => event.preventDefault())
installIPhoneViewport()
// 頁面開著時又點了另一個邀請連結，只會改變 # 後面，不會重新載入
addEventListener('hashchange', () => location.reload())

const invitedRoomId = parseInvite(location.hash)
if (invitedRoomId) showPermission({kind: 'join', roomId: invitedRoomId})
else showHome()
