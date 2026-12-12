import { eq } from "drizzle-orm"
/**
 * Seeds ~16 months of realistic-looking data so every chart renders before a
 * single API is connected. Deterministic: same seed, same numbers every run.
 *
 *   pnpm db:seed
 */
import { db, dbReady } from "../src/db"
import {
  workspaces,
  appUsers,
  channels,
  connections,
  metricDaily,
  gscQueryDaily,
  gscPageDaily,
  aiReferralDaily,
  keywords,
  keywordRankings,
  backlinkSnapshots,
  contentItems,
  annotations,
  settings,
} from "../src/db/schema"
import {
  CHANNELS,
  AI_SOURCES,
  DEFAULT_AI_REFERRER_PATTERNS,
} from "../src/lib/constants"
import { toISO, latestCompleteDate } from "../src/lib/dates"
import { addDays, subDays, getDay, differenceInCalendarDays } from "date-fns"
import { upsertFacts, type Fact } from "../src/db/facts"
import { seedExtras } from "./seed-extras"
import { seedAiSearch } from "./seed-ai"

/* ---- deterministic RNG ------------------------------------------------ */
function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20260829)
const jitter = (amount = 0.12) => 1 + (rand() - 0.5) * 2 * amount

/* ---- shape of a plausible SEO year ------------------------------------ */
const DAYS = 486 // 16 months
const END = latestCompleteDate()
const START = subDays(END, DAYS - 1)

/** Weekends are quieter for B2B search. */
function weekdayFactor(d: Date) {
  const day = getDay(d)
  if (day === 0) return 0.62
  if (day === 6) return 0.68
  if (day === 1) return 1.08
  return 1
}

/** Steady growth plus a dip around a mid-period "algorithm update". */
function trendFactor(dayIndex: number) {
  const growth = 1 + (dayIndex / DAYS) * 0.85
  const algoDip =
    dayIndex > 300 && dayIndex < 330 ? 0.78 + ((dayIndex - 300) / 30) * 0.2 : 1
  const season = 1 + 0.12 * Math.sin((dayIndex / DAYS) * Math.PI * 2 - 1)
  return growth * algoDip * season
}

const WORKSPACES = [
  {
    id: "ws_main",
    name: "Brightpath",
    slug: "brightpath",
    domain: "brightpath.io",
    gscProperty: "sc-domain:brightpath.io",
    ga4PropertyId: "312445678",
    rankProvider: "ahrefs",
    isDefault: true,
    scale: 1,
  },
  {
    id: "ws_second",
    name: "Northwind Labs",
    slug: "northwind",
    domain: "northwindlabs.io",
    gscProperty: "sc-domain:northwindlabs.io",
    ga4PropertyId: "487112390",
    rankProvider: "semrush",
    isDefault: false,
    scale: 0.34,
  },
]

const QUERY_POOL = [
  ["seo analytics dashboard", 2400, 41, "commercial"],
  ["how to track ai traffic", 1300, 28, "informational"],
  ["search console api guide", 880, 35, "informational"],
  ["ga4 organic report", 1900, 44, "informational"],
  ["best rank tracking tool", 3600, 68, "commercial"],
  ["what is geo optimization", 720, 22, "informational"],
  ["chatgpt referral traffic", 1600, 31, "informational"],
  ["seo reporting template", 2900, 52, "commercial"],
  ["perplexity citations seo", 480, 19, "informational"],
  ["core web vitals checker", 4100, 61, "commercial"],
  ["brightpath pricing", 1100, 12, "transactional"],
  ["brightpath vs rankly", 640, 25, "commercial"],
  ["keyword cannibalization fix", 590, 33, "informational"],
  ["striking distance keywords", 430, 24, "informational"],
  ["technical seo audit checklist", 3300, 57, "informational"],
  ["llm seo strategy", 810, 26, "informational"],
  ["backlink monitoring", 1750, 47, "commercial"],
  ["organic ctr benchmarks", 920, 29, "informational"],
] as const

