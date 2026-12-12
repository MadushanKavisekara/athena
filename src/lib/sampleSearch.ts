import { and, eq, gte, lte } from "drizzle-orm"
import { db } from "@/db"
import { metricDaily } from "@/db/schema"
import type { QueryPerformance } from "@/lib/performanceData"
import { fakeSearchConsole, type FakeSearchRow } from "@/lib/searchStandIn"

/**
 * The sample website's searches and pages. It has no Google account, so its
 * Search Console answers are made up on the spot from its saved daily clicks:
 * the same pages and searches every time, each taking a steady share.
 */

/** Search, monthly volume, difficulty, intent. Also used by the sample-data seed. */
export const SAMPLE_QUERIES = [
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

export const SAMPLE_PAGES = [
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

/** A steady pseudo-random number in [0, 1) for a day and a row. */
function noise(date: string, index: number) {
  let h = 2166136261 ^ index
  for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}

export function sampleSearchConsole(workspaceId: string, domain: string): QueryPerformance {
  return async (request) => {
    const days = await db.select({ date: metricDaily.date, value: metricDaily.value }).from(metricDaily).where(and(
      eq(metricDaily.workspaceId, workspaceId),
      eq(metricDaily.channelId, "organic_search"),
      eq(metricDaily.metricKey, "clicks"),
      gte(metricDaily.date, request.startDate),
      lte(metricDaily.date, request.endDate),
    ))
    const rows: FakeSearchRow[] = []
    for (const { date, value: clicks } of days) {
      SAMPLE_QUERIES.forEach(([query, volume], i) => {
        const share = Math.max(0.01, 0.26 / (i * 0.55 + 1))
        const qClicks = Math.max(0, Math.round(clicks * share * (0.7 + noise(date, i) * 0.6)))
        const impressions = Math.round(qClicks * (18 + noise(date, i + 50) * 30) + volume * 0.04)
        rows.push({ date, query, clicks: qClicks, impressions, position: Math.max(1, 2 + i * 1.6 + (noise(date, i + 100) - 0.5) * 2.4) })
      })
      SAMPLE_PAGES.forEach((path, i) => {
        const share = Math.max(0.01, 0.3 / (i * 0.6 + 1))
        const pClicks = Math.max(0, Math.round(clicks * share * (0.75 + noise(date, i + 200) * 0.5)))
        const impressions = Math.round(pClicks * (20 + noise(date, i + 250) * 24))
        rows.push({ date, page: `https://${domain}${path}`, clicks: pClicks, impressions, position: Math.max(1, 3 + i * 1.4 + (noise(date, i + 300) - 0.5) * 2) })
      })
    }
    return fakeSearchConsole(rows)(request)
  }
}
