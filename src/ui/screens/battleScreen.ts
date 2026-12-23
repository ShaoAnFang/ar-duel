import {FEEL, WEAPONS} from '../../config'
import {hitTest} from '../../core/hitTest'
import {stepSway} from '../../core/sway'
import type {Point} from '../../core/types'
import type {ClientSession, ClientView} from '../../game/clientSession'
import type {HostSession} from '../../game/hostSession'
import type {RoomSession} from '../../game/roomSession'
import type {ConnectionInfo} from '../../net/transport'
import type {Camera} from '../../vision/camera'
import {watchCamera} from '../../vision/cameraWatch'
import type {PoseTracker} from '../../vision/poseTracker'
import {resolveTarget} from '../../vision/targetResolver'
import type {GameAudio} from '../audio'
import {createCameraLostCover} from '../cameraLost'
import {pollConnection} from '../connectionInfo'
import {createCrosshair} from '../crosshair'
import {createDebugOverlay} from '../debugOverlay'
import {el} from '../dom'
import {createHurtEffect, prefersReducedMotion} from '../effects'
import {createHud} from '../hud'
import {addressBarHint} from '../iphoneViewport'
import {watchMotion} from '../motion'
import {createWeaponView} from '../weaponView'

export type BattleScreenOptions = {
  video: HTMLVideoElement
  /** 放影片的容器，debug 疊圖要加在裡面才會跟影片一起縮放 */
  view: HTMLElement
  camera: Camera
  tracker: PoseTracker
  room: RoomSession
  client: ClientSession
  audio: GameAudio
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
  const {video, view, camera, tracker, room, client, audio, host, inspect, onLeave} = options
  const {selfId} = room.state()

  const crosshair = createCrosshair()
  const weapon = createWeaponView()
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
  const aim = el('button', 'aim-button', '瞄準')
  fire.type = reload.type = aim.type = 'button'

  const root = el('main', 'battle-screen', weapon.root, ...crosshair.elements)
  const hurtEffect = createHurtEffect([view, root])
  root.append(hurtEffect.root, hud.root, aim, reload, fire)
  if (overlay) {
    view.append(overlay.canvas)
    root.append(overlay.panel)
  }
  root.append(addressBarHint(), lost.root, el('div', 'cover rotate-hint', el('p', '', '請把手機轉橫')))

  // ---- 開火 ----

  /** 按住連發打光子彈後，只提示一次 */
  let dryFired = false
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
    if (outcome === 'fired') {
      // 槍聲、火光和後座力不等網路
      const {me} = client.view()
      if (me) audio.play(me.weaponId)
      weapon.fire()
      crosshair.kick()
      dryFired = false
    } else if (outcome === 'empty' && !dryFired) {
      dryFired = true
      audio.play('empty')
      crosshair.showHit(null, '沒子彈了，請換彈')
    }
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
    dryFired = false
    shoot()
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

  // ---- 瞄準與晃動 ----

  let aimPointer: number | null = null
  let canAct = false
  const isAiming = () => aimPointer !== null && canAct && !client.view().me?.reloading
  // 影片和 debug 疊圖都在 view 裡，以中心縮放，瞄準點仍然是影片的 (0.5, 0.5)
  const updateAim = () => {
    const {me} = client.view()
    const aiming = isAiming()
    view.style.scale = me && aiming ? String(FEEL.aimZoom[me.weaponId]) : ''
    root.classList.toggle('aiming', aiming)
    if (me) weapon.update({...me, aiming})
  }
  const releaseAim = () => {
    aimPointer = null
    updateAim()
  }
  aim.addEventListener('pointerdown', event => {
    event.preventDefault()
    if (aimPointer !== null) return
    aim.setPointerCapture(event.pointerId)
    aimPointer = event.pointerId
    updateAim()
  })
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    aim.addEventListener(type, event => {
      if (event.pointerId === aimPointer) releaseAim()
    })
  }

  let sway: Point = {x: 0, y: 0}
  const stopMotion = watchMotion((rate, screenAngle, elapsedMs) => {
    if (prefersReducedMotion()) return
    sway = stepSway(sway, rate, screenAngle, elapsedMs, FEEL.sway)
    weapon.setSway(sway)
  })

  // ---- 更新畫面 ----

  const render = (current: ClientView) => {
    hud.update(current)
    canAct = current.match.phase === 'playing' && (current.me?.alive ?? false)
    updateAim()
    root.classList.toggle('inactive', !canAct)
    root.dataset.phase = current.match.phase
  }
  const stopClient = client.onChange(render)
  // 剩餘時間會一直變，但不會有通知，所以定期重畫
  const clock = setInterval(() => render(client.view()), 200)

  const stopResults = client.onShotResult(({shooterId, targetId, damage, part, killed}) => {
    if (damage <= 0 || !part) return
    if (shooterId === selfId) {
      crosshair.showHit(part, killed ? `-${damage} 擊倒！` : `-${damage}`, killed)
      audio.play(killed ? 'kill' : part === 'head' ? 'headshot' : 'hit')
    }
    if (targetId === selfId) {
      hurtEffect.hurt(part, killed)
      audio.play('hurt')
    }
  })

  const stopWatching = watchCamera(camera, {
    onHidden: () => {
      release()
      releaseAim()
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
      view.style.scale = ''
      stopMotion()
      hurtEffect.dispose()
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
