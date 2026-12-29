import "@tanstack/react-start/server-only"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { metricDaily, syncRuns, type Workspace } from "@/db/schema"
import { hasStoredGoogleCredential } from "@/lib/google/credentials"
import type { SetupState } from "@/components/app/GettingStarted"
import { leadIn } from "@/components/app/Sparkline"
import { resolveFilters, type SearchParams } from "@/lib/searchParams"
import { withComparison, seriesValues, bucketSeries, chooseBucket } from "@/lib/series"
import { describeComparison } from "@/lib/dates"
import { METRIC_BY_KEY } from "@/lib/constants"
import {
  getMatrix,
  toSeries,
  aggregate,
  missingDays,
  getAnnotations,
  getBacklinkSeries,
  getAiBreakdown,
  type Matrix,
} from "@/db/queries"
import { getDimensionWithChange } from "@/lib/searchDetail"
import { getContentItems, getPublishedCount } from "@/db/outcomes"
import { canOpen, OWNER_ACCESS, type Access } from "@/lib/access"

/** What a website with no numbers at all needs next, or null once it has some. */
async function setupState(workspace: { id: string; gscProperty: string | null; bingSiteUrl: string | null }): Promise<SetupState | null> {
  const [fact] = await db.select({ id: metricDaily.id }).from(metricDaily).where(eq(metricDaily.workspaceId, workspace.id)).limit(1)
  if (fact) return null
  const [run] = await db.select({ id: syncRuns.id }).from(syncRuns)
    .where(and(eq(syncRuns.workspaceId, workspace.id), eq(syncRuns.status, "success"))).limit(1)
  // An update finished and still nothing: the site is new or the source is empty.
  if (run) return "add-data"
  if (workspace.gscProperty || workspace.bingSiteUrl) return "first-update"
  return (await hasStoredGoogleCredential(workspace.id)) ? "pick-property" : "connect-google"
}

const AI_KEYS = new Set(["ai_sessions", "ai_engaged_sessions", "ai_conversions"])

const KEYS = [
  "clicks",
  "impressions",
  "ctr",
  "position",
  "sessions",
  "ai_sessions",
  "bing_clicks",
]

/**
 * Everything the Overview shows for one website and date range. Used by the
 * signed-in Overview and by the read-only share page, so both always
 * show the same numbers.
 */
