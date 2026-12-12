/**
 * The rest of the sample data: audits, index checks, competitors, Bing,
 * saved research, notifications and people. Called by seed.ts after the
 * search data, so every page has something to show. Deterministic.
 */
import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"
import { subDays, subWeeks, startOfWeek } from "date-fns"
import { bulkInsert, runBatch } from "../src/db/bulk"
import { db } from "../src/db"
import {
  appUsers,
  auditDone,
  auditRuns,
  betaWaitlist,
  bingAiImports,
  bingAiRows,
  bingSearchStats,
  competitorKeywords,
  competitorSnapshots,
  competitors,
  connections,
  googleCredentials,
  imports,
  indexPages,
  indexRuns,
  notifications,
  seoDataConnections,
  seoResearchRuns,
  syncRuns,
  workspaces,
} from "../src/db/schema"
import { upsertFacts, type Fact } from "../src/db/facts"
import { toISO, latestCompleteDate } from "../src/lib/dates"
import { encryptSecret } from "../src/lib/google/crypto"
import { normalizeResults } from "../src/lib/dataforseo/api"
import type { ResearchInput } from "../src/lib/dataforseo/types"
import { buildIssues, sitewideRules, siteIssues, type PageFacts, type SiteFacts, type LinkReport } from "../src/lib/audit/rules"
import { pageId } from "../src/lib/audit/config"
import { summarize } from "../src/lib/audit/score"
import type { AuditData, AuditPage } from "../src/lib/audit/types"

let seed = 20261011
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const pick = <T,>(list: readonly T[]) => list[Math.floor(rand() * list.length)]

const WS = "ws_main"
const DOMAIN = "brightpath.io"
const SITE = `https://${DOMAIN}`
const END = latestCompleteDate()
const daysAgo = (n: number) => subDays(new Date(), n)

const PAGES = [
  "/",
  "/pricing",
  "/features/rank-tracking",
  "/features/ai-search",
  "/features/site-audits",
  "/compare/alternatives",
  "/blog",
  "/blog/seo-analytics-dashboard",
  "/blog/track-ai-traffic-ga4",
  "/blog/search-console-api",
  "/blog/geo-optimization-guide",
  "/blog/technical-seo-audit",
  "/blog/striking-distance-keywords",
  "/blog/core-web-vitals-for-marketers",
  "/blog/organic-ctr-benchmarks",
  "/blog/keyword-cannibalization",
  "/blog/seo-reporting-template",
  "/blog/llm-seo-strategy",
  "/case-studies/northwind",
  "/case-studies/fernhill",
  "/about",
  "/contact",
  "/privacy",
]

const QUERIES = [
  "seo analytics dashboard",
  "how to track ai traffic",
  "search console api guide",
  "ga4 organic report",
  "best rank tracking tool",
  "what is geo optimization",
  "chatgpt referral traffic",
  "seo reporting template",
  "perplexity citations seo",
  "core web vitals checker",
  "brightpath pricing",
  "technical seo audit checklist",
  "llm seo strategy",
  "backlink monitoring",
  "organic ctr benchmarks",
]

export async function seedExtras(ownerEmail: string) {
  await connectSources(ownerEmail)
  await seedBing()
  await seedBingAi()
  await seedAudits()
  await seedIndexing()
  await seedCompetitors()
  await seedResearch(ownerEmail)
  await seedNotifications(ownerEmail)
  await seedPeople()
}

