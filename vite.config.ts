import {createHash} from 'node:crypto'
import {existsSync, readFileSync} from 'node:fs'
import {defineConfig} from 'vitest/config'

const CACHED_ASSETS = [
  'public/mediapipe/wasm/vision_wasm_internal.wasm',
  'public/models/pose_landmarker_lite.task'
]

function assetVersion(): string {
  const hash = createHash('sha256')
  // 只跑單元測試時可能還沒準備這些檔案
  for (const file of CACHED_ASSETS) if (existsSync(file)) hash.update(readFileSync(file))
  return hash.digest('hex').slice(0, 12)
}

export default defineConfig(({command}) => ({
  // 用相對路徑，同一份輸出放在 GitHub Pages 的子路徑或網域根目錄都能用
  base: command === 'build' ? './' : '/',
  define: {__ASSET_VERSION__: JSON.stringify(assetVersion())},
  server: {
    port: 5173,
    strictPort: true,
    // 手機測試走 cloudflared 臨時通道，網域每次都不同
    allowedHosts: ['.trycloudflare.com']
  },
  build: {
    target: 'es2022'
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts']
  }
}))
