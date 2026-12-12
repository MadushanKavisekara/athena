import "@tanstack/react-start/server-only"

/**
 * The browser crops and shrinks a profile photo to a small JPEG before it is
 * sent (see ProfilePhotoForm). Here the file is checked and rebuilt from its
 * image data alone: metadata, comments and anything appended after the image
 * are dropped, and only real JPEG or PNG files up to 1024 pixels a side pass.
 */
const MAX_SIDE = 1024
const UNREADABLE = "That photo couldn't be read safely. Try another JPG or PNG."

export async function prepareAvatar(bytes: Buffer): Promise<{ bytes: Buffer; contentType: string }> {
  if (!bytes.length || bytes.length > 300 * 1024) throw new Error("That photo is too large. Try a smaller one.")
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  const png = bytes.subarray(0, 8).equals(PNG_SIGNATURE)
  if (!jpeg && !png) throw new Error("Choose a JPG or PNG photo.")
  const clean = jpeg ? cleanJpeg(bytes) : cleanPng(bytes)
  if (!clean) throw new Error(UNREADABLE)
  return clean
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Keeps the segments needed to draw the image; stops at the end marker. */
function cleanJpeg(bytes: Buffer) {
  const out: Buffer[] = [Buffer.from([0xff, 0xd8])]
  let offset = 2
  let size: { width: number; height: number } | null = null
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null
    const marker = bytes[offset + 1]
    if (marker === 0xff) { offset++; continue }
    if (marker === 0xd9) break
    const length = bytes.readUInt16BE(offset + 2)
    if (length < 2 || offset + 2 + length > bytes.length) return null
    const segment = bytes.subarray(offset, offset + 2 + length)
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isFrame) {
      if (length < 7) return null
      size = { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) }
    }
    // Tables, frame and restart markers are image data. APPn and comments
    // (0xe0-0xef, 0xfe) are metadata and go.
    const keep = isFrame || marker === 0xc4 || marker === 0xcc || marker === 0xdb || marker === 0xdd || marker === 0xda
    if (keep) out.push(segment)
    offset += 2 + length
    if (marker === 0xda) {
      // Entropy-coded data runs to the next marker that isn't a stuffed byte
      // or a restart marker.
      const start = offset
      while (offset + 1 < bytes.length) {
        if (bytes[offset] === 0xff && bytes[offset + 1] !== 0x00 && !(bytes[offset + 1] >= 0xd0 && bytes[offset + 1] <= 0xd7)) break
        offset++
      }
      if (offset + 1 >= bytes.length) return null
      out.push(bytes.subarray(start, offset))
    }
  }
  if (bytes[offset] !== 0xff || bytes[offset + 1] !== 0xd9) return null
  if (!size || !size.width || !size.height || size.width > MAX_SIDE || size.height > MAX_SIDE) return null
  out.push(Buffer.from([0xff, 0xd9]))
  return { bytes: Buffer.concat(out), contentType: "image/jpeg" }
}

/** Keeps the critical chunks (and transparency); stops at IEND. */
function cleanPng(bytes: Buffer) {
  const out: Buffer[] = [PNG_SIGNATURE]
  let offset = 8
  let sawHeader = false
  let sawData = false
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.subarray(offset + 4, offset + 8).toString("latin1")
    const end = offset + 12 + length
    if (end > bytes.length) return null
    const chunk = bytes.subarray(offset, end)
    if (type === "IHDR") {
      if (length !== 13) return null
      const width = bytes.readUInt32BE(offset + 8)
      const height = bytes.readUInt32BE(offset + 12)
      if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) return null
      sawHeader = true
    }
    if (type === "IDAT") sawData = true
    if (["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(type)) out.push(chunk)
    offset = end
    if (type === "IEND") return sawHeader && sawData ? { bytes: Buffer.concat(out), contentType: "image/png" } : null
  }
  return null
}
