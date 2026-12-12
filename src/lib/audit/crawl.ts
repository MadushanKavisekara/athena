import { createHash } from "node:crypto"
import * as cheerio from "cheerio"
import { isExcluded, normPath, pageType, type AuditConfig } from "./config"
import type { PageFacts } from "./rules"
import { publicFetch, UnsafeUrlError } from "../publicFetch"

export const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128 Safari/537.36"

const HEADERS = {
  "User-Agent": USER_AGENT,
  Accept: "text/html,application/xhtml+xml",
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Runs `work` over `items`, at most `limit` at a time. */
export async function pool<T, R>(
  items: T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const index = next++
      results[index] = await work(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export type Fetched = { status: number; finalUrl: string; html: string; bytes: number }

export async function fetchPage(url: string, framer: boolean, tries = 4): Promise<Fetched> {
  let last: Fetched | null = null
  let error: unknown = null
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const res = await publicFetch(url, {
        headers: HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(25_000),
      })
      const html = await res.text()
      last = { status: res.status, finalUrl: res.url, html, bytes: Buffer.byteLength(html) }
      // Framer sometimes answers with an app shell instead of the page. Retry.
      if (framer && res.status === 200 && !html.includes("RichTextContainer")) {
        await sleep(1500 + 1500 * attempt)
        continue
      }
      return last
    } catch (e) {
      if (e instanceof UnsafeUrlError) throw e
      error = e
      await sleep(1500 + 1500 * attempt)
    }
  }
  if (last) return last
  throw error instanceof Error ? error : new Error("No response")
}

const clean = (t: string | undefined | null) => (t ?? "").replace(/\s+/g, " ").trim()

type TextNode = { type: string; data?: string; children?: TextNode[] }

/** Text of an element with a space between every text node. */
function spacedText(_$: cheerio.CheerioAPI, el: cheerio.Cheerio<unknown>) {
  const parts: string[] = []
  const walk = (node: TextNode) => {
    if (node.type === "text" && node.data) parts.push(node.data)
    node.children?.forEach(walk)
  }
  el.each((_, node) => walk(node as TextNode))
  return clean(parts.join(" "))
}

export function isFramer(html: string) {
  return /<meta[^>]+name=["']generator["'][^>]+content=["']Framer/i.test(html) ||
    html.includes("framerusercontent.com")
}

export function extractPage(
  url: string,
  fetched: Fetched,
  host: string,
  config: AuditConfig,
): PageFacts & { text: string } {
  const $ = cheerio.load(fetched.html)
  const path = normPath(url, url, host) ?? "/"
  const type = pageType(path, config)

  const title = clean($("title").first().text())
  const desc = clean($('meta[name="description"]').attr("content"))
  const canonical = $('link[rel~="canonical"]').attr("href") ?? ""
  const robots = ($('meta[name="robots"]').attr("content") ?? "").toLowerCase()

  const h1: string[] = []
  $("h1").each((_, el) => {
    const text = spacedText($, $(el))
    if (text && !h1.includes(text)) h1.push(text)
  })

  const inlineScripts = $("script:not([src])")
    .map((_, el) => $(el).text())
    .get()
    .join(" ")
  const utmScript = inlineScripts.includes("utm_campaign") && inlineScripts.includes("searchParams")
  const riv = new Set([...fetched.html.matchAll(/"([^"<>]{1,160}\.riv)"/g)].map((m) => m[1])).size

  // structured data
  const types = new Set<string>()
  let bpDesc: string | null = null
  let authorUrl: string | null = null
  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown
    try {
      data = JSON.parse($(el).text())
    } catch {
      return
    }
    const stack: unknown[] = Array.isArray(data) ? [...data] : [data]
    while (stack.length) {
      const o = stack.pop()
      if (Array.isArray(o)) {
        stack.push(...o)
      } else if (o && typeof o === "object") {
        const rec = o as Record<string, unknown>
        const t = rec["@type"]
        for (const tt of Array.isArray(t) ? t : [t]) if (typeof tt === "string") types.add(tt)
        if (t === "BlogPosting") {
          bpDesc = typeof rec.description === "string" ? rec.description : ""
          let au = rec.author
          if (Array.isArray(au)) au = au[0]
          if (au && typeof au === "object") {
            const u = (au as Record<string, unknown>).url
            authorUrl = typeof u === "string" ? u : null
          }
        }
        for (const v of Object.values(rec)) if (v && typeof v === "object") stack.push(v)
      }
    }
  })

  // main body: Framer's rich text block, or an article/main element elsewhere
  let body = $('div[data-framer-name="Content"][data-framer-component-type="RichTextContainer"]').first()
  if (!body.length) body = $("article").first()
  if (!body.length && type === "Blog") body = $("main").first()
  const hasBody = body.length > 0

  // images, deduped by address because breakpoints repeat them
  const imgs = new Map<string, boolean>()
  $("img").each((_, el) => {
    const src = ($(el).attr("src") ?? "").split("?")[0]
    if (!src) return
    const alt = ($(el).attr("alt") ?? "").trim()
    imgs.set(src, imgs.get(src) || Boolean(alt))
  })
  const unresized = new Set<string>()
  if (hasBody) {
    body.find("img").each((_, el) => {
      const src = $(el).attr("src") ?? ""
      if (
        src.includes("framerusercontent.com/images/") &&
        !/[?&](scale-down-to|width|height)=/.test(src) &&
        !$(el).attr("srcset")
      ) {
        unresized.add(src.split("?")[0])
      }
    })
  }

  // links
  const out = new Set<string>()
  let emptyLinks = 0
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? ""
    if (/^https?:\/\/\s*$/.test(href)) emptyLinks++
    const p = normPath(href, url, host)
    if (p && p !== path) out.add(p)
  })
  const extBody = new Set<string>()
  if (hasBody) {
    body.find("a[href]").each((_, el) => {
      const h = ($(el).attr("href") ?? "").trim()
      if (normPath(h, url, host)) return
      if (h.startsWith("http")) extBody.add(h)
    })
  }

  $("script, style, noscript").remove()
  const textSource = type === "Blog" && hasBody ? body : $("body").length ? $("body") : $.root()
  const text = spacedText($, textSource)

  return {
    url,
    path,
    type,
    status: fetched.status,
    title,
    desc,
    canonical,
    noindex: robots.includes("noindex"),
    h1,
    utmScript,
    riv,
    schema: [...types].sort(),
    bpDesc,
    authorUrl,
    imgTotal: imgs.size,
    imgNoAlt: [...imgs.values()].filter((v) => !v).length,
    imgUnresized: unresized.size,
    emptyLinks,
    out: [...out].sort(),
    extBody: [...extBody].sort(),
    inAll: [],
    text,
  }
}

