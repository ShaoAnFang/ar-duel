import {defineConfig} from 'vitest/config'

export default defineConfig({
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
})
