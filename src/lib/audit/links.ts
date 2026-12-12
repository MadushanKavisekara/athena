import { HEADERS, pool } from "./crawl"
import type { LinkReport } from "./rules"
import { publicFetch } from "../publicFetch"

type LinkStatus = number | "empty" | "dns" | "conn" | "timeout"

async function checkLink(url: string): Promise<LinkStatus> {
  if (/^https?:\/\/\s*$/.test(url)) return "empty"
  try {
    let res = await publicFetch(url, {
      method: "HEAD",
      headers: HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    })
    if ([400, 403, 405, 429].includes(res.status) || res.status >= 500) {
      res = await publicFetch(url, {
        headers: HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(12_000),
      })
      await res.body?.cancel()
    }
    return res.status
  } catch (e) {
    const cause = (e as { cause?: { code?: string } }).cause
    if (cause?.code === "ENOTFOUND" || cause?.code === "EAI_AGAIN") return "dns"
    if ((e as Error).name === "TimeoutError") return "timeout"
    return "conn"
  }
}

/**
 * Checks outbound links in page bodies and internal links to pages the crawl
 * didn't cover. Only clear failures count as broken.
 */
export async function checkLinks(
  external: Map<string, string[]>,
  internal: Map<string, string[]>,
  base: string,
  onProgress?: (done: number, total: number) => void,
): Promise<LinkReport> {
  const targets = [...external.keys(), ...[...internal.keys()].map((q) => base + q)].slice(0, 1000)
  const results = new Map<string, LinkStatus>()
  let done = 0
  await pool(targets, 20, async (url) => {
    results.set(url, await checkLink(url))
    done++
    if (done % 10 === 0 || done === targets.length) onProgress?.(done, targets.length)
  })

  const broken = (s: LinkStatus | undefined) => s === 404 || s === 410 || s === "dns" || s === "empty"
  const brokenExternal: LinkReport["brokenExternal"] = {}
  for (const [url, on] of external) {
    const status = results.get(url)
    if (broken(status)) brokenExternal[url] = { status: status!, on }
  }
  const brokenInternal: LinkReport["brokenInternal"] = {}
  for (const [q, on] of internal) {
    const status = results.get(base + q)
    if (status === 404 || status === 410) brokenInternal[q] = { status, on }
  }
  const unknown = [...results.values()].filter(
    (v) => v === 403 || v === 429 || v === "conn" || v === "timeout" || (typeof v === "number" && v >= 500),
  ).length
  return { checked: results.size, unknown, brokenExternal, brokenInternal }
}
