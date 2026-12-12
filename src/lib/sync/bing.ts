import { and, eq } from "drizzle-orm"
import { db, slices, inList } from "@/db"
import { bulkInsert, runBatch } from "@/db/bulk"
import { bingSearchStats } from "@/db/schema"
import { upsertFacts, type Fact } from "@/db/facts"
import {
  getDailyTraffic,
  getPageStats,
  getQueryStats,
  type BingStatRow,
} from "@/lib/bing/api"

/**
 * Bing has no date parameters: every call returns everything it still keeps
 * (about six months). So each sync rewrites the whole window it was given,
 * and older rows already in the database stay as the long-term archive.
 */
export async function syncBing(input: {
  workspaceId: string
  connectionId: string
  apiKey: string
  siteUrl: string
}) {
  const [daily, queries, pages] = await Promise.all([
    getDailyTraffic(input.apiKey, input.siteUrl),
    getQueryStats(input.apiKey, input.siteUrl),
    getPageStats(input.apiKey, input.siteUrl),
  ])

  const facts: Fact[] = daily.flatMap((day) => [
    fact(input, day.date, "bing_clicks", day.clicks),
    fact(input, day.date, "bing_impressions", day.impressions),
  ])
  const factResult = await upsertFacts(facts)

  const detail = await replaceStats(input.workspaceId, "query", queries)
    + await replaceStats(input.workspaceId, "page", pages)

  const dates = daily.map((d) => d.date).sort()
  return {
    written: factResult.written + detail,
    skipped: factResult.skipped,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
  }
}

function fact(
  input: { workspaceId: string; connectionId: string },
  date: string,
  metricKey: string,
  value: number,
): Fact {
  return {
    workspaceId: input.workspaceId,
    connectionId: input.connectionId,
    channelId: "bing_search",
    date,
    metricKey,
    value,
    source: "bing",
  }
}

/** Replaces the weeks Bing sent, keeping any older weeks it has since dropped. */
async function replaceStats(
  workspaceId: string,
  dimension: "query" | "page",
  rows: BingStatRow[],
) {
  // Bing can repeat a key within a week; keep one row per key and week.
  const merged = new Map<string, BingStatRow>()
  for (const row of rows) {
    const id = `${row.date}|${row.key}`
    const prev = merged.get(id)
    if (!prev) {
      merged.set(id, { ...row })
      continue
    }
    const impressions = prev.impressions + row.impressions
    prev.position = impressions
      ? (prev.position * prev.impressions + row.position * row.impressions) / impressions
      : prev.position
    prev.clicks += row.clicks
    prev.impressions = impressions
  }

  const weeks = [...new Set([...merged.values()].map((r) => r.date))]
  const values = [...merged.values()].map((r) => ({ workspaceId, dimension, ...r }))
  // One atomic step: the weeks' old rows out, the new ones in.
  await runBatch([
    ...slices(weeks).map((part) => db.delete(bingSearchStats).where(and(
      eq(bingSearchStats.workspaceId, workspaceId),
      eq(bingSearchStats.dimension, dimension),
      inList(bingSearchStats.date, part),
    ))),
    ...bulkInsert(bingSearchStats, values),
  ])
  return merged.size
}
