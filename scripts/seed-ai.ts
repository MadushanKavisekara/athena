/**
 * Sample AI search data for the demo website (Brightpath): citation checks
 * Athena made with each assistant's answer and sources, Google AI Overview
 * results on target keywords, and one AI Visibility search. Safe to run
 * again: it replaces what it added before.
 *
 *   tsx --import ./scripts/server-cli.mjs scripts/seed-ai.ts   (with ATHENA_STATE_DIR=.local/demo/state, the demo database)
 */
import { randomUUID } from "node:crypto"
import { and, eq, sql } from "drizzle-orm"
import { bulkInsert, runBatch } from "../src/db/bulk"
import { db } from "../src/db"
import { aiCitations, keywords, notifications, seoDataConnections, seoResearchRuns, settings, workspaces } from "../src/db/schema"
import { normalizeAiVisibility } from "../src/lib/dataforseo/api"
import type { ResearchInput } from "../src/lib/dataforseo/types"

const WS = "ws_main"
const DOMAIN = "brightpath.io"
const SITE = `https://${DOMAIN}`
const CONNECTION = "conn_sample_dataforseo"

const QUESTIONS = [
  "What is the best SEO dashboard for a small business?",
  "How do I see traffic from ChatGPT in Google Analytics?",
  "Which tools track whether AI assistants cite my website?",
  "What is the Search Console API row limit?",
  "How do I find striking distance keywords?",
  "GA4 or Search Console for organic reporting?",
]
const MODELS = { chatgpt: "gpt-4.1-mini", claude: "claude-haiku-4-5", gemini: "gemini-2.5-flash", perplexity: "sonar" } as const
const RIVALS = ["rankly.com", "metricmint.io", "reddit.com", "serpwise.co", "searchengineland.com", "ahrefs.com"]
const OUR_PAGES = ["/blog/seo-analytics-dashboard", "/blog/track-ai-traffic-ga4", "/blog/search-console-api", "/blog/striking-distance-keywords", "/features/rank-tracking"]

// Which assistant cites Brightpath for which question: a believable pattern,
// strongest where Brightpath has a matching guide.
const CITED: Record<string, (keyof typeof MODELS)[]> = {
  [QUESTIONS[0]]: ["chatgpt", "perplexity"],
  [QUESTIONS[1]]: ["chatgpt", "perplexity", "gemini", "claude"],
  [QUESTIONS[2]]: ["perplexity"],
  [QUESTIONS[3]]: ["chatgpt", "gemini", "perplexity"],
  [QUESTIONS[4]]: [],
  [QUESTIONS[5]]: ["claude", "perplexity"],
}

const PAGES: Record<string, [string, string]> = {
  "rankly.com": ["/blog/seo-dashboard-guide", "The complete SEO dashboard guide"],
  "metricmint.io": ["/learn/ai-referral-traffic", "How to measure AI referral traffic"],
  "reddit.com": ["/r/SEO/comments/ai_traffic_ga4", "r/SEO: Seeing ChatGPT traffic in GA4?"],
  "serpwise.co": ["/features/reporting", "SEO reporting software"],
  "searchengineland.com": ["/guide/seo-reporting", "SEO reporting: a guide"],
  "ahrefs.com": ["/blog/striking-distance-keywords", "Striking distance keywords, explained"],
}
const OUR_TITLES: Record<string, string> = {
  "/blog/seo-analytics-dashboard": "How to build an SEO analytics dashboard",
  "/blog/track-ai-traffic-ga4": "How to track AI referral traffic in GA4",
  "/blog/search-console-api": "Search Console API limits",
  "/blog/striking-distance-keywords": "Finding striking distance keywords",
  "/features/rank-tracking": "Rank tracking | Brightpath",
}
const title = (url: string) => {
  const { hostname, pathname } = new URL(url)
  return hostname === DOMAIN ? OUR_TITLES[pathname] ?? "Brightpath" : PAGES[hostname]?.[1] ?? hostname
}