/** Show the sources as connected and updating every morning. */
async function connectSources(ownerEmail: string) {
  // These placeholders let saved index checks render in the local demo.
  // They cannot authenticate with Google.
  await db.insert(googleCredentials).values({
    workspaceId: WS,
    email: ownerEmail,
    encryptedTokens: encryptSecret({ access_token: "demo-only-invalid-token", expiry_date: Date.now() + 365 * 86_400_000 }),
    scopes: ["https://www.googleapis.com/auth/webmasters.readonly", "https://www.googleapis.com/auth/analytics.readonly"],
  })
  await db.update(workspaces).set({ bingSiteUrl: `${SITE}/`, icon: "🧭", color: "violet" }).where(eq(workspaces.id, WS))
  await db.update(workspaces).set({ icon: "🧪", color: "emerald" }).where(eq(workspaces.id, "ws_second"))
  await db
    .update(connections)
    .set({ status: "connected", lastSyncedAt: daysAgo(0) })
    .where(eq(connections.workspaceId, WS))
  await db.insert(connections).values({
    id: "conn_brightpath_bing",
    workspaceId: WS,
    provider: "bing",
    status: "connected",
    config: {},
    lastSyncedAt: daysAgo(0),
  })

  const runs: (typeof syncRuns.$inferInsert)[] = []
  for (let day = 0; day < 4; day++) {
    for (const provider of ["gsc", "ga4", "bing"]) {
      const started = subDays(new Date(), day)
      started.setUTCHours(1, provider === "gsc" ? 0 : provider === "ga4" ? 2 : 4, 0, 0)
      const failed = day === 2 && provider === "bing"
      runs.push({
        workspaceId: WS,
        connectionId: `conn_brightpath_${provider}`,
        provider,
        startedAt: started,
        finishedAt: new Date(started.getTime() + 40_000),
        status: failed ? "error" : "success",
        rowsWritten: failed ? 0 : Math.round(300 + rand() * 1800),
        rowsSkipped: failed ? 0 : Math.round(rand() * 12),
        dateFrom: toISO(subDays(END, 3)),
        dateTo: toISO(END),
        error: failed ? "Bing took too long to answer. It will try again tomorrow." : null,
      })
    }
  }
  await runBatch(bulkInsert(syncRuns, runs))

  await db.insert(imports).values([
    { id: "imp_rankings", workspaceId: WS, filename: "semrush-positions-oct.csv", target: "rankings", rowsImported: 214, rowsSkipped: 3, createdAt: daysAgo(6) },
    { id: "imp_backlinks", workspaceId: WS, filename: "ahrefs-backlinks.csv", target: "backlinks", rowsImported: 70, rowsSkipped: 0, createdAt: daysAgo(13) },
  ])
}

/** Bing: daily totals plus weekly searches and pages. */
async function seedBing() {
  const facts: Fact[] = []
  for (let i = 0; i < 180; i++) {
    const d = subDays(END, i)
    const weekend = [0, 6].includes(d.getDay()) ? 0.65 : 1
    const growth = 1 + ((180 - i) / 180) * 0.4
    const clicks = Math.round(58 * growth * weekend * (0.85 + rand() * 0.3))
    const impressions = Math.round(clicks * (26 + rand() * 8))
    const base = { workspaceId: WS, channelId: "bing_search", date: toISO(d), source: "bing" as const }
    facts.push({ ...base, metricKey: "bing_clicks", value: clicks }, { ...base, metricKey: "bing_impressions", value: impressions })
  }
  for (let i = 0; i < facts.length; i += 400) await upsertFacts(facts.slice(i, i + 400))

  const rows: (typeof bingSearchStats.$inferInsert)[] = []
  for (let w = 0; w < 26; w++) {
    const date = toISO(startOfWeek(subWeeks(END, w), { weekStartsOn: 6 }))
    const scale = 1 + ((26 - w) / 26) * 0.4
    QUERIES.forEach((key, i) => {
      const clicks = Math.round((60 / (i + 1.5)) * scale * (0.8 + rand() * 0.4))
      rows.push({ workspaceId: WS, dimension: "query", key, date, clicks, impressions: Math.round(clicks * (20 + rand() * 30) + 40), position: Math.max(1, 2 + i * 1.3 + (rand() - 0.5) * 2) })
    })
    PAGES.slice(0, 16).forEach((path, i) => {
      const clicks = Math.round((90 / (i + 1.4)) * scale * (0.8 + rand() * 0.4))
      rows.push({ workspaceId: WS, dimension: "page", key: SITE + path, date, clicks, impressions: Math.round(clicks * (22 + rand() * 20) + 30), position: Math.max(1, 3 + i * 1.1 + (rand() - 0.5) * 2) })
    })
  }
  await runBatch(bulkInsert(bingSearchStats, rows))
}

