import "@tanstack/react-start/server-only"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { workspaces } from "@/db/schema"
import { cached } from "@/server/cache"
import { earliestGscDate, type DateRange } from "@/lib/dates"
import { searchconsole } from "@/lib/google/api"
import { createGoogleOAuthClient, persistClientTokens } from "@/lib/google/oauth"
import { getStoredGoogleCredential } from "@/lib/google/credentials"
import { cachedPerformanceQuery, performanceCacheScope, performanceCacheTag } from "@/lib/google/performanceCache"
import type { PerformanceRequest, QueryPerformance } from "@/lib/performanceData"
import type { DimensionFilter } from "@/lib/performanceFilters"
import { getBingApiKey } from "@/lib/bing/credentials"
import { getPageStats, getQueryStats, type BingStatRow } from "@/lib/bing/api"
import { sampleSearchConsole } from "@/lib/sampleSearch"

/**
 * Search terms and pages, asked of Google and Bing when a page needs them.
 *
 * Athena keeps only the daily totals. The per-search and per-page detail
 * stays with Google and Bing, which keep it anyway (Search Console for 16
 * months, Bing for about six), and is fetched on demand. Answers are kept in
 * the server's memory for a few minutes and in the visitor's browser for the
 * day (src/lib/browserCache.ts), so repeat views don't ask again.
 */