const PAGE_POOL = [
  "/blog/seo-analytics-dashboard",
  "/blog/track-ai-traffic-ga4",
  "/blog/search-console-api",
  "/features/rank-tracking",
  "/pricing",
  "/blog/geo-optimization-guide",
  "/blog/technical-seo-audit",
  "/compare/alternatives",
  "/",
  "/blog/striking-distance-keywords",
]

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? ""
  const local = databaseUrl.startsWith("pglite:") || ["localhost", "127.0.0.1", "[::1]"].includes(new URL(databaseUrl).hostname)
  if (!local) throw new Error("Sample data requires a local database. Never seed the hosted database.")
  await dbReady
  // Sample data is opt-in and never clears an existing installation.
  const existing = await db.select({ id: workspaces.id }).from(workspaces).limit(1)
  if (existing.length > 0) {
    throw new Error("This database already has workspaces. Use a separate empty database for sample data.")
  }

  const [owner] = await db.select().from(appUsers).where(eq(appUsers.role, "owner")).limit(1)
  if (!owner) throw new Error("Run db:bootstrap before adding sample data.")
  await db.insert(workspaces).values(
    WORKSPACES.map((w) => ({
      id: w.id,
      ownerEmail: owner.email,
      name: w.name,
      slug: w.slug,
      domain: w.domain,
      gscProperty: w.gscProperty,
      ga4PropertyId: w.ga4PropertyId,
      rankProvider: w.rankProvider,
      isDefault: w.isDefault,
      // Seeded workspaces are fully configured, so they don't nag on first run.
      onboardingCompletedAt: new Date(),
      createdAt: new Date(),
    })),
  )
  await db.insert(channels).values(CHANNELS.map((c) => ({ ...c }))).onConflictDoNothing()

  // Mark every source as set up, matching the data the seed actually writes.
  await db.insert(connections).values(
    WORKSPACES.flatMap((w) =>
      ["gsc", "ga4", "rank"].map((provider) => ({
        id: `conn_${w.slug}_${provider}`,
        workspaceId: w.id,
        provider,
        status: "configured",
        config: {},
      })),
    ),
  )
  await db.insert(settings).values({
    key: `ai_referrer_patterns:${owner.email}`,
    value: DEFAULT_AI_REFERRER_PATTERNS,
  }).onConflictDoNothing()

  for (const ws of WORKSPACES) {
    console.log(`Seeding ${ws.name}…`)
    const facts: Fact[] = []
    const aiRows: (typeof aiReferralDaily.$inferInsert)[] = []
    const queryRows: (typeof gscQueryDaily.$inferInsert)[] = []
    const pageRows: (typeof gscPageDaily.$inferInsert)[] = []

    for (let i = 0; i < DAYS; i++) {
      const d = subDays(END, DAYS - 1 - i)
      const date = toISO(d)
      const base = 640 * ws.scale * trendFactor(i) * weekdayFactor(d)

      const clicks = Math.round(base * jitter())
      const impressions = Math.round(clicks * (21 + rand() * 6))
      const ctr = clicks / impressions
      const position = 12.8 - (i / DAYS) * 3.4 + (rand() - 0.5) * 1.1
      const sessions = Math.round(clicks * (1.04 + rand() * 0.1))
      const conversions = Math.round(sessions * (0.021 + rand() * 0.012))

      // AI referrals ramp hard over the window, from near-zero 16 months ago.
      const aiRamp = Math.pow(i / DAYS, 2.4)
      const aiTotal = Math.round(
        (2 + aiRamp * 190) * ws.scale * weekdayFactor(d) * jitter(0.3),
      )
      const aiEngaged = Math.round(aiTotal * (0.58 + rand() * 0.14))
      const aiConversions = Math.round(aiTotal * (0.031 + rand() * 0.02))

      const push = (
        channelId: string,
        metricKey: string,
        value: number,
        source: Fact["source"] = "gsc",
      ) =>
        facts.push({
          workspaceId: ws.id,
          channelId,
          date,
          metricKey,
          value,
          source,
        })

      push("organic_search", "clicks", clicks)
      push("organic_search", "impressions", impressions)
      push("organic_search", "ctr", ctr)
      push("organic_search", "position", position)
      push("organic_search", "sessions", sessions, "ga4")
      push("organic_search", "conversions", conversions, "ga4")
      push("ai_search", "ai_sessions", aiTotal, "ga4")
      push("ai_search", "ai_engaged_sessions", aiEngaged, "ga4")
      push("ai_search", "ai_conversions", aiConversions, "ga4")

      // AI split by assistant: ChatGPT dominant, Perplexity growing fastest.
      const weights: Record<string, number> = {
        chatgpt: 0.54,
        perplexity: 0.16 + aiRamp * 0.06,
        gemini: 0.12,
        claude: 0.08,
        copilot: 0.06,
        grok: 0.02,
        other: 0.02,
      }
      const wSum = Object.values(weights).reduce((a, b) => a + b, 0)
      for (const src of AI_SOURCES) {
        const share = weights[src.id] / wSum
        const s = Math.round(aiTotal * share * jitter(0.25))
        if (s <= 0) continue
        aiRows.push({
          workspaceId: ws.id,
          date,
          aiSource: src.id,
          landingPage: "(all)",
          sessions: s,
          engagedSessions: Math.round(s * (0.55 + rand() * 0.2)),
          conversions: Math.round(s * (0.03 + rand() * 0.02)),
          source: "ga4",
        })
      }

      // Per-query and per-page breakdowns: only the last 120 days, to keep
      // the seed file quick. Real syncs backfill the full window.
      if (i > DAYS - 120) {
        let remaining = clicks
        QUERY_POOL.forEach(([q, vol], qi) => {
          const share = Math.max(0.01, 0.26 / (qi * 0.55 + 1))
          const qClicks = Math.max(0, Math.round(clicks * share * jitter(0.3)))
          remaining -= qClicks
          const qImpr = Math.round(qClicks * (18 + rand() * 30) + (vol as number) * 0.04)
          queryRows.push({
            workspaceId: ws.id,
            date,
            query: q as string,
            clicks: qClicks,
            impressions: qImpr,
            ctr: qImpr ? qClicks / qImpr : 0,
            position: 2 + qi * 1.6 + (rand() - 0.5) * 2.4,
            source: "gsc",
          })
        })
        PAGE_POOL.forEach((p, pi) => {
          const share = Math.max(0.01, 0.3 / (pi * 0.6 + 1))
          const pClicks = Math.max(0, Math.round(clicks * share * jitter(0.25)))
          const pImpr = Math.round(pClicks * (20 + rand() * 24))
          pageRows.push({
            workspaceId: ws.id,
            date,
            page: `https://${ws.domain}${p}`,
            clicks: pClicks,
            impressions: pImpr,
            ctr: pImpr ? pClicks / pImpr : 0,
            position: 3 + pi * 1.4 + (rand() - 0.5) * 2,
            source: "gsc",
          })
        })
        void remaining
      }
    }

    const chunked = async <T,>(
      rows: T[],
      insert: (chunk: T[]) => Promise<unknown>,
    ) => {
      for (let i = 0; i < rows.length; i += 400) {
        await insert(rows.slice(i, i + 400))
      }
    }

    await chunked(facts, (c) => upsertFacts(c))
    await chunked(aiRows, (c) => db.insert(aiReferralDaily).values(c))
    await chunked(queryRows, (c) => db.insert(gscQueryDaily).values(c))
    await chunked(pageRows, (c) => db.insert(gscPageDaily).values(c))

    // Tracked keywords + a year of positions (CSV-sourced, as in real life).
    const kwRows: (typeof keywords.$inferInsert)[] = []
    const rankRows: (typeof keywordRankings.$inferInsert)[] = []
    QUERY_POOL.forEach(([q, vol, kd, intent], qi) => {
      const id = `kw_${ws.slug}_${qi}`
      kwRows.push({
        id,
        workspaceId: ws.id,
        keyword: q as string,
        targetUrl: `https://${ws.domain}${PAGE_POOL[qi % PAGE_POOL.length]}`,
        volume: vol as number,
        difficulty: kd as number,
        intent: intent as string,
        tags: qi < 6 ? "priority" : null,
        isTarget: qi < 12,
        priority: qi < 12 ? (["high", "medium", "low"] as const)[qi % 3] : null,
        cluster: qi % 4 === 0 ? "Reporting" : qi % 4 === 1 ? "AI search" : qi % 4 === 2 ? "Technical SEO" : "Rank tracking",
        createdAt: new Date(),
      })
      let pos = 4 + qi * 1.9 + rand() * 6
      for (let i = 0; i < DAYS; i += 7) {
        const d = subDays(END, DAYS - 1 - i)
        pos = Math.max(1, pos + (rand() - 0.54) * 1.8)
        rankRows.push({
          keywordId: id,
          date: toISO(d),
          position: Number(pos.toFixed(1)),
          url: `https://${ws.domain}${PAGE_POOL[qi % PAGE_POOL.length]}`,
          source: "csv",
        })
      }
    })
    await db.insert(keywords).values(kwRows)
    await chunked(rankRows, (c) => db.insert(keywordRankings).values(c))

    // Backlinks: weekly snapshots, the cadence you'd realistically export.
    const blRows: (typeof backlinkSnapshots.$inferInsert)[] = []
    let rd = Math.round(420 * ws.scale)
    let bl = rd * 7
    for (let i = 0; i < DAYS; i += 7) {
      const gained = Math.round(rand() * 14 * ws.scale) + 2
      const lost = Math.round(rand() * 6 * ws.scale)
      rd += gained - lost
      bl += gained * 9 - lost * 5
      blRows.push({
        workspaceId: ws.id,
        date: toISO(subDays(END, DAYS - 1 - i)),
        referringDomains: rd,
        totalBacklinks: bl,
        domainRating: Number((38 + (i / DAYS) * 9 + rand()).toFixed(1)),
        newDomains: gained,
        lostDomains: lost,
        source: "csv",
      })
    }
    await db.insert(backlinkSnapshots).values(blRows)

    const contentTitles = [
      "SEO reporting dashboard guide",
      "How to track AI referral traffic",
      "Search Console API limits",
      "Technical SEO audit checklist",
      "GEO optimization playbook",
      "Organic conversion attribution",
      "Striking distance keyword guide",
      "AI citations monitoring",
      "Core Web Vitals for marketers",
      "Rank tracking on a budget",
      "Refresh: organic CTR benchmarks",
    ]
    const contentStatuses = [
      "published",
      "published",
      "published",
      "published",
      "review",
      "writing",
      "planned",
      "planned",
      "research",
      "writing",
      "research",
    ] as const
    const publishedDaysAgo = [5, 16, 36, 49]
    // The QUERY_POOL entry each title is written for.
    const contentKeyword = [0, 1, 2, 14, 5, 3, 13, 8, 9, 4, 17]
    const contentRows: (typeof contentItems.$inferInsert)[] = contentTitles.map(
      (title, index) => {
        const status = contentStatuses[index]
        const path = PAGE_POOL[index % PAGE_POOL.length]
        return {
          id: `content_${ws.slug}_${index}`,
          workspaceId: ws.id,
          title,
          targetKeyword: QUERY_POOL[contentKeyword[index]][0],
          keywordId: `kw_${ws.slug}_${contentKeyword[index]}`,
          kind: title.startsWith("Refresh") ? "refresh" : "new",
          sortOrder: index,
          blocked: index === 9,
          blockedReason: index === 9 ? "Waiting on screenshots from the product team" : null,
          targetUrl:
            status === "published" ? `https://${ws.domain}${path}` : null,
          status,
          plannedPublishDate:
            status === "published"
              ? null
              : toISO(addDays(END, 4 + (index - 4) * 6)),
          publishedAt:
            status === "published"
              ? toISO(subDays(END, publishedDaysAgo[index]))
              : null,
          notes: index === 7 ? null : "Tracked in the content plan.",
          createdAt: subDays(END, 70 - index * 5),
          updatedAt: subDays(END, Math.max(0, 12 - index)),
        }
      },
    )
    await db.insert(contentItems).values(contentRows)
  }

  // One hand-entered override, so the provenance badges and the "manual wins"
  // rule are visible in the seeded state rather than only after you try it.
  await upsertFacts([{
    workspaceId: "ws_main", channelId: "organic_search", date: toISO(subDays(END, 2)),
    metricKey: "clicks", value: 1042, source: "manual",
    note: "Corrected from the Search Console UI. The API row was short.",
  }])

  // AI citation checks are added by seedAiSearch() at the end.

  // Annotations render as markers on every time-series chart.
  const daysAgo = (n: number) => toISO(subDays(END, n))
  await db.insert(annotations).values([
    {
      ownerEmail: owner.email,
      id: "ann_algo_1",
      workspaceId: null,
      date: daysAgo(DAYS - 305),
      title: "Google core update",
      description: "Broad core update rollout; site lost visibility for ~3 weeks.",
      type: "algo_update",
    },
    {
      ownerEmail: owner.email,
      id: "ann_algo_2",
      workspaceId: null,
      date: daysAgo(96),
      title: "Google core update",
      description: "Recovery after the previous update's losses.",
      type: "algo_update",
    },
    {
      ownerEmail: owner.email,
      id: "ann_ga4_ai",
      workspaceId: null,
      date: daysAgo(108),
      title: "GA4 added the AI Assistant channel",
      description:
        "Native channel excludes Perplexity and Claude, so we classify referrers ourselves.",
      type: "technical",
    },
    {
      ownerEmail: owner.email,
      id: "ann_pub_1",
      workspaceId: "ws_main",
      date: daysAgo(74),
      title: "Published the GEO guide",
      description: "Long-form pillar page targeting AI-search terms.",
      type: "content_publish",
    },
    {
      ownerEmail: owner.email,
      id: "ann_mig",
      workspaceId: "ws_main",
      date: daysAgo(41),
      title: "Migrated blog to /blog/",
      description: "301s in place; watch for crawl errors.",
      type: "migration",
    },
  ])

  await seedExtras(owner.email)
  await seedAiSearch()

  const [{ count }] = await db
    .select({ count: metricDaily.id })
    .from(metricDaily)
    .limit(1)
  void count
  console.log(
    `Done. ${DAYS} days seeded (${toISO(START)} → ${toISO(END)}) across ${WORKSPACES.length} workspaces.`,
  )
  void differenceInCalendarDays
}

main().then(() => process.exit(0)).catch(() => {
  console.error("Sample data setup failed. Use an empty database and check the server configuration.")
  process.exit(1)
})
