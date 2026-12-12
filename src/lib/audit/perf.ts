import { pool } from "./crawl"
import type { PerfResult } from "./rules"
import { publicFetch, resolvePublicUrl } from "../publicFetch"

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"

type Progress = (done: number, total: number) => void | Promise<void>
type Outcome = { results: Record<string, PerfResult>; failed: number; method: "chrome" | "pagespeed" | "none" }

/**
 * Mobile page weight, Rive weight and LCP for a sample of pages (one or two
 * per template). Uses Google PageSpeed Insights unless the operator enables
 * local Chrome measurement with network egress restrictions.
 */
export async function measurePages(urls: string[], onProgress?: Progress): Promise<Outcome> {
  if (!urls.length) return { results: {}, failed: 0, method: "none" }
  const local = await measureWithChrome(urls, onProgress)
  if (local) return local
  return measureWithPageSpeed(urls, onProgress)
}

async function measureWithChrome(urls: string[], onProgress?: Progress): Promise<Outcome | null> {
  // Remote pages execute scripts. Local browser measurement requires operator
  // opt-in and hosting-level egress restrictions beyond HTTP interception.
  if (process.env.AUDIT_LOCAL_CHROME !== "1") return null
  let chromium: typeof import("playwright-core").chromium
  try {
    // Kept out of the Cloudflare bundle: only scripts on a computer with
    // Chrome installed load it. Elsewhere PageSpeed Insights measures remotely.
    const name = "playwright-core"
    ;({ chromium } = await import(/* @vite-ignore */ name) as typeof import("playwright-core"))
  } catch {
    return null
  }
  let browser: Awaited<ReturnType<typeof chromium.launch>>
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true })
  } catch {
    return null
  }

  const results: Record<string, PerfResult> = {}
  let failed = 0
  let done = 0
  try {
    await pool(urls, 2, async (url) => {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        userAgent: MOBILE_UA,
        deviceScaleFactor: 2,
        isMobile: true,
        serviceWorkers: "block",
      })
      try {
        await context.routeWebSocket("**/*", (socket) => socket.close())
        await context.route("**/*", async (route) => {
          try {
            const request = route.request()
            if (!["GET", "HEAD"].includes(request.method())) return await route.abort()
            const response = await publicFetch(request.url(), {
              method: request.method() as "GET" | "HEAD",
              headers: { "User-Agent": MOBILE_UA, Accept: request.headers().accept || "*/*" },
              maxBytes: 15 * 1024 * 1024,
              redirect: "manual",
            })
            const headers = Object.fromEntries(response.headers)
            delete headers["content-length"]
            delete headers["set-cookie"]
            await route.fulfill({ status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) })
          } catch {
            await route.abort().catch(() => {})
          }
        })
        const page = await context.newPage()
        const cdp = await context.newCDPSession(page)
        await cdp.send("Network.enable")
        const requestUrls = new Map<string, string>()
        let total = 0
        let riv = 0
        cdp.on("Network.responseReceived", (e) => requestUrls.set(e.requestId, e.response.url))
        cdp.on("Network.loadingFinished", (e) => {
          total += e.encodedDataLength ?? 0
          if ((requestUrls.get(e.requestId) ?? "").includes(".riv")) riv += e.encodedDataLength ?? 0
        })
        await page.goto(url, { waitUntil: "load", timeout: 45_000 })
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {})
        await page.waitForTimeout(1500)
        const lcp = await page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              let value = 0
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) value = entry.startTime
              }).observe({ type: "largest-contentful-paint", buffered: true })
              setTimeout(() => resolve(value), 500)
            }),
        )
        results[url] = { mb: total / 1e6, rivMb: riv / 1e6, lcp: lcp / 1000 }
      } catch {
        failed++
      } finally {
        await context.close().catch(() => {})
        done++
        await onProgress?.(done, urls.length)
      }
    })
  } finally {
    await browser.close().catch(() => {})
  }
  return { results, failed, method: "chrome" }
}

type LighthouseAudit = {
  numericValue?: number
  details?: { items?: { url?: string; transferSize?: number }[] }
}

async function measureWithPageSpeed(urls: string[], onProgress?: Progress): Promise<Outcome> {
  const key = process.env.PAGESPEED_API_KEY
  const results: Record<string, PerfResult> = {}
  let failed = 0
  let done = 0
  await pool(urls, 4, async (url) => {
    try {
      await resolvePublicUrl(url)
      const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed")
      api.searchParams.set("url", url)
      api.searchParams.set("strategy", "mobile")
      api.searchParams.set("category", "performance")
      if (key) api.searchParams.set("key", key)
      const res = await fetch(api, { signal: AbortSignal.timeout(120_000) })
      if (!res.ok) throw new Error(`PageSpeed ${res.status}`)
      const json = (await res.json()) as {
        lighthouseResult?: { audits?: Record<string, LighthouseAudit> }
      }
      const audits = json.lighthouseResult?.audits ?? {}
      const bytes = audits["total-byte-weight"]?.numericValue ?? 0
      const lcp = audits["largest-contentful-paint"]?.numericValue ?? 0
      const rivBytes = (audits["network-requests"]?.details?.items ?? [])
        .filter((item) => item.url?.split("?")[0].endsWith(".riv"))
        .reduce((total, item) => total + (item.transferSize ?? 0), 0)
      if (!bytes) throw new Error("No measurement")
      results[url] = { mb: bytes / 1e6, rivMb: rivBytes / 1e6, lcp: lcp / 1000 }
    } catch {
      failed++
    } finally {
      done++
      await onProgress?.(done, urls.length)
    }
  })
  return { results, failed, method: "pagespeed" }
}
