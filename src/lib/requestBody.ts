/** Bound the actual stream. Content-Length can be missing or incorrect. */
export async function boundedFormData(request: Request, limit: number) {
  if (!request.body) throw new Error("Choose a file first.")
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) throw new Error("Choose a Search Console ZIP under 20 MB.")
      chunks.push(value)
    }
  } catch (error) {
    await reader.cancel().catch(() => {})
    throw error
  } finally {
    reader.releaseLock()
  }
  const body = Buffer.concat(chunks)
  return new Request(request.url, { method: "POST", headers: request.headers, body }).formData()
}
