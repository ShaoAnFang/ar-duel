import {AUDIO, type WeaponId} from '../config'
import type {Cue} from '../game/matchCues'

export type SoundName = WeaponId | Cue | 'empty' | 'hit' | 'headshot' | 'kill' | 'hurt'

export type GameAudio = {
  /** 要在使用者點擊的當下呼叫，否則手機瀏覽器不會出聲 */
  unlock: () => void
  play: (name: SoundName) => void
}

/** 所有音效都用程式即時合成，沒有音檔 */
export function createGameAudio(): GameAudio {
  let context: AudioContext | null = null
  let output: AudioNode | null = null

  const resume = () => {
    // 來電或切到背景後 iPhone 會停掉聲音，之後任何一次觸控都再試著恢復
    if (context && context.state !== 'running') {
      context.resume().catch(err => console.warn('音效無法啟用', err))
    }
  }
  document.addEventListener('pointerup', resume)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resume()
  })

  return {
    unlock: () => {
      if (!context) {
        try {
          context = new AudioContext()
        } catch (err) {
          // 沒有聲音還是可以玩
          console.warn('這個瀏覽器不支援音效', err)
          return
        }
        output = createOutput(context)
      }
      resume()
    },
    play: name => {
      if (!context || !output) return
      // 還沒恢復時排進去的聲音會在恢復的瞬間一次全部播出來，所以直接略過
      if (context.state === 'running') renderSound(context, output, name, context.currentTime)
      else resume()
    }
  }
}

/** 雙方同時連發時很多聲音會重疊：先壓縮，再用平滑的曲線限制在 ±1 以內，避免爆音 */
export function createOutput(context: BaseAudioContext): AudioNode {
  const volume = new GainNode(context, {gain: AUDIO.volume})
  const compressor = new DynamicsCompressorNode(context, {threshold: -12, ratio: 8, attack: 0.002})
  // 曲線的輸入範圍只有 ±1，所以先縮小一半，再用 tanh(2x) 還原
  const half = new GainNode(context, {gain: 0.5})
  const curve = Float32Array.from({length: 1025}, (_, i) => Math.tanh((i / 512 - 1) * 2))
  const limiter = new WaveShaperNode(context, {curve})
  volume.connect(compressor).connect(half).connect(limiter).connect(context.destination)
  return volume
}

type Noise = {
  at?: number
  seconds: number
  gain: number
  filter: BiquadFilterType
  /** 濾波頻率從哪裡滑到哪裡 */
  from: number
  to?: number
  q?: number
}
type Tone = {
  at?: number
  seconds: number
  gain: number
  wave?: OscillatorType
  from: number
  to?: number
}

/** 手機喇叭幾乎發不出 200 Hz 以下的聲音，所以主要能量放在中高頻 */
export function renderSound(
  context: BaseAudioContext,
  output: AudioNode,
  name: SoundName,
  startAt: number
): void {
  const envelope = (begin: number, seconds: number, gain: number): GainNode => {
    const node = new GainNode(context, {gain: 0})
    node.gain.setValueAtTime(0.0001, begin)
    node.gain.exponentialRampToValueAtTime(gain, begin + 0.002)
    node.gain.exponentialRampToValueAtTime(0.0001, begin + seconds)
    node.connect(output)
    return node
  }

  const noise = ({at = 0, seconds, gain, filter, from, to = from, q = 0.7}: Noise) => {
    const begin = startAt + at
    const source = new AudioBufferSourceNode(context, {buffer: noiseBuffer(context), loop: true})
    const shape = new BiquadFilterNode(context, {type: filter, Q: q, frequency: from})
    shape.frequency.setValueAtTime(from, begin)
    shape.frequency.exponentialRampToValueAtTime(to, begin + seconds)
    source.connect(shape).connect(envelope(begin, seconds, gain))
    // 每次從不同位置播放，連發時才不會聽起來一模一樣
    source.start(begin, Math.random())
    source.stop(begin + seconds)
  }

  const tone = ({at = 0, seconds, gain, wave = 'sine', from, to = from}: Tone) => {
    const begin = startAt + at
    const source = new OscillatorNode(context, {type: wave, frequency: from})
    source.frequency.setValueAtTime(from, begin)
    source.frequency.exponentialRampToValueAtTime(to, begin + seconds)
    source.connect(envelope(begin, seconds, gain))
    source.start(begin)
    source.stop(begin + seconds)
  }

  const click = (at: number, pitch: number, gain = 0.5) => {
    noise({at, seconds: 0.03, gain, filter: 'bandpass', from: pitch, q: 2})
    tone({at, seconds: 0.025, gain: gain * 0.4, wave: 'square', from: pitch / 3})
  }

  const melody = (notes: readonly number[], step: number, wave: OscillatorType = 'triangle') =>
    notes.forEach((from, i) => tone({at: i * step, seconds: step * 1.8, gain: 0.35, wave, from}))

  switch (name) {
    case 'pistol':
      noise({seconds: 0.03, gain: 0.9, filter: 'highpass', from: 1800})
      noise({seconds: 0.34, gain: 1, filter: 'lowpass', from: 5200, to: 350})
      tone({seconds: 0.12, gain: 0.8, from: 420, to: 90})
      break
    case 'rifle':
      noise({seconds: 0.02, gain: 0.8, filter: 'highpass', from: 2600})
      noise({seconds: 0.2, gain: 0.85, filter: 'lowpass', from: 6800, to: 600})
      tone({seconds: 0.07, gain: 0.6, wave: 'triangle', from: 520, to: 140})
      break
    case 'empty':
      click(0, 2400, 0.9)
      break
    case 'reloadStart':
      click(0, 1500, 0.9)
      noise({at: 0.06, seconds: 0.16, gain: 0.5, filter: 'bandpass', from: 900, to: 2200})
      break
    case 'reloadDone':
      click(0, 1300, 0.6)
      click(0.11, 2100, 0.6)
      break
    case 'hit':
      tone({seconds: 0.1, gain: 0.65, wave: 'triangle', from: 1500, to: 1100})
      break
    case 'headshot':
      tone({seconds: 0.2, gain: 0.6, wave: 'triangle', from: 2300})
      tone({seconds: 0.12, gain: 0.2, from: 3450})
      break
    case 'kill':
      melody([880, 1320], 0.09)
      break
    case 'hurt':
      noise({seconds: 0.24, gain: 1, filter: 'lowpass', from: 1100, to: 250})
      tone({seconds: 0.24, gain: 0.8, wave: 'triangle', from: 300, to: 130})
      break
    case 'countdown':
      tone({seconds: 0.09, gain: 0.35, wave: 'triangle', from: 740})
      break
    case 'roundStart':
      tone({seconds: 0.35, gain: 0.4, wave: 'triangle', from: 1110})
      break
    case 'roundWin':
      melody([660, 880], 0.12)
      break
    case 'roundLose':
      melody([520, 390], 0.14)
      break
    case 'roundDraw':
      melody([520, 520], 0.14)
      break
    case 'matchWin':
      melody([523, 659, 784, 1047], 0.13)
      break
    case 'matchLose':
      melody([523, 440, 349], 0.2)
      break
  }
}

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>()

function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(context)
  if (!buffer) {
    buffer = context.createBuffer(1, context.sampleRate, context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    noiseBuffers.set(context, buffer)
  }
  return buffer
}
