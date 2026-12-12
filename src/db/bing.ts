import "@tanstack/react-start/server-only"
import { and, desc, eq, gte, lte, sql } from "drizzle-orm"
import { db } from "./index"
import { bingSearchStats } from "./schema"
import type { DateRange } from "@/lib/dates"

/**
 * Bing rows are weekly. A week counts toward a date range when the date Bing
 * gave it falls inside the range, so short ranges can include or miss a week
 * at either edge. The page says so.
 */
async function aggregate(
  workspaceId: string,
  dimension: "query" | "page",
  range: DateRange,
  limit: number,
) {
  const rows = await db
    .select({
      key: bingSearchStats.key,
      clicks: sql<number>`sum(${bingSearchStats.clicks})::float8`,
      impressions: sql<number>`sum(${bingSearchStats.impressions})::float8`,
      weighted: sql<number>`sum(${bingSearchStats.position} * ${bingSearchStats.impressions})::float8`,
    })
    .from(bingSearchStats)
    .where(and(
      eq(bingSearchStats.workspaceId, workspaceId),
      eq(bingSearchStats.dimension, dimension),
      gte(bingSearchStats.date, range.from),
      lte(bingSearchStats.date, range.to),
    ))
    .groupBy(bingSearchStats.key)
    .orderBy(desc(sql`sum(${bingSearchStats.clicks})`), desc(sql`sum(${bingSearchStats.impressions})`))
    .limit(limit)

  return rows.map((r) => ({
    key: r.key,
    clicks: Number(r.clicks ?? 0),
    impressions: Number(r.impressions ?? 0),
    ctr: r.impressions ? Number(r.clicks) / Number(r.impressions) : 0,
    position: r.impressions ? Number(r.weighted) / Number(r.impressions) : 0,
  }))
}

export async function getBingDimensionWithChange(
  dimension: "query" | "page",
  workspaceId: string,
  range: DateRange,
  compare: DateRange,
  limit = 100,
) {
  const [current, previous] = await Promise.all([
    aggregate(workspaceId, dimension, range, limit),
    aggregate(workspaceId, dimension, compare, limit * 3),
  ])
  const prevByKey = new Map(previous.map((r) => [r.key, r]))
  return current.map((row) => {
    const prev = prevByKey.get(row.key)
    return {
      ...row,
      prevClicks: prev?.clicks ?? 0,
      clicksChange: row.clicks - (prev?.clicks ?? 0),
      prevPosition: prev?.position ?? null,
      positionChange: prev ? row.position - prev.position : null,
    }
  })
}

export async function getBingStrikingDistance(workspaceId: string, range: DateRange, limit = 50) {
  const rows = await aggregate(workspaceId, "query", range, 1000)
  return rows
    .filter((r) => r.position >= 8 && r.position <= 20 && r.impressions > 0)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, limit)
}

/** Impression-weighted average position across all Bing searches in the range. */
export async function getBingAveragePosition(workspaceId: string, range: DateRange) {
  const [row] = await db
    .select({
      impressions: sql<number>`sum(${bingSearchStats.impressions})::float8`,
      weighted: sql<number>`sum(${bingSearchStats.position} * ${bingSearchStats.impressions})::float8`,
    })
    .from(bingSearchStats)
    .where(and(
      eq(bingSearchStats.workspaceId, workspaceId),
      eq(bingSearchStats.dimension, "query"),
      gte(bingSearchStats.date, range.from),
      lte(bingSearchStats.date, range.to),
    ))
  const impressions = Number(row?.impressions ?? 0)
  return impressions ? Number(row.weighted) / impressions : null
}
