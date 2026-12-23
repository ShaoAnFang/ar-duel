// 準備 MediaPipe 的 wasm 與模型。檔案已存在且正確就跳過，所以可以放心每次 dev / build 都執行。
import {createHash} from 'node:crypto'
import {copyFile, mkdir, readdir, readFile, rename, stat, writeFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const WASM_SOURCE = join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const WASM_TARGET = join(root, 'public/mediapipe/wasm')

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const MODEL_SHA256 = '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
const MODEL_TARGET = join(root, 'public/models/pose_landmarker_lite.task')

const sha256 = data => createHash('sha256').update(data).digest('hex')

const readIfExists = path =>
  readFile(path).catch(err => {
    if (err.code === 'ENOENT') return null
    throw err
  })

async function copyWasm() {
  await mkdir(WASM_TARGET, {recursive: true})
  const names = (await readdir(WASM_SOURCE)).filter(name => name.startsWith('vision_wasm_'))
  if (names.length === 0) throw new Error(`找不到 vision_wasm_* 檔案：${WASM_SOURCE}`)

  let copied = 0
  for (const name of names) {
    const from = join(WASM_SOURCE, name)
    const to = join(WASM_TARGET, name)
    // 升級套件後內容會變，所以比對雜湊值，不只看檔案在不在
    const existing = await readIfExists(to)
    if (existing && sha256(existing) === sha256(await readFile(from))) continue
    await copyFile(from, to)
    copied++
  }
  console.log(`wasm：${names.length} 個檔案，更新 ${copied} 個`)
}

async function downloadModel() {
  const existing = await readIfExists(MODEL_TARGET)
  if (existing && sha256(existing) === MODEL_SHA256) {
    console.log('模型：已存在，略過下載')
    return
  }

  console.log('模型：下載中…')
  const response = await fetch(MODEL_URL)
  if (!response.ok) throw new Error(`模型下載失敗：HTTP ${response.status}`)
  const data = Buffer.from(await response.arrayBuffer())
  if (sha256(data) !== MODEL_SHA256) throw new Error('模型雜湊值不符，已放棄這次下載')

  await mkdir(dirname(MODEL_TARGET), {recursive: true})
  // 先寫暫存檔再改名，中途中斷才不會留下壞檔
  const temporary = `${MODEL_TARGET}.tmp`
  await writeFile(temporary, data)
  await rename(temporary, MODEL_TARGET)
  console.log(`模型：完成（${((await stat(MODEL_TARGET)).size / 1e6).toFixed(1)} MB）`)
}

await copyWasm()
await downloadModel()
