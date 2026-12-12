import {
  isExcluded,
  normPath,
  pageId,
  pageType,
  THRESHOLDS as T,
  type AuditConfig,
} from "./config"
import {
  checkRobots,
  discoverUrls,
  extractPage,
  fetchPage,
  headStatus,
  isFramer,
  pool,
  readSitemap,
  shingles,
} from "./crawl"
import { checkLinks } from "./links"
import { measurePages } from "./perf"
import {
  buildIssues,
  siteIssues,
  sitewideRules,
  type GscOddRow,
  type GscPage,
  type PageFacts,
  type PerfResult,
  type SiteFacts,
} from "./rules"
import type { AuditData, AuditPage } from "./types"

export type GscPageRow = { page: string; clicks: number; impressions: number; position: number }

export type AuditProgress = (stage: string, progress: number) => void | Promise<void>

export type AuditInput = {
  config: AuditConfig
  /** Search Console pages for the period, one row per URL */
  gsc: { range: string; rows: GscPageRow[] } | null
  now?: Date
  onProgress?: AuditProgress
}

export type AuditNotes = {
  fetchErrors: number
  linksChecked: number
  pagesMeasured: number
  speedFailed: number
  foundBy: "sitemap" | "links"
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

function loadGsc(rows: GscPageRow[], base: string, host: string) {
  const byPath: Record<string, { c: number; i: number; pw: number }> = {}
  const odd: GscOddRow[] = []
  for (const r of rows) {
    const variant = r.page.includes("?") || r.page.includes("#")
    if (variant) odd.push({ page: r.page, impressions: r.impressions })
    const p = normPath(r.page.split("#")[0].split("?")[0], base, host)
    if (p == null) continue
    const cur = (byPath[p] ??= { c: 0, i: 0, pw: 0 })
    if (variant) continue
    cur.c += r.clicks
    cur.i += r.impressions
    cur.pw += r.position * r.impressions
  }
  const out: Record<string, GscPage> = {}
  for (const [p, v] of Object.entries(byPath)) {
    out[p] = { c: v.c, i: v.i, p: v.i ? Math.round((v.pw / v.i) * 100) / 100 : null }
  }
  return { byPath: out, odd }
}

export async function runAudit({ config, gsc, now = new Date(), onProgress }: AuditInput) {
  const report = async (stage: string, progress: number) => {
    await onProgress?.(stage, Math.round(progress))
  }

  // 1. Find the site's real address (e.g. the www version) and platform
  await report("Opening the website", 2)
  const home = await fetchPage(config.site, false, 2)
  if (home.status >= 400) throw new Error(`The homepage returned ${home.status}.`)
  const origin = new URL(home.finalUrl).origin
  const base = origin
  const host = new URL(origin).hostname
  const framer = isFramer(home.html)

  // 2. Which pages to check
  await report("Reading the sitemap", 4)
  const sitemap = await readSitemap(config.sitemap || `${base}/sitemap.xml`, base, host, config)
  let urls = sitemap.urls
  let foundBy: AuditNotes["foundBy"] = "sitemap"
  if (!urls.length) {
    await report("No sitemap, following links instead", 5)
    urls = await discoverUrls(base, host, config, framer)
    foundBy = "links"
  }
  if (!urls.length) throw new Error("Couldn't find any pages to check.")

  // 3. Visit every page
  const pages: Record<string, PageFacts> = {}
  const texts: Record<string, string> = {}
  let fetchErrors = 0
  let visited = 0
  await pool(urls, 6, async (url) => {
    const path = normPath(url, base, host) ?? "/"
    try {
      const fetched = await fetchPage(url, framer)
      const { text, ...facts } = extractPage(url, fetched, host, config)
      pages[facts.path] = facts
      texts[facts.path] = text
    } catch (e) {
      fetchErrors++
      pages[path] = emptyFacts(url, path, config, e)
    }
    visited++
    await report(`Checking pages (${visited} of ${urls.length})`, 6 + (visited / urls.length) * 50)
  })

  // 4. Compare pages with each other
  await report("Comparing pages", 58)
  for (const [p, f] of Object.entries(pages)) {
    for (const q of f.out) pages[q]?.inAll.push(p)
  }
  const groups: Record<string, [string, Set<string>][]> = {}
  for (const [p, text] of Object.entries(texts)) {
    const g = pages[p].type === "Blog" ? "blog" : "page"
    ;(groups[g] ??= []).push([p, shingles(text)])
  }
  for (const items of Object.values(groups)) {
    for (const [p, a] of items) {
      if (a.size < 40) continue
      let best = 0
      let who: string | null = null
      for (const [q, b] of items) {
        if (q === p || !b.size) continue
        let shared = 0
        for (const s of a) if (b.has(s)) shared++
        const share = shared / a.size
        if (share > best) {
          best = share
          who = q
        }
      }
      pages[p].dupShare = Math.round(best * 1000) / 1000
      pages[p].dupWith = who
    }
  }
  const h1Count = new Map<string, number>()
  for (const f of Object.values(pages)) for (const h of f.h1) h1Count.set(h, (h1Count.get(h) ?? 0) + 1)
  const sharedH1 = [...h1Count].filter(([, n]) => n >= T.sharedH1Pages).map(([h]) => h)

  // 5. Search Console: old URLs that now 404
  const { byPath: gscByPath, odd } = gsc ? loadGsc(gsc.rows, base, host) : { byPath: null, odd: [] }
  const retired: SiteFacts["retired"] = []
  if (gscByPath) {
    await report("Checking old URLs from Search Console", 60)
    const candidates = Object.entries(gscByPath).filter(
      ([p, v]) => !pages[p] && v.i >= T.retiredMinImpr && !isExcluded(p, config),
    )
    await pool(candidates, 12, async ([p, v]) => {
      const status = await headStatus(base + p)
      if (status === 404 || status === 410) retired.push({ path: p, impressions: v.i, clicks: v.c, status })
    })
    retired.sort((a, b) => b.impressions - a.impressions)
  }
  const robots = await checkRobots(base)

  // 6. Links
  await report("Checking links", 62)
  const external = new Map<string, string[]>()
  const internal = new Map<string, string[]>()
  for (const [p, f] of Object.entries(pages)) {
    for (const u of f.extBody) external.set(u, [...(external.get(u) ?? []), p])
    for (const q of new Set(f.out)) {
      if (!pages[q] && !isExcluded(q, config)) internal.set(q, [...(internal.get(q) ?? []), p])
    }
  }
  const links = await checkLinks(external, internal, base, (done, total) =>
    report(`Checking links (${done} of ${total})`, 62 + (done / Math.max(total, 1)) * 13),
  )

  // 7. Page speed on a sample, one or two per template
  await report("Measuring page speed", 76)
  const order = ["Home", "Service", "Service", "Hire", "Landing", "Index", "Blog", "Case study"]
  const byType: Record<string, string[]> = {}
  for (const p of Object.keys(pages).sort()) {
    if (pages[p].status === 200) (byType[pages[p].type] ??= []).push(p)
  }
  if (gscByPath) {
    for (const list of Object.values(byType)) {
      list.sort((a, b) => (gscByPath[b]?.i ?? 0) - (gscByPath[a]?.i ?? 0))
    }
  }
  const sample: string[] = []
  const used = new Set<string>()
  for (const t of order) {
    const pick = byType[t]?.find((p) => !used.has(p))
    if (pick) {
      used.add(pick)
      sample.push(base + (pick === "/" ? "/" : pick))
    }
  }
  const speed = await measurePages(sample, (done, total) =>
    report(`Measuring page speed (${done} of ${total})`, 76 + (done / Math.max(total, 1)) * 20),
  )
  const perf: Record<string, PerfResult> = {}
  for (const [url, m] of Object.entries(speed.results)) {
    const p = normPath(url, base, host)
    if (p) perf[p] = m
  }
  const samplesByType: Record<string, PerfResult & { path: string }> = {}
  for (const [p, m] of Object.entries(perf)) {
    const t = pages[p]?.type
    if (t && !samplesByType[t]) samplesByType[t] = { ...m, path: p }
  }

  // 8. Score
  await report("Scoring", 98)
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  const site: SiteFacts = {
    host,
    base,
    framer,
    month: monthKey,
    homeTitle: pages["/"]?.title ?? "",
    homeDesc: pages["/"]?.desc ?? "",
    sharedH1,
    sitemapTotal: sitemap.total,
    sitemapLastmod: sitemap.lastmod,
    robots,
    retired,
    pages,
  }
  const rules = sitewideRules(site)
  const usedSitewide = new Set<string>()
  const pagesOut: AuditPage[] = []
  for (const p of Object.keys(pages).sort()) {
    const f = pages[p]
    const issues = buildIssues(p, f, site, gscByPath, links, perf, samplesByType)
    for (const i of issues) if ("sw" in i) usedSitewide.add(i.sw)
    const g = gscByPath?.[p]
    pagesOut.push({
      id: pageId(p),
      path: p,
      type: f.type,
      title: f.title,
      gsc: g ? { c: g.c, i: g.i, p: g.p ?? 0 } : null,
      facts: {
        inbound: new Set(f.inAll).size,
        weight: perf[p] ? `${perf[p].mb.toFixed(1)} MB` : "Unknown",
        alt: `${f.imgNoAlt} / ${f.imgTotal}`,
      },
      meta: {
        d: f.desc,
        h1: f.h1,
        generic: Boolean(f.desc) && p !== "/" && f.desc.toLowerCase() === site.homeDesc.toLowerCase(),
      },
      issues,
    })
  }
  const siteLevel = siteIssues(site, odd, (p) => isExcluded(p, config))
  if (siteLevel.length) {
    pagesOut.unshift({
      id: "site",
      path: "Site settings",
      type: "Site",
      title: "Redirects, sitemap and robots.txt",
      gsc: null,
      facts: { inbound: null, weight: "Unknown", alt: "Unknown" },
      meta: { d: "", h1: [], generic: false },
      issues: siteLevel,
    })
  }

  const data: AuditData = {
    audit: {
      site: host,
      month: MONTHS[now.getMonth()],
      monthKey,
      date: `${now.getDate()} ${MONTHS[now.getMonth()].slice(0, 3)} ${now.getFullYear()}`,
      gscRange: gsc?.range || null,
      scoped: urls.length,
    },
    sitewide: Object.fromEntries(Object.entries(rules).filter(([k]) => usedSitewide.has(k))),
    pages: pagesOut,
  }
  const notes: AuditNotes = {
    fetchErrors,
    linksChecked: links.checked,
    pagesMeasured: Object.keys(perf).length,
    speedFailed: speed.failed,
    foundBy,
  }
  return { data, notes }
}

function emptyFacts(url: string, path: string, config: AuditConfig, error: unknown): PageFacts {
  return {
    url,
    path,
    type: pageType(path, config),
    status: 0,
    error: error instanceof Error ? error.message.slice(0, 200) : "No response",
    title: "",
    desc: "",
    canonical: "",
    noindex: false,
    h1: [],
    utmScript: false,
    riv: 0,
    schema: [],
    bpDesc: null,
    authorUrl: null,
    imgTotal: 0,
    imgNoAlt: 0,
    imgUnresized: 0,
    emptyLinks: 0,
    out: [],
    extBody: [],
    inAll: [],
  }
}