/** Bing's AI Performance exports: pages twice (for a comparison), queries and daily. */
async function seedBingAi() {
  const period = (from: number, to: number) => ({ periodFrom: toISO(subDays(END, from)), periodTo: toISO(subDays(END, to)) })
  const uploads = [
    { id: "bingai_pages_prev", filename: "bing-ai-pages-aug.csv", mode: "page", ...period(59, 30), scale: 0.78 },
    { id: "bingai_pages", filename: "bing-ai-pages-sep.csv", mode: "page", ...period(29, 0), scale: 1 },
    { id: "bingai_queries", filename: "bing-ai-queries-sep.csv", mode: "query", ...period(29, 0), scale: 1 },
    { id: "bingai_daily", filename: "bing-ai-daily-sep.csv", mode: "daily", ...period(29, 0), scale: 1 },
  ]
  const intents = ["Informational", "Commercial", "Navigational"]
  const topics = ["SEO reporting", "AI search", "Technical SEO", "Analytics"]
  for (const [n, u] of uploads.entries()) {
    await db.insert(bingAiImports).values({ id: u.id, workspaceId: WS, filename: u.filename, mode: u.mode, periodFrom: u.periodFrom, periodTo: u.periodTo, importedAt: daysAgo(30 - n) })
    const rows: (typeof bingAiRows.$inferInsert)[] = []
    if (u.mode === "page") {
      PAGES.slice(0, 14).forEach((path, i) => {
        const total = Math.round((340 / (i + 1.2)) * u.scale * (0.8 + rand() * 0.4))
        rows.push({ importId: u.id, url: SITE + path, citations: total, totalCitations: total })
      })
    } else if (u.mode === "query") {
      QUERIES.forEach((query, i) => {
        const total = Math.round((260 / (i + 1.3)) * (0.8 + rand() * 0.4))
        rows.push({ importId: u.id, query, citations: total, totalCitations: total, intent: pick(intents), topic: pick(topics) })
      })
    } else {
      for (let i = 29; i >= 0; i--) {
        rows.push({ importId: u.id, date: toISO(subDays(END, i)), citations: Math.round((40 + (29 - i) * 1.2) * (0.75 + rand() * 0.5)) })
      }
    }
    await runBatch(bulkInsert(bingAiRows, rows))
  }
}