export type DetailRow = {
  key: string
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type DetailChange = DetailRow & {
  prevClicks: number
  clicksChange: number
  prevPosition: number | null
  /** Negative = moved up the page, which is an improvement. */
  positionChange: number | null
}

export type SearchDimension = "query" | "page"

type Site = { id: string; ownerEmail: string; domain: string; isSample: boolean; gscProperty: string | null; bingSiteUrl: string | null }

async function site(workspaceId: string): Promise<Site | null> {
  const [row] = await db
    .select({ id: workspaces.id, ownerEmail: workspaces.ownerEmail, domain: workspaces.domain, isSample: workspaces.isSample, gscProperty: workspaces.gscProperty, bingSiteUrl: workspaces.bingSiteUrl })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
  return row ?? null
}

/**
 * Search Console for one website, with its stored Google access. No signed-in
 * person is needed, so the morning jobs and share links can use it too;
 * callers check access first. Null when Search Console isn't connected.
 */
let standIn: ((workspaceId: string) => QueryPerformance | null) | null = null

/** Tests only: answer as Search Console would, without asking Google. */
export function setSearchConsoleStandIn(fake: ((workspaceId: string) => QueryPerformance | null) | null) {
  standIn = fake
}

export async function siteSearchConsole(workspaceId: string): Promise<QueryPerformance | null> {
  if (standIn) return standIn(workspaceId)
  const workspace = await site(workspaceId)
  if (workspace?.isSample) return sampleSearchConsole(workspace.id, workspace.domain)
  const stored = workspace?.gscProperty ? await getStoredGoogleCredential(workspaceId) : null
  if (!workspace?.gscProperty || !stored?.tokens.refresh_token) return null
  const property = workspace.gscProperty
  const auth = createGoogleOAuthClient(stored.tokens)
  const originalToken = auth.credentials.access_token
  const client = searchconsole({ version: "v1", auth })
  let tokenSave: Promise<unknown> | undefined
  return cachedPerformanceQuery(
    performanceCacheScope({ ownerEmail: workspace.ownerEmail, workspaceId, property, refreshToken: stored.tokens.refresh_token }),
    performanceCacheTag(workspace.ownerEmail, workspaceId),
    async (request) => {
      const response = await client.searchanalytics.query(
        { siteUrl: property, requestBody: request },
        { timeout: 20_000, retry: false },
      )
      if (auth.credentials.access_token !== originalToken) {
        tokenSave ??= persistClientTokens(workspaceId, auth)
        await tokenSave
      }
      return { rows: response.data.rows }
    },
  )
}

/** The part of a range Search Console still keeps, or null when none of it is. */
function withinRetention(range: DateRange): DateRange | null {
  const earliest = earliestGscDate()
  if (range.to < earliest) return null
  return { from: range.from < earliest ? earliest : range.from, to: range.to }
}

export function searchRequest(dimensions: string[], range: DateRange, rowLimit: number, extra: Partial<PerformanceRequest> = {}): PerformanceRequest {
  return {
    startDate: range.from,
    endDate: range.to,
    dimensions,
    type: "web",
    dataState: "final",
    // Page totals count each page; property totals count each search once.
    aggregationType: dimensions.includes("page") ? "auto" : "byProperty",
    rowLimit: Math.min(rowLimit, 25_000),
    startRow: 0,
    ...extra,
  }
}

async function fetchGoogleRows(query: QueryPerformance, dimension: SearchDimension, range: DateRange, limit: number, filters: DimensionFilter[] = []): Promise<DetailRow[]> {
  const response = await query(searchRequest([dimension], range, limit, filters.length ? {
    dimensionFilterGroups: [{ groupType: "and", filters }],
    ...(filters.some((filter) => filter.dimension === "page") ? { aggregationType: "auto" } : {}),
  } : {}))
  return (response.rows ?? []).flatMap((row) => row.keys?.[0] ? [{
    key: row.keys[0],
    clicks: row.clicks ?? 0,
    impressions: row.impressions ?? 0,
    ctr: row.impressions ? (row.clicks ?? 0) / row.impressions : 0,
    position: row.position ?? 0,
  }] : [])
}

/** Google's top searches or pages for a range, most clicks first. */
export async function googleRows(workspaceId: string, dimension: SearchDimension, range: DateRange, limit: number): Promise<DetailRow[]> {
  const kept = withinRetention(range)
  if (!kept) return []
  const query = await siteSearchConsole(workspaceId)
  if (!query) return []
  try {
    return await fetchGoogleRows(query, dimension, kept, limit)
  } catch {
    console.error("Search Console detail could not be loaded.")
    return []
  }
}

/**
 * The same, for some pages or searches only, and honest about trouble: null
 * when Search Console isn't connected, and an error when Google doesn't answer.
 */
export async function askGoogleRows(workspaceId: string, dimension: SearchDimension, range: DateRange, limit: number, filters: DimensionFilter[]): Promise<DetailRow[] | null> {
  const query = await siteSearchConsole(workspaceId)
  if (!query) return null
  const kept = withinRetention(range)
  return kept ? fetchGoogleRows(query, dimension, kept, limit, filters) : []
}

/** Bing sends everything it keeps in one go, so one answer serves every range. */
const bingStats = cached(
  async (apiKey: string, siteUrl: string, dimension: SearchDimension) =>
    dimension === "query" ? getQueryStats(apiKey, siteUrl) : getPageStats(apiKey, siteUrl),
  ["bing-stats-v1"],
  { revalidate: 600 },
)

/**
 * Bing's top searches or pages. Bing reports by week, so a week counts toward
 * a range when the date Bing gave it falls inside the range.
 */
export async function bingRows(workspaceId: string, dimension: SearchDimension, range: DateRange, limit: number): Promise<DetailRow[]> {
  const workspace = await site(workspaceId)
  if (!workspace?.bingSiteUrl) return []
  const apiKey = await getBingApiKey(workspace.ownerEmail)
  if (!apiKey) return []
  let rows: BingStatRow[]
  try {
    rows = await bingStats(apiKey, workspace.bingSiteUrl, dimension)
  } catch {
    console.error("Bing detail could not be loaded.")
    return []
  }
  const byKey = new Map<string, { clicks: number; impressions: number; weighted: number }>()
  for (const row of rows) {
    if (row.date < range.from || row.date > range.to) continue
    const total = byKey.get(row.key) ?? { clicks: 0, impressions: 0, weighted: 0 }
    total.clicks += row.clicks
    total.impressions += row.impressions
    total.weighted += row.position * row.impressions
    byKey.set(row.key, total)
  }
  return [...byKey]
    .map(([key, t]) => ({
      key,
      clicks: t.clicks,
      impressions: t.impressions,
      ctr: t.impressions ? t.clicks / t.impressions : 0,
      position: t.impressions ? t.weighted / t.impressions : 0,
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, limit)
}

function withChange(current: DetailRow[], previous: DetailRow[]): DetailChange[] {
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

/** Top rows for a range with their change against the comparison range. */
export async function getDimensionWithChange(
  dimension: SearchDimension,
  workspaceId: string,
  range: DateRange,
  compare: DateRange,
  limit = 100,
) {
  const [current, previous] = await Promise.all([
    googleRows(workspaceId, dimension, range, limit),
    googleRows(workspaceId, dimension, compare, limit * 3),
  ])
  return withChange(current, previous)
}

export async function getBingDimensionWithChange(
  dimension: SearchDimension,
  workspaceId: string,
  range: DateRange,
  compare: DateRange,
  limit = 100,
) {
  const [current, previous] = await Promise.all([
    bingRows(workspaceId, dimension, range, limit),
    bingRows(workspaceId, dimension, compare, limit * 3),
  ])
  return withChange(current, previous)
}
