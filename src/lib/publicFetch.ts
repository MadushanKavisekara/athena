import { lookup } from "node:dns/promises"
import { BlockList, isIP } from "node:net"
import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import { createGunzip, createInflate, createBrotliDecompress } from "node:zlib"

const blocked = new BlockList()
for (const [network, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(network, bits, "ipv4")
for (const [network, bits] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) blocked.addSubnet(network, bits, "ipv6")
const globalV6 = new BlockList()
globalV6.addSubnet("2000::", 3, "ipv6")

export class UnsafeUrlError extends Error {
  constructor() { super("Only public HTTP or HTTPS websites on standard ports can be checked.") }
}

export function isPublicAddress(address: string) {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, "ipv4")
  if (family === 6) return globalV6.check(address, "ipv6") && !blocked.check(address, "ipv6")
  return false
}

export function publicUrl(value: string) {
  let url: URL
  try { url = new URL(value) } catch { throw new UnsafeUrlError() }
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port ||
      !host.includes(".") && !isIP(host) || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") ||
      isIP(host) && !isPublicAddress(host)) throw new UnsafeUrlError()
  return url
}

export async function resolvePublicUrl(value: string) {
  const url = publicUrl(value)
  const host = url.hostname.replace(/^\[|\]$/g, "")
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true, verbatim: true })
  if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) throw new UnsafeUrlError()
  return { url, address: addresses[0] }
}

type Options = { method?: "GET" | "HEAD"; headers?: Record<string, string>; signal?: AbortSignal; redirect?: "follow" | "manual"; maxBytes?: number }

/** Resolve, validate and pin each socket's address, including every redirect. */
export async function publicFetch(value: string, options: Options = {}): Promise<Response> {
  const signal = options.signal
    ? AbortSignal.any([options.signal, AbortSignal.timeout(25_000)])
    : AbortSignal.timeout(25_000)
  let current = value
  for (let hop = 0; hop <= 5; hop++) {
    signal.throwIfAborted()
    const { url, address } = await resolvePublicUrl(current)
    signal.throwIfAborted()
    const response = await new Promise<Response>((resolve, reject) => {
      const send = url.protocol === "https:" ? httpsRequest : httpRequest
      const req = send(url, {
        method: options.method ?? "GET",
        headers: { ...options.headers, "Accept-Encoding": "identity" },
        signal,
        family: address.family,
        // Reuse the validated address. A second DNS lookup could be rebound.
        lookup: (_host, _options, callback) => callback(null, address.address, address.family),
        agent: false,
      }, (res) => {
        const status = res.statusCode ?? 502
        const headers = new Headers()
        for (const [key, value] of Object.entries(res.headers)) {
          if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value)
        }
        const chunks: Buffer[] = []
        let size = 0
        const limit = options.maxBytes ?? 5 * 1024 * 1024
        const encoding = headers.get("content-encoding")?.toLowerCase()
        const decoder = encoding === "gzip" ? createGunzip() : encoding === "deflate" ? createInflate() : encoding === "br" ? createBrotliDecompress() : null
        const bodyStream = decoder ? res.pipe(decoder) : res
        if (decoder) {
          headers.delete("content-encoding")
          headers.delete("content-length")
        }
        res.on("error", reject)
        bodyStream.on("error", reject)
        bodyStream.on("data", (chunk: Buffer) => {
          size += chunk.length
          if (size > limit) {
            req.destroy(new Error("The website response is too large to check."))
            decoder?.destroy()
            return
          }
          chunks.push(chunk)
        })
        bodyStream.on("end", () => {
          const body = options.method === "HEAD" || [204, 205, 304].includes(status) ? null : Buffer.concat(chunks)
          try {
            const result = new Response(body, { status, headers })
            Object.defineProperty(result, "url", { value: url.href })
            resolve(result)
          } catch {
            reject(new Error("The website returned an invalid response."))
          }
        })
      })
      req.on("error", reject)
      req.end()
    })
    if (options.redirect === "manual" || ![301, 302, 303, 307, 308].includes(response.status)) return response
    const location = response.headers.get("location")
    if (!location) return response
    current = new URL(location, url).href
  }
  throw new Error("The website redirects too many times.")
}