export type SitemapResult = { urls: string[]; lastmod: number; total: number }

/** Reads sitemap.xml, following one level of sitemap index. */
export async function readSitemap(
  sitemapUrl: string,
  base: string,
  host: string,
  config: AuditConfig,
): Promise<SitemapResult> {
  const locs: string[] = []
  let lastmod = 0
  const load = async (url: string, depth: number) => {
    const res = await publicFetch(url, { headers: HEADERS, signal: AbortSignal.timeout(25_000) })
    if (!res.ok) return
    const xml = await res.text()
    if (/<sitemapindex/i.test(xml) && depth === 0) {
      const children = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => m[1]).slice(0, 25)
      for (const child of children) await load(child, 1)
      return
    }
    for (const block of xml.match(/<url>[\s\S]*?<\/url>/gi) ?? []) {
      const loc = block.match(/<loc>\s*([^<]+?)\s*<\/loc>/i)?.[1]
      if (!loc) continue
      if (/<lastmod>/i.test(block)) lastmod++
      locs.push(loc.replaceAll("&amp;", "&"))
    }
  }
  try {
    await load(sitemapUrl, 0)
  } catch {
    return { urls: [], lastmod: 0, total: 0 }
  }
  const urls = new Set<string>()
  for (const loc of locs) {
    const p = normPath(loc, base, host)
    if (p == null || isExcluded(p, config)) continue
    urls.add(base + p)
  }
  return { urls: [...urls].sort().slice(0, 300), lastmod, total: locs.length }
}

/** Without a sitemap, follow internal links from the homepage instead. */
export async function discoverUrls(
  base: string,
  host: string,
  config: AuditConfig,
  framer: boolean,
  limit = 300,
) {
  const seen = new Set<string>(["/"])
  const queue = ["/"]
  while (queue.length && seen.size < limit) {
    const batch = queue.splice(0, 6)
    await pool(batch, 6, async (p) => {
      try {
        const fetched = await fetchPage(base + p, framer, 1)
        if (fetched.status !== 200) return
        const $ = cheerio.load(fetched.html)
        $("a[href]").each((_, el) => {
          const q = normPath($(el).attr("href") ?? "", base + p, host)
          if (!q || seen.has(q) || isExcluded(q, config) || seen.size >= limit) return
          if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4)$/i.test(q)) return
          seen.add(q)
          queue.push(q)
        })
      } catch {
        // unreachable pages show up as errors in the main crawl
      }
    })
  }
  return [...seen].sort().map((p) => base + p)
}

export function shingles(text: string, n = 8) {
  const words = text.toLowerCase().match(/[a-z0-9']+/g) ?? []
  const out = new Set<string>()
  for (let i = 0; i + n <= words.length; i++) {
    out.add(createHash("md5").update(words.slice(i, i + n).join(" ")).digest("hex").slice(0, 12))
  }
  return out
}

export async function checkRobots(base: string) {
  try {
    const res = await publicFetch(`${base}/robots.txt`, { headers: HEADERS, signal: AbortSignal.timeout(15_000) })
    const text = await res.text()
    return { status: res.status, sitemapListed: text.toLowerCase().includes("sitemap") }
  } catch {
    return { status: 0, sitemapListed: false }
  }
}

/** Status of a URL without following redirects. */
export async function headStatus(url: string) {
  try {
    const res = await publicFetch(url, {
      headers: HEADERS,
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    })
    await res.body?.cancel()
    return res.status
  } catch {
    return 0
  }
}

export { HEADERS }