/** Two monthly audits, so the report can show what changed since the last one. */
async function seedAudits() {
  const build = (when: Date, fixed: boolean) => {
    const host = DOMAIN
    const pages: Record<string, PageFacts> = {}
    for (const path of PAGES) {
      const blog = path.startsWith("/blog/")
      const type = path === "/" ? "Home" : path === "/blog" ? "Index" : blog ? "Blog" : path.startsWith("/case-studies/") ? "Case study" : path === "/privacy" ? "Legal" : path.startsWith("/features/") || path === "/pricing" ? "Service" : "Landing"
      const name = path === "/" ? "Brightpath" : path.split("/").pop()!.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase())
      const longTitle = path === "/blog/geo-optimization-guide" || path === "/compare/alternatives"
      pages[path] = {
        url: SITE + path,
        path,
        type,
        status: path === "/blog/llm-seo-strategy" && !fixed ? 404 : 200,
        title: path === "/" ? "Brightpath: SEO analytics for growing teams" : longTitle ? `${name}: the complete, step-by-step guide for marketing teams in 2024 | Brightpath` : `${name} | Brightpath`,
        desc: path === "/about" || (path === "/contact" && !fixed) ? "" : `${name}. Track search, AI referrals and rankings in one place with Brightpath.`,
        canonical: SITE + path,
        noindex: path === "/case-studies/fernhill" && !fixed,
        h1: path === "/features/ai-search" ? ["AI search", "Start free"] : path === "/blog" ? [] : [name],
        utmScript: !fixed && ["/", "/pricing", "/features/rank-tracking"].includes(path),
        riv: 0,
        schema: blog && path !== "/blog/search-console-api" ? ["BlogPosting"] : [],
        bpDesc: blog ? "Brightpath guide" : null,
        authorUrl: blog ? `${SITE}/about` : null,
        imgTotal: blog ? 12 : 6,
        imgNoAlt: path === "/blog/technical-seo-audit" || path === "/case-studies/northwind" ? 8 : 0,
        imgUnresized: path === "/blog/core-web-vitals-for-marketers" ? 7 : 0,
        emptyLinks: path === "/contact" ? 2 : 0,
        out: path === "/" ? PAGES.filter((p) => !p.startsWith("/blog/")) : ["/", "/pricing", "/blog"],
        extBody: [],
        inAll: [],
        dupShare: path === "/blog/seo-reporting-template" ? 0.91 : 0.2,
        dupWith: path === "/blog/seo-reporting-template" ? "/blog/seo-analytics-dashboard" : null,
      }
    }
    for (const [p, f] of Object.entries(pages)) for (const q of f.out) pages[q]?.inAll.push(p)
    const site: SiteFacts = {
      host, base: SITE, framer: false, month: toISO(when).slice(0, 7),
      homeTitle: pages["/"].title, homeDesc: pages["/"].desc, sharedH1: [],
      sitemapTotal: PAGES.length, sitemapLastmod: PAGES.length - 3,
      robots: { status: 200, sitemapListed: fixed },
      retired: fixed ? [] : [{ path: "/blog/old-seo-checklist", impressions: 1840, clicks: 22, status: 404 }],
      pages,
    }
    const gsc = Object.fromEntries(PAGES.map((p, i) => [p, { c: Math.round(900 / (i + 1)), i: Math.round(26000 / (i + 1)), p: 2 + i * 0.9 }]))
    const links: LinkReport = {
      checked: 140, unknown: 2,
      brokenExternal: fixed ? {} : { "https://developers.google.com/old-guide": { status: 404, on: ["/blog/search-console-api"] } },
      brokenInternal: { "/features/keyword-research": { status: 404, on: ["/blog/striking-distance-keywords", "/blog/seo-reporting-template"] } },
    }
    const perf = {
      "/": { mb: 2.1, rivMb: 0, lcp: 2.2 },
      "/pricing": { mb: 1.4, rivMb: 0, lcp: 1.8 },
      "/blog/core-web-vitals-for-marketers": { mb: 6.8, rivMb: 0, lcp: 4.9 },
      "/case-studies/northwind": { mb: 3.2, rivMb: 0, lcp: 2.9 },
    }
    const rules = sitewideRules(site)
    const used = new Set<string>()
    const out: AuditPage[] = []
    for (const p of Object.keys(pages).sort()) {
      const f = pages[p]
      const issues = buildIssues(p, f, site, gsc, links, perf, {})
      for (const i of issues) if ("sw" in i) used.add(i.sw)
      out.push({
        id: pageId(p), path: p, type: f.type, title: f.title, gsc: { c: gsc[p].c, i: gsc[p].i, p: gsc[p].p },
        facts: { inbound: new Set(f.inAll).size, weight: perf[p as keyof typeof perf] ? `${perf[p as keyof typeof perf].mb.toFixed(1)} MB` : "-", alt: `${f.imgNoAlt} / ${f.imgTotal}` },
        meta: { d: f.desc, h1: f.h1, generic: false },
        issues,
      })
    }
    const siteLevel = siteIssues(site, [{ page: `${SITE}/pricing?ref=nav`, impressions: 640 }], () => false)
    if (siteLevel.length) {
      out.unshift({ id: "site", path: "Site settings", type: "Site", title: "Redirects, sitemap and robots.txt", gsc: null, facts: { inbound: null, weight: "-", alt: "-" }, meta: { d: "", h1: [], generic: false }, issues: siteLevel })
    }
    const month = when.toLocaleString("en-US", { month: "long" })
    const data: AuditData = {
      audit: { site: host, month, monthKey: toISO(when).slice(0, 7), date: `${when.getDate()} ${month.slice(0, 3)} ${when.getFullYear()}`, gscRange: "Last 3 months", scoped: PAGES.length },
      sitewide: Object.fromEntries(Object.entries(rules).filter(([k]) => used.has(k))),
      pages: out,
    }
    return data
  }

  const runs = [
    { id: "audit_prev", when: daysAgo(33), fixed: false, origin: "run" },
    { id: "audit_latest", when: daysAgo(3), fixed: true, origin: "scheduled" },
  ]
  for (const r of runs) {
    const data = build(r.when, r.fixed)
    await db.insert(auditRuns).values({
      id: r.id, workspaceId: WS, status: "done", stage: null, progress: 100, origin: r.origin, site: SITE,
      startedAt: r.when, finishedAt: new Date(r.when.getTime() + 4 * 60_000), ...summarize(data), data,
    })
  }
  await db.insert(auditDone).values([
    { workspaceId: WS, issueKey: "contact:desc", doneAt: daysAgo(1) },
    { workspaceId: WS, issueKey: "about:desc", doneAt: daysAgo(1) },
  ])
}