export async function buildOverview(workspace: Workspace, params: SearchParams, options: { searchDetail?: boolean; access?: Access } = {}) {
    // The signed-in Overview loads top searches from the browser's copy
    // instead (the card asks for them), so the page isn't held up by Google.
    const searchDetail = options.searchDetail ?? true
    const filters = resolveFilters(params)
    // Each card belongs to a page. Someone who can't open the page doesn't
    // get its numbers here either.
    const access = options.access ?? OWNER_ACCESS
    const cards = {
      organic: canOpen(access, "/organic"),
      ai: canOpen(access, "/ai-search"),
      content: canOpen(access, "/content"),
      backlinks: canOpen(access, "/backlinks"),
    }
    const only = (matrix: Matrix): Matrix => new Map([...matrix].map(([date, row]) => [date, Object.fromEntries(
      Object.entries(row).filter(([key]) => (AI_KEYS.has(key) ? cards.ai : cards.organic)))]))

    const [
      current,
      previous,
      annotations,
      publishedCurrent,
      publishedPrevious,
      backlinksCurrent,
      backlinksPrevious,
      setup,
      aiBySource,
      topQueries,
      contentItems,
      topPages,
    ] = await Promise.all([
      getMatrix(workspace.id, filters.range).then(only),
      getMatrix(workspace.id, filters.compare).then(only),
      getAnnotations(workspace.id, filters.range),
      cards.content ? getPublishedCount(workspace.id, filters.range) : 0,
      cards.content ? getPublishedCount(workspace.id, filters.compare) : 0,
      cards.backlinks ? getBacklinkSeries(workspace.id, filters.range) : [],
      cards.backlinks ? getBacklinkSeries(workspace.id, filters.compare) : [],
      // Getting started is the owner's to finish.
      access.role === "owner" ? setupState(workspace) : null,
      cards.ai ? getAiBreakdown(workspace.id, filters.range) : [],
      searchDetail ? getDimensionWithChange("query", workspace.id, filters.range, filters.compare, 5) : null,
      cards.content ? getContentItems(workspace.id) : [],
      searchDetail ? getDimensionWithChange("page", workspace.id, filters.range, filters.compare, 5) : null,
    ])

    const totals = Object.fromEntries(KEYS.map((k) => [k, aggregate(current, k)]))
    const prevTotals = Object.fromEntries(
      KEYS.map((k) => [k, aggregate(previous, k)]),
    )

    const currentSeries = toSeries(current, KEYS, filters.range)
    const previousSeries = toSeries(previous, KEYS, filters.compare)

    const bucket = chooseBucket(filters.spanDays)
    const merged = withComparison(currentSeries, previousSeries, KEYS)
    // The six days before the range ride in front of a daily chart so its
    // 7-day average starts on day one. Only when they are the days right
    // before the range (the "previous period" comparison).
    const chartLeadIn = bucket === "day" && filters.compareMode === "previous" ? previousSeries.slice(-6) : []
    const chartData = [
      ...chartLeadIn,
      ...bucketSeries(
        merged,
        [...KEYS, ...KEYS.map((k) => `${k}__prev`)],
        bucket,
      ),
    ]

    const kpi = (key: string, color: "blue" | "violet" | "cyan", href: string) => {
      const def = METRIC_BY_KEY[key]
      return {
        label: def?.label ?? key,
        help: def?.help,
        lowerIsBetter: def?.lowerIsBetter,
        current: totals[key],
        previous: prevTotals[key],
        sparkline: missingDays(current, key, filters.range).length
          ? undefined
          : missingDays(previous, key, filters.compare).length
            ? seriesValues(currentSeries, key)
            : withLeadIn(seriesValues(previousSeries, key), seriesValues(currentSeries, key), filters.compareMode),
        missing: missingDays(current, key, filters.range).length,
        comparisonMissing: missingDays(previous, key, filters.compare).length,
        color,
        href,
        format: def?.format,
      }
    }

    return {
      workspaceId: workspace.id,
      cards,
      setup,
      filters,
      totals,
      chartData,
      chartLeadIn: chartLeadIn.length,
      bucket,
      comparison: describeComparison(filters.range, filters.compare, filters.compareMode),
      hasBing: [...current.values()].some((day) => day.bing_clicks != null),
      shareMissing:
        missingDays(current, "sessions", filters.range).length > 0 ||
        missingDays(current, "ai_sessions", filters.range).length > 0,
      kpis: {
        clicks: kpi("clicks", "blue", "/organic"),
        impressions: kpi("impressions", "blue", "/organic"),
        ctr: kpi("ctr", "blue", "/organic"),
        position: kpi("position", "blue", "/organic"),
        ai_sessions: kpi("ai_sessions", "violet", "/ai-search"),
        bing_clicks: kpi("bing_clicks", "cyan", "/organic?engine=bing"),
      },
      annotations: annotations.map((a) => ({ id: a.id, date: a.date, title: a.title, type: a.type })),
      publishedCurrent,
      publishedPrevious,
      prevTotals,
      visitsMissing: ![...current.values()].some((day) => day.sessions != null),
      backlinkNow: backlinksCurrent.at(-1) ?? null,
      backlinkBefore: backlinksPrevious.at(-1) ?? null,
      backlinkSparkline: backlinksCurrent.map((snapshot) => snapshot.totalBacklinks),
      aiBySource: aiBySource.filter((r) => r.sessions > 0),
      topQueries: topQueries?.map(toTopRow) ?? null,
      topPages: topPages?.map(toTopRow) ?? null,
      inProgress: contentItems
        .filter((item) => item.status !== "published")
        .map((item) => ({
          id: item.id,
          title: item.title,
          status: item.status,
          targetKeyword: item.targetKeyword,
          blocked: item.blocked,
        })),
      boardCount: contentItems.length,
    }
}

export type OverviewData = Awaited<ReturnType<typeof buildOverview>>

/**
 * The days just before the range, in front of it, so the card's smoothed
 * sparkline has a full week behind its first point. Only when the comparison
 * window is the one right before; a year-earlier window isn't continuous.
 */
function withLeadIn(previous: number[], current: number[], mode: "previous" | "year") {
  return mode === "previous" ? [...previous.slice(-leadIn(7)), ...current] : current
}

/** One row of the Top queries card, for a query or a page. */
function toTopRow(row: { key: string; clicks: number; impressions: number; position: number; positionChange: number | null }) {
  return {
    key: row.key,
    clicks: row.clicks,
    impressions: row.impressions,
    position: row.position,
    positionChange: row.positionChange,
  }
}
