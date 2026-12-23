/** 名稱要有專案前綴：GitHub Pages 上同一個帳號的所有網站共用同一個來源 */
const CACHE_PREFIX = 'ar-duel-assets-'
/** 版本是檔案內容的雜湊（見 vite.config.ts），內容一變就會重新下載 */
const CACHE_NAME = CACHE_PREFIX + __ASSET_VERSION__

/**
 * 下載檔案並回報目前收到的位元組數。
 * 下載過的檔案會留在瀏覽器快取，下次直接讀取；不能用快取時照常下載。
 */
export async function loadBinary(
  url: string,
  onProgress: (receivedBytes: number) => void
): Promise<Uint8Array<ArrayBuffer>> {
  const cache = await openCache()
  const cached = await cache?.match(url).catch(() => undefined)
  const response = cached ?? (await fetch(url))
  if (!response.ok || !response.body) throw new Error(`下載失敗（HTTP ${response.status}）：${url}`)

  const chunks: Uint8Array[] = []
  let received = 0
  const reader = response.body.getReader()
  for (;;) {
    const {done, value} = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.length
    onProgress(received)
  }

  const data = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.length
  }

  // 完整下載後才存，中途斷線不會留下壞檔。空間不足時存不進去，不影響這次遊玩
  if (cache && !cached) {
    cache.put(url, new Response(data)).catch(err => console.info('無法存入快取', err))
  }
  return data
}

/** 檔案載入後不能用時清掉，否則每次重試都會拿到同一份壞檔 */
export async function clearBinaryCache(): Promise<void> {
  await globalThis.caches?.delete(CACHE_NAME).catch(() => false)
}

async function openCache(): Promise<Cache | null> {
  // 不是 HTTPS 時沒有 caches；無痕模式可能會拋錯
  if (!globalThis.caches) return null
  try {
    const outdated = (await caches.keys()).filter(
      name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME
    )
    await Promise.all(outdated.map(name => caches.delete(name)))
    return await caches.open(CACHE_NAME)
  } catch (err) {
    console.info('無法使用快取', err)
    return null
  }
}
