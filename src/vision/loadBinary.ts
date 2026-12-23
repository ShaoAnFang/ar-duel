/** 下載檔案並回報目前收到的位元組數 */
export async function loadBinary(
  url: string,
  onProgress: (receivedBytes: number) => void
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url)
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
  return data
}
