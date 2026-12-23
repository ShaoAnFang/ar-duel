import common from './common.glsl?raw'
import flash from './flash.glsl?raw'
import main from './main.glsl?raw'
import pistol from './pistol.glsl?raw'
import rifle from './rifle.glsl?raw'
import {FOCAL_LENGTH, WEAPON_FRAMES, weaponCamera} from '../src/ui/weaponArt'

const SCENES = {pistol, rifle}
/** 每次送出的區塊大小，單次繪製太久會被系統中斷 */
const TILE = 128
/** 滑套退到底的距離（公分） */
const SLIDE_TRAVEL = 3.6

/** 輸出到 src/assets/weapons/ 的圖片 */
export const OUTPUTS = {
  'pistol.webp': options => renderWeapon({weaponId: 'pistol', stance: 'hip', ...options}),
  'pistol-open.webp': options => renderWeapon({weaponId: 'pistol', stance: 'hip', slide: SLIDE_TRAVEL, ...options}),
  'pistol-aim.webp': options => renderWeapon({weaponId: 'pistol', stance: 'aim', ...options}),
  'pistol-aim-open.webp': options => renderWeapon({weaponId: 'pistol', stance: 'aim', slide: SLIDE_TRAVEL, ...options}),
  'rifle.webp': options => renderWeapon({weaponId: 'rifle', stance: 'hip', ...options}),
  'rifle-aim.webp': options => renderWeapon({weaponId: 'rifle', stance: 'aim', ...options}),
  'flash.webp': () => render({source: `${common}\n${flash}`, width: 320, height: 320, samples: 1})
}

/** 光線追蹤出一張去背的槍，samples 越多雜點越少 */
export function renderWeapon({weaponId, stance, slide = 0, pixelsPerUnit = 6, samples = 1200, onProgress}) {
  const frame = WEAPON_FRAMES[weaponId][stance]
  const {position, right, down, forward, lens} = weaponCamera(weaponId, stance)
  return render({
    source: `${common}\n${SCENES[weaponId]}\n${main}`,
    width: Math.round(frame.width * pixelsPerUnit),
    height: Math.round(frame.height * pixelsPerUnit),
    samples,
    onProgress,
    uniforms: {
      uFrame: [frame.left, frame.top, frame.width, frame.height],
      uFocal: [FOCAL_LENGTH],
      uSlide: [slide],
      uPosition: position,
      uRight: right,
      uDown: down,
      uForward: forward,
      uLens: lens
    }
  })
}

async function render({source, width, height, samples, uniforms = {}, onProgress = () => {}}) {
  const gl = new OffscreenCanvas(width, height).getContext('webgl2')
  if (!gl?.getExtension('EXT_color_buffer_float') || !gl.getExtension('EXT_float_blend')) throw new Error('需要支援浮點貼圖的 GPU')

  const program = link(gl, `#version 300 es\nprecision highp float;\nprecision highp int;\n${source}`)
  gl.useProgram(program)
  const at = name => gl.getUniformLocation(program, name)
  gl.uniform2f(at('uResolution'), width, height)
  for (const [name, value] of Object.entries(uniforms)) gl[`uniform${value.length}fv`](at(name), value)

  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height)
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  gl.viewport(0, 0, width, height)
  gl.enable(gl.SCISSOR_TEST)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)

  for (let sample = 0; sample < samples; sample++) {
    gl.uniform1ui(at('uSample'), sample)
    for (let y = 0; y < height; y += TILE) {
      for (let x = 0; x < width; x += TILE) {
        gl.scissor(x, y, TILE, TILE)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      gl.flush()
    }
    if (sample % 4 === 3 || sample === samples - 1) {
      await finished(gl)
      onProgress((sample + 1) / samples)
    }
  }

  const sums = new Float32Array(width * height * 4)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, sums)
  if (gl.getError() || gl.isContextLost()) throw new Error('GPU 運算失敗')
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return develop(sums, width, height, samples)
}

/** 平均所有取樣，轉成一般圖片的顏色 */
function develop(sums, width, height, samples) {
  const image = new ImageData(width, height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * 4
      const to = (y * width + x) * 4
      const alpha = sums[from + 3]
      if (!alpha) continue
      for (let c = 0; c < 3; c++) image.data[to + c] = 255 * toneMap(sums[from + c] / alpha)
      image.data[to + 3] = (255 * alpha) / samples
    }
  }
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d').putImageData(image, 0, 0)
  return canvas
}

/** ACES 近似曲線：亮部不會死白 */
function toneMap(value) {
  const v = value * 0.95
  const mapped = Math.min(1, Math.max(0, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)))
  return mapped <= 0.0031308 ? mapped * 12.92 : 1.055 * mapped ** (1 / 2.4) - 0.055
}

function finished(gl) {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  return new Promise((resolve, reject) => {
    const check = () => {
      const status = gl.clientWaitSync(sync, 0, 0)
      if (status === gl.WAIT_FAILED) return reject(new Error('GPU 運算失敗'))
      if (status === gl.TIMEOUT_EXPIRED) return setTimeout(check, 4)
      gl.deleteSync(sync)
      resolve()
    }
    check()
  })
}

function link(gl, fragment) {
  const program = gl.createProgram()
  const vertex = `#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  return program
}
