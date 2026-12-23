import {WEAPONS} from '../../config'
import {hitTest} from '../../core/hitTest'
import type {ClientSession, ClientView} from '../../game/clientSession'
import type {HostSession} from '../../game/hostSession'
import type {RoomSession} from '../../game/roomSession'
import type {ConnectionInfo} from '../../net/transport'
import type {Camera} from '../../vision/camera'
import {watchCamera} from '../../vision/cameraWatch'
import type {PoseTracker} from '../../vision/poseTracker'
import {resolveTarget} from '../../vision/targetResolver'
import {createCameraLostCover} from '../cameraLost'
import {pollConnection} from '../connectionInfo'
import {createCrosshair} from '../crosshair'
import {createDebugOverlay} from '../debugOverlay'
import {el} from '../dom'
import {createHud} from '../hud'

export type BattleScreenOptions = {
  video: HTMLVideoElement
  /** 放影片的容器，debug 疊圖要加在裡面才會跟影片一起縮放 */
  view: HTMLElement
  camera: Camera
  tracker: PoseTracker
  room: RoomSession
  client: ClientSession
  /** 自己是房主時才有，debug 用來顯示被拒絕的射擊 */
  host: HostSession | null
  /** debug 模式才有 */
  inspect: ((userId: string) => Promise<ConnectionInfo>) | null
  onLeave: () => void
}

export function createBattleScreen(options: BattleScreenOptions): {
  root: HTMLElement
  dispose: () => void
} {
  const {video, view, camera, tracker, room, client, host, inspect, onLeave} = options
  const {selfId} = room.state()

  const crosshair = createCrosshair()
  const hud = createHud({
    selfId,
    opponentName: () => {
      const {players} = room.state()
      return Object.values(players).find(player => player.userId !== selfId)?.profile?.name ?? '對手'
    },
    onLeave
  })
  const lost = createCameraLostCover(camera, () => tracker.start())

  let connectionLines: string[] = []
  const overlay = inspect
    ? createDebugOverlay(video, tracker, () => [...connectionLines, ...rejectionLines(host)])
    : null

  const fire = el('button', 'fire-button', '開火')
  const reload = el('button', 'reload-button', '換彈')
  fire.type = reload.type = 'button'

  const root = el('main', 'battle-screen', ...crosshair.elements, hud.root, reload, fire)
  if (overlay) {
    view.append(overlay.canvas)
    root.append(overlay.panel)
  }
  root.append(lost.root, el('div', 'cover rotate-hint', el('p', '', '請把手機轉橫')))

  // ---- 開火 ----

  const shoot = () => {
    const outcome = client.fire(() => {
      const hit = hitTest({
        pose: tracker.latest(),
        video: {width: video.videoWidth, height: video.videoHeight},
        nowMs: performance.now()
      })
      overlay?.recordShot(hit)
      const playerIds = Object.keys(client.view().match.combatants)
      return {targetId: resolveTarget(selfId, playerIds), part: hit.part}
    })
    if (outcome === 'fired') crosshair.kick()
    return outcome
  }

  let holding: number | null = null
  let frame = 0
  const keepFiring = () => {
    if (holding === null) return
    shoot()
    frame = requestAnimationFrame(keepFiring)
  }
  const release = () => {
    holding = null
    cancelAnimationFrame(frame)
  }

  fire.addEventListener('pointerdown', event => {
    event.preventDefault()
    if (holding !== null) return
    if (shoot() === 'empty') crosshair.showHit(null, '沒子彈了，請換彈')
    const {me} = client.view()
    if (!me || !WEAPONS[me.weaponId].automatic) return
    // 手指滑出按鈕也要繼續射擊，直到放開為止
    fire.setPointerCapture(event.pointerId)
    holding = event.pointerId
    frame = requestAnimationFrame(keepFiring)
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    fire.addEventListener(type, event => {
      if (event.pointerId === holding) release()
    })
  }
  reload.addEventListener('pointerdown', event => {
    event.preventDefault()
    client.reload()
  })

  // ---- 更新畫面 ----

  const render = (current: ClientView) => {
    hud.update(current)
    const canAct = current.match.phase === 'playing' && (current.me?.alive ?? false)
    root.classList.toggle('inactive', !canAct)
    root.dataset.phase = current.match.phase
  }
  const stopClient = client.onChange(render)
  // 剩餘時間會一直變，但不會有通知，所以定期重畫
  const clock = setInterval(() => render(client.view()), 200)

  const stopResults = client.onShotResult(({shooterId, damage, part, killed}) => {
    if (shooterId === selfId && damage > 0) {
      crosshair.showHit(part, killed ? `-${damage} 擊倒！` : `-${damage}`)
    }
  })

  const stopWatching = watchCamera(camera, {
    onHidden: () => {
      release()
      tracker.stop()
    },
    onResumed: () => {
      lost.hide()
      tracker.start()
    },
    onLost: message => {
      tracker.stop()
      lost.show(message)
    }
  })
  const stopPolling = inspect
    ? pollConnection(room, inspect, lines => {
        connectionLines = lines
      })
    : () => {}

  overlay?.start()
  // 相機可能在結算畫面時就被系統中斷了，開打前先確認還有畫面
  const startCamera = async () => {
    try {
      if (!camera.isLive()) await camera.start()
      if (active) tracker.start()
    } catch (err) {
      if (active) lost.show(err instanceof Error ? err.message : String(err))
    }
  }
  let active = true
  void startCamera()

  return {
    root,
    dispose: () => {
      active = false
      release()
      clearInterval(clock)
      stopClient()
      stopResults()
      stopWatching()
      stopPolling()
      overlay?.stop()
      tracker.stop()
    }
  }
}

function rejectionLines(host: HostSession | null): string[] {
  if (!host) return []
  const entries = Object.entries(host.rejections())
  return [`拒絕射擊 ${entries.length === 0 ? '0' : entries.map(([k, n]) => `${k}×${n}`).join(' ')}`]
}