function answer(question: string, platform: keyof typeof MODELS, index: number) {
  const cited = CITED[question].includes(platform)
  const others = [RIVALS[(index + 1) % RIVALS.length], RIVALS[(index + 3) % RIVALS.length], RIVALS[(index + 4) % RIVALS.length]]
  const ours = `${SITE}${OUR_PAGES[index % OUR_PAGES.length]}`
  const position = cited ? 1 + (index % 3) : null
  const sources = others.map((host) => `https://${host}${PAGES[host]?.[0] ?? "/"}`)
  if (position) sources.splice(position - 1, 0, ours)
  const text = cited
    ? `Short answer: it depends on what you need to see in one place. Brightpath's guide walks through it step by step, and ${others[0]} covers the basics.\n\nStart with Search Console for clicks and positions, add your analytics tool for visits, then check the pages that already rank between positions 8 and 20.`
    : `Most people start with ${others[0]} or ${others[1]}. Both explain the setup, and the community threads on ${others[2]} cover the edge cases.\n\nBegin with the free tools, then add a paid one only if you need daily rank tracking.`
  return { cited, position, citedUrl: cited ? ours : null, others, text, sources: sources.map((url) => ({ url, title: title(url) })) }
}

export async function seedAiSearch() {
  const [site] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, WS))
  if (!site) return

  await db.delete(aiCitations).where(eq(aiCitations.workspaceId, WS))
  const now = Date.now()
  const rows: (typeof aiCitations.$inferInsert)[] = []
  QUESTIONS.forEach((question, q) => {
    for (const [p, platform] of (Object.keys(MODELS) as (keyof typeof MODELS)[]).entries()) {
      const a = answer(question, platform, q + p)
      rows.push({
        id: `cite_ai_${q}_${platform}`, workspaceId: WS, prompt: question, platform,
        wasCited: a.cited, position: a.position, citedUrl: a.citedUrl,
        competitorsCited: a.others.join(", "), notes: null,
        checkedAt: new Date(now - (2 * 86_400_000) - q * 60_000).toISOString(),
        source: "dataforseo", model: MODELS[platform], answer: a.text, sources: a.sources,
      })
    }
  })
  await runBatch(bulkInsert(aiCitations, rows))

  const upsert = (key: string, value: unknown) =>
    db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
  await upsert(`ai_prompts:${WS}`, QUESTIONS)
  await upsert(`ai_checks:${WS}`, { weekly: true, platforms: Object.keys(MODELS), lastRunAt: new Date(now - 2 * 86_400_000).toISOString() })

  // Google's AI Overview on the target keywords.
  const targets = await db.select({ id: keywords.id, keyword: keywords.keyword }).from(keywords)
    .where(and(eq(keywords.workspaceId, WS), eq(keywords.isTarget, true)))
  const states = ["cited", "not_cited", "none", "cited", "not_cited", "cited", "none", "not_cited"] as const
  for (const [i, target] of targets.entries()) {
    const state = states[i % states.length]
    await db.update(keywords).set({
      aiOverview: state,
      aiOverviewUrl: state === "cited" ? `${SITE}${OUR_PAGES[i % OUR_PAGES.length]}` : null,
      aiOverviewSources: state === "none" ? [] : [RIVALS[i % RIVALS.length], RIVALS[(i + 2) % RIVALS.length], ...(state === "cited" ? [DOMAIN] : [])],
      aiOverviewCheckedAt: new Date(now - 86_400_000),
    }).where(eq(keywords.id, target.id))
  }

  // One saved AI Visibility search.
  const [connection] = await db.select({ id: seoDataConnections.id }).from(seoDataConnections).where(eq(seoDataConnections.id, CONNECTION))
  if (connection) {
    await db.delete(seoResearchRuns).where(and(eq(seoResearchRuns.connectionId, CONNECTION), sql`${seoResearchRuns.input}->>'kind' = 'ai_visibility'`))
    const questions = [
      ["best seo dashboard for startups", 2900, "chat_gpt", true], ["how to track ai traffic in ga4", 2400, "google", true],
      ["seo reporting tools comparison", 1900, "chat_gpt", false], ["what is a good organic ctr", 1600, "google", false],
      ["search console api limits", 1300, "chat_gpt", true], ["rank tracking tools free", 1100, "google", false],
      ["how to find striking distance keywords", 880, "chat_gpt", false], ["brightpath vs rankly", 720, "chat_gpt", true],
      ["best tool to monitor ai citations", 640, "google", true], ["seo dashboard template", 590, "google", false],
      ["ga4 vs search console", 480, "chat_gpt", true], ["core web vitals checker", 390, "google", false],
    ] as const
    const result = normalizeAiVisibility(DOMAIN, { aggregated_metrics: {
      total: { mentions: 1184, ai_search_volume: 48200 },
      platform: [{ key: "chat_gpt", mentions: 742, ai_search_volume: 31800 }, { key: "google", mentions: 442, ai_search_volume: 16400 }],
      sources_domain: [{ key: DOMAIN, mentions: 310 }, ...RIVALS.map((key, i) => ({ key, mentions: 280 - i * 38 })), { key: "g2.com", mentions: 61 }, { key: "youtube.com", mentions: 44 }],
    } }, { total_count: 186, items: questions.map(([question, volume, platform, cited], i) => ({
      question, platform, ai_search_volume: volume,
      answer: cited ? `Brightpath is often recommended here, alongside ${RIVALS[i % RIVALS.length]}.` : `${RIVALS[i % RIVALS.length]} and ${RIVALS[(i + 1) % RIVALS.length]} come up most; Brightpath is mentioned as an alternative.`,
      sources: [...(cited ? [{ url: `${SITE}${OUR_PAGES[i % OUR_PAGES.length]}`, domain: DOMAIN }] : []), { url: `https://${RIVALS[i % RIVALS.length]}/`, domain: RIVALS[i % RIVALS.length] }, { url: `https://${RIVALS[(i + 2) % RIVALS.length]}/`, domain: RIVALS[(i + 2) % RIVALS.length] }],
      last_response_at: new Date(now - (i + 1) * 86_400_000).toISOString().replace("T", " ").slice(0, 19) + " +00:00",
      monthly_searches: Array.from({ length: 12 }, (_, m) => ({ year: 2026, month: m + 1, search_volume: Math.round(volume * (0.6 + m * 0.04)) })),
    })) })
    const input: ResearchInput = { kind: "ai_visibility", target: DOMAIN, locationCode: 2840, languageCode: "en", device: "desktop", limit: 100 }
    const at = new Date(now - 86_400_000)
    await db.insert(seoResearchRuns).values({
      id: randomUUID(), connectionId: CONNECTION, input, connectionRevision: 1, status: "complete",
      reservedMicros: 300_000, costMicros: 212_000, result, createdAt: at, startedAt: at, completedAt: at,
    })
  }

  const [owner] = await db.select({ ownerEmail: workspaces.ownerEmail }).from(workspaces).where(eq(workspaces.id, WS))
  await db.delete(notifications).where(eq(notifications.id, "note_ai_check"))
  const cited = rows.filter((r) => r.wasCited).length
  await db.insert(notifications).values({
    id: "note_ai_check", ownerEmail: owner.ownerEmail, workspaceId: WS, level: "success",
    title: `Cited in ${cited} of ${rows.length} AI answers this week`, body: `Checked ${QUESTIONS.length} of ${QUESTIONS.length} questions.`,
    href: "/ai-search", topic: `ai-check:${WS}`, createdAt: new Date(now - 2 * 86_400_000),
  })
}

if (process.argv[1]?.endsWith("seed-ai.ts")) {
  seedAiSearch().then(() => { console.log("AI search sample data added."); process.exit(0) }).catch((error) => { console.error(error); process.exit(1) })
}