/** One finished index check: most pages on Google, a few that need work. */
async function seedIndexing() {
  const checked = daysAgo(1)
  await db.insert(indexRuns).values({
    id: "index_latest", workspaceId: WS, status: "done", total: PAGES.length + 4, checked: PAGES.length + 4,
    startedAt: checked, finishedAt: new Date(checked.getTime() + 90_000),
    sitemaps: [
      { path: `${SITE}/sitemap.xml`, lastSubmitted: toISO(daysAgo(40)), lastDownloaded: toISO(daysAgo(1)), isPending: false, errors: 0, warnings: 1, submitted: PAGES.length },
      { path: `${SITE}/blog/sitemap.xml`, lastSubmitted: toISO(daysAgo(40)), lastDownloaded: toISO(daysAgo(2)), isPending: false, errors: 0, warnings: 0, submitted: 11 },
    ],
  })
  const special: Record<string, Partial<typeof indexPages.$inferInsert>> = {
    "/blog/llm-seo-strategy": { verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", previousVerdict: "PASS", previousCoverageState: "Submitted and indexed", droppedAt: daysAgo(1) },
    "/blog/keyword-cannibalization": { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" },
    "/case-studies/fernhill": { verdict: "FAIL", coverageState: "Excluded by 'noindex' tag" },
    "/privacy": { verdict: "NEUTRAL", coverageState: "Alternate page with proper canonical tag" },
  }
  const extra = ["/blog/old-seo-checklist", "/features/keyword-research", "/blog/2023-seo-trends", "/careers"]
  const rows = [...PAGES, ...extra].map((path) => {
    const s = special[path]
    const old = extra.includes(path)
    const coverage = s?.coverageState ?? (old ? (path === "/careers" ? "URL is unknown to Google" : path.includes("2023") ? "Page with redirect" : "Not found (404)") : "Submitted and indexed")
    return {
      workspaceId: WS, url: SITE + path, inSitemap: !old || path === "/careers",
      verdict: s?.verdict ?? (coverage === "Submitted and indexed" ? "PASS" : coverage.includes("redirect") ? "NEUTRAL" : "FAIL"),
      coverageState: coverage, robotsTxtState: "ALLOWED", indexingState: "INDEXING_ALLOWED", pageFetchState: "SUCCESSFUL",
      lastCrawlTime: daysAgo(Math.round(rand() * 20)).toISOString(), googleCanonical: SITE + path, userCanonical: SITE + path,
      inspectionLink: "https://search.google.com/search-console", checkedAt: checked,
      previousVerdict: s?.previousVerdict ?? null, previousCoverageState: s?.previousCoverageState ?? null, droppedAt: s?.droppedAt ?? null,
    }
  })
  await runBatch(bulkInsert(indexPages, rows))
}

/** Three rivals with two monthly Semrush files each. */
async function seedCompetitors() {
  const rivals = [
    { id: "comp_rankly", name: "Rankly", domain: "rankly.com", strength: 1.6, authority: 48, refs: 3120 },
    { id: "comp_metricmint", name: "MetricMint", domain: "metricmint.io", strength: 0.9, authority: 37, refs: 1240 },
    { id: "comp_serpwise", name: "SerpWise", domain: "serpwise.co", strength: 0.6, authority: 31, refs: 860 },
  ]
  for (const r of rivals) {
    await db.insert(competitors).values({ id: r.id, workspaceId: WS, name: r.name, domain: r.domain, createdAt: daysAgo(90) })
    for (const [n, age] of [40, 9].entries()) {
      const snapshotId = `${r.id}_${n}`
      const keywords = QUERIES.filter(() => rand() < 0.85).map((keyword, i) => {
        const position = Math.max(1, Math.round((3 + i * 2.2) / r.strength + (rand() - 0.5) * 6 - n))
        const volume = Math.round(400 + rand() * 4000)
        return {
          snapshotId, keyword, position, previousPosition: n ? position + Math.round((rand() - 0.4) * 5) : null, volume,
          difficulty: Math.round(20 + rand() * 50), url: `https://${r.domain}/${keyword.replaceAll(" ", "-")}`,
          traffic: Math.round(volume * (position <= 3 ? 0.2 : position <= 10 ? 0.05 : 0.005)), intent: pick(["informational", "commercial"]),
        }
      })
      await db.insert(competitorSnapshots).values({
        id: snapshotId, competitorId: r.id, date: toISO(subDays(END, age)), filename: `${r.domain}-organic-${n ? "oct" : "sep"}.csv`,
        keywordsCount: Math.round(2400 * r.strength * (1 + n * 0.06)), traffic: Math.round(18000 * r.strength * (1 + n * 0.08)),
        authorityScore: r.authority + n, referringDomains: r.refs + n * 40, importedAt: subDays(new Date(), age),
      })
      await runBatch(bulkInsert(competitorKeywords, keywords))
    }
  }
}

/** A DataForSEO account (with a fake login) and some saved research. */
async function seedResearch(ownerEmail: string) {
  const domain = DOMAIN
  const rules = [{ cost_type: "per_request", cost: 0.01 }, { cost_type: "per_result", cost: 0.0001 }]
  const prices = { keywords: rules, competitors: rules, backlinks: [{ cost_type: "per_request", cost: 0.02 }, { cost_type: "per_result", cost: 0.00003 }], serp: [{ cost_type: "per_request", cost: 0.002 }] }
  const connectionId = "conn_sample_dataforseo"
  await db.insert(seoDataConnections).values({
    id: connectionId, workspaceId: WS, ownerEmail,
    encryptedCredentials: encryptSecret({ login: "research@example.com", password: "not-a-real-password" }), login: "research@example.com",
    balance: 42.18, prices, dailyLimitMicros: 2_000_000, checkedAt: new Date(),
  })

  const base: Omit<ResearchInput, "kind" | "target"> = { locationCode: 2840, languageCode: "en", device: "desktop", limit: 100 }
  const words = ["seo dashboard", "rank tracker", "seo reporting", "ai search tracking", "search console", "keyword tracking", "site audit", "backlink checker", "seo analytics", "ga4 seo", "serp tracker", "content audit"]
  const mods = ["", " tool", " software", " free", " pricing", " template", " alternative", " checklist", " guide", " api", " examples"]
  const intents = ["commercial", "transactional", "informational", "navigational"]
  const seen = new Set<string>()
  const keywordItems = Array.from({ length: 120 }, () => {
    let keyword = ""
    do keyword = pick(words) + pick(mods); while (seen.has(keyword))
    seen.add(keyword)
    const rank = Math.max(1, Math.round(rand() ** 1.6 * 60))
    const volume = Math.round(50 + rand() ** 3 * 9000)
    const before = rand() < 0.15 ? null : Math.max(1, rank + Math.round((rand() - 0.5) * 8))
    const trend = Array.from({ length: 12 }, (_, i) => ({ year: i < 3 ? 2025 : 2026, month: ((i + 9) % 12) + 1, search_volume: Math.round(volume * (0.7 + rand() * 0.6)) }))
    return {
      keyword_data: { keyword, keyword_info: { search_volume: volume, cpc: Math.round(rand() * 900) / 100, monthly_searches: trend },
        keyword_properties: { keyword_difficulty: Math.round(rand() * 90) }, search_intent_info: { main_intent: pick(intents) } },
      ranked_serp_element: { last_updated_time: `${toISO(daysAgo(2))} 09:00:00 +00:00`, serp_item: { type: "organic", rank_group: rank, rank_absolute: rank + 2,
        etv: Math.round(volume * (rank <= 3 ? 0.25 : rank <= 10 ? 0.05 : 0.005) * 10) / 10, url: SITE + pick(PAGES.slice(0, 16)),
        rank_changes: { previous_rank_absolute: before === null ? null : before + 2, is_new: before === null } } },
    }
  })
  const keywords = normalizeResults("keywords", { total_count: 1842, metrics: { organic: { count: 1842, etv: 5120.4, pos_1: 52, pos_2_3: 98, pos_4_10: 244, pos_11_20: 310, pos_21_30: 260, pos_31_40: 220, pos_41_50: 180, pos_51_60: 140, pos_61_70: 110, pos_71_80: 90, pos_81_90: 78, pos_91_100: 60, is_up: 164, is_down: 71, is_new: 33, is_lost: 12 } }, items: keywordItems })

  const rivals = ["rankly.com", "metricmint.io", "serpwise.co", "trackfox.com", "seolens.net", "growthlane.co", "datadash.io", "rankrise.com", "funnelfox.co", "northstar-seo.com", "clearrank.io", "pageproof.co"]
  const competitorResult = normalizeResults("competitors", { total_count: 24, items: [
    { domain, intersections: 1842, avg_position: 24.8, full_domain_metrics: { organic: { etv: 5120, count: 1842, pos_1: 52, pos_2_3: 98, pos_4_10: 244 } } },
    ...rivals.map((d, i) => ({ domain: d, intersections: Math.round(600 / (1 + i * 0.45)), avg_position: Math.round((12 + rand() * 20) * 10) / 10,
      full_domain_metrics: { organic: { etv: Math.round(800 + rand() ** 2 * 40000), count: Math.round(900 + rand() * 9000), pos_1: Math.round(rand() * 80), pos_2_3: Math.round(rand() * 150), pos_4_10: Math.round(rand() * 500) } } })),
  ] })

  const sites = ["marketingweekly.com", "saaslist.io", "growthblog.net", "startupresources.org", "analyticsdigest.co", "seotools-review.com", "agencyhub.io", "contentcraft.blog", "techreview.io", "martechnews.net", "wordpressguides.com", "freelancerhub.co", "podcastnotes.fm", "conferencespeakers.org", "uxdigest.com"]
  const anchors = ["Brightpath", "brightpath.io", "https://brightpath.io/", "SEO dashboard", "this tool", "rank tracking", ""]
  const backlinks = normalizeResults("backlinks", { total_count: 128, items: Array.from({ length: 60 }, (_, i) => {
    const site = i < sites.length ? sites[i] : `site${i}.${pick(["com", "net", "io", "org"])}`
    const month = Math.floor(rand() * 14)
    const date = new Date(Date.UTC(2026, 9 - month, 1 + Math.floor(rand() * 27)))
    const anchor = pick(anchors)
    return {
      domain_from: site, url_from: `https://${site}/${pick(["blog", "resources", "tools", "reviews"])}/${pick(["best-seo-tools", "case-study", "guide", "list-2026"])}`,
      url_to: SITE + pick(PAGES.slice(0, 8)), page_from_title: pick(["The 20 best SEO tools for 2026", "How we doubled organic signups", "Our favourite tools", "SEO dashboards compared", "Resources for startups", "Tracking AI search traffic"]),
      domain_from_rank: Math.round(80 + rand() ** 1.5 * 700), dofollow: rand() > 0.3, first_seen: date.toISOString().replace("T", " ").slice(0, 19) + " +00:00",
      last_seen: `${toISO(daysAgo(4))} 12:00:00 +00:00`, is_new: month < 1, item_type: rand() < 0.08 ? "image" : rand() < 0.05 ? "redirect" : "anchor",
      text_pre: anchor ? pick(["Ranked third,", "We switched to", "For reporting,", "According to"]) : null, anchor,
      text_post: anchor ? pick(["is the easiest dashboard we tried.", "to track rankings.", "had the clearest reports.", "shared the numbers."]) : null,
    }
  }) })

  const serp = normalizeResults("serp", { se_results_count: 1840000, check_url: "https://www.google.com/search?q=seo+dashboard&gl=us", datetime: `${toISO(daysAgo(2))} 09:14:00 +00:00`, items: [
    { type: "ai_overview", rank_absolute: 1, items: [{ text: "An SEO dashboard brings rankings, traffic and technical health into one view. Popular options include Brightpath, Rankly and MetricMint.", references: [{ domain, url: `${SITE}/blog/seo-analytics-dashboard`, title: "SEO analytics dashboard guide" }, { domain: "rankly.com", url: "https://rankly.com/dashboard", title: "Dashboard" }, { domain: "metricmint.io", url: "https://metricmint.io/blog/seo-kpis", title: "SEO KPIs" }] }] },
    { type: "organic", rank_absolute: 2, rank_group: 1, domain: "rankly.com", url: "https://rankly.com/dashboard", title: "SEO Dashboard | Rankly", description: "Every ranking in one place." },
    { type: "organic", rank_absolute: 3, rank_group: 2, domain, url: `${SITE}/blog/seo-analytics-dashboard`, title: "How to build an SEO analytics dashboard | Brightpath", description: "Search, AI referrals and rankings in one view." },
    { type: "people_also_ask", rank_absolute: 4, items: [{ title: "What should an SEO dashboard include?" }, { title: "Is Looker Studio good for SEO reporting?" }, { title: "How do I track AI search traffic?" }, { title: "What is a good organic CTR?" }] },
    { type: "organic", rank_absolute: 5, rank_group: 3, domain: "metricmint.io", url: "https://metricmint.io/", title: "MetricMint | Marketing Analytics" },
    { type: "video", rank_absolute: 6, items: [{ title: "Build an SEO dashboard in 10 minutes", url: "https://www.youtube.com/watch?v=1", source: "YouTube" }] },
    { type: "organic", rank_absolute: 7, rank_group: 4, domain: "serpwise.co", url: "https://serpwise.co/seo-reporting", title: "SEO Reporting Software | SerpWise" },
    { type: "organic", rank_absolute: 8, rank_group: 5, domain, url: `${SITE}/features/rank-tracking`, title: "Rank Tracking | Brightpath" },
    { type: "organic", rank_absolute: 9, rank_group: 6, domain: "trackfox.com", url: "https://trackfox.com/", title: "TrackFox: Rank Tracker" },
    { type: "related_searches", rank_absolute: 10, items: ["seo dashboard template", "free seo dashboard", "looker studio seo dashboard", "seo kpi dashboard", "ai search tracking tool"] },
  ] })

  const runs: { input: ResearchInput; result: ReturnType<typeof normalizeResults>; cost: number; daysAgo: number; savedName?: string }[] = [
    { input: { ...base, kind: "keywords", target: domain }, result: keywords, cost: 22000, daysAgo: 2 },
    { input: { ...base, kind: "keywords", target: domain }, result: keywords, cost: 22000, daysAgo: 5, savedName: "Feature page keywords" },
    { input: { ...base, kind: "competitors", target: domain, limit: 50 }, result: competitorResult, cost: 15000, daysAgo: 4, savedName: "Who we compete with" },
    { input: { ...base, kind: "backlinks", target: domain, mode: "one_per_domain" }, result: backlinks, cost: 23000, daysAgo: 3 },
    { input: { ...base, kind: "serp", target: "seo dashboard", limit: 10 }, result: serp, cost: 2000, daysAgo: 1, savedName: "\"seo dashboard\" results" },
  ]
  for (const run of runs) {
    const at = subDays(new Date(), run.daysAgo)
    await db.insert(seoResearchRuns).values({
      id: randomUUID(), connectionId, input: run.input, connectionRevision: 1, status: "complete",
      reservedMicros: run.cost, costMicros: run.cost, result: run.result, savedName: run.savedName ?? null,
      savedView: run.savedName && run.input.kind === "keywords" ? { search: "", sort: "volume", direction: "desc", pageUrl: `${SITE}/features/rank-tracking`, filters: { position: "all", intent: "all", difficulty: "all" } } : null,
      createdAt: at, startedAt: at, completedAt: at,
    })
  }
}

async function seedNotifications(ownerEmail: string) {
  const at = (hours: number) => new Date(Date.now() - hours * 3_600_000)
  const [latest] = await db.select().from(auditRuns).where(eq(auditRuns.id, "audit_latest"))
  const [previous] = await db.select().from(auditRuns).where(eq(auditRuns.id, "audit_prev"))
  await db.insert(notifications).values([
    { id: "note_audit", ownerEmail, workspaceId: WS, level: "success", title: "Weekly site audit finished", body: `Score ${latest.avgScore}, up from ${previous.avgScore}. ${latest.openIssues} open issues.`, href: "/audits?run=audit_latest", topic: `audit:${WS}`, createdAt: at(3) },
    { id: "note_index", ownerEmail, workspaceId: WS, level: "warning", title: "A page dropped off Google", body: "/blog/llm-seo-strategy is no longer on Google.", href: "/indexing", topic: `index:${WS}`, createdAt: at(20) },
    { id: "note_rank", ownerEmail, workspaceId: WS, level: "success", title: "Rankings updated", body: "18 keywords checked. 7 moved up, 3 moved down.", href: "/keywords/rankings", createdAt: at(26) },
    { id: "note_bing", ownerEmail, workspaceId: WS, level: "error", title: "Bing didn't update", body: "Bing took too long to answer. It updated the next morning.", href: "/settings/integrations", topic: `sync:${WS}:bing`, createdAt: at(50), readAt: at(40) },
    { id: "note_second", ownerEmail, workspaceId: "ws_second", level: "success", title: "Index check finished", body: "All 42 pages are on Google.", href: "/indexing", createdAt: at(72), readAt: at(60) },
  ])
}

/** Someone else using the app, and a short waitlist to approve. */
async function seedPeople() {
  await db.update(appUsers).set({ name: "Alex Morgan", lastSignInAt: new Date() }).where(eq(appUsers.role, "owner"))
  await db.insert(appUsers).values([
    { email: "sam@northwindlabs.io", role: "member", name: "Sam Rivera", addedAt: daysAgo(20), lastSignInAt: daysAgo(1) },
    { email: "priya@fernhill.studio", role: "member", name: "Priya Shah", addedAt: daysAgo(6), lastSignInAt: daysAgo(3) },
  ])
  await db.insert(betaWaitlist).values([
    { email: "jordan@lumen-coffee.com", name: "Jordan Lee", website: "lumen-coffee.com", joinedAt: daysAgo(1) },
    { email: "maria@casaverde.co", name: "Maria Costa", website: "casaverde.co", joinedAt: daysAgo(2) },
    { email: "tom@harbourlegal.com", name: "Tom Becker", website: "harbourlegal.com", joinedAt: daysAgo(4) },
  ])
}
