import { requireUser, requirePageAccess } from "@/lib/auth/access"
import { getDimensionWithChange } from "@/lib/searchDetail"
import { isoDateSchema } from "@/lib/outcomes"
import { loadPerformance } from "@/lib/google/performance"
import { resolvePerformanceFilters } from "@/lib/performanceFilters"
import type { SearchParams } from "@/lib/searchParams"
import { organicTables, querySupportedFor } from "@/server/organicTables"

/**
 * The Overview's top searches and pages for a date range, asked of Google
 * when the card opens. The browser keeps a copy for the day.
 */
export async function loadTopSearches(workspaceId: string, from: string, to: string, compareFrom: string, compareTo: string) {
  await requireUser()
  await requirePageAccess(workspaceId, "/organic")
  for (const date of [from, to, compareFrom, compareTo]) isoDateSchema.parse(date)
  const range = { from, to }, compare = { from: compareFrom, to: compareTo }
  const [queries, pages] = await Promise.all([
    getDimensionWithChange("query", workspaceId, range, compare, 5),
    getDimensionWithChange("page", workspaceId, range, compare, 5),
  ])
  const top = (row: (typeof queries)[number]) => ({
    key: row.key, clicks: row.clicks, impressions: row.impressions, position: row.position, positionChange: row.positionChange,
  })
  return { queries: queries.map(top), pages: pages.map(top) }
}

/**
 * Organic Search's tables for a plain view (no filters), asked of Google and
 * Bing after the chart shows. The browser keeps a copy for the day.
 */
export async function loadOrganicTables(workspaceId: string, params: SearchParams) {
  await requireUser()
  await requirePageAccess(workspaceId, "/organic")
  const filters = resolvePerformanceFilters(params)
  const querySupported = querySupportedFor(filters)
  const report = await loadPerformance(workspaceId, { ...filters, dimension: querySupported ? "query" : "page" })
  if (report.error) return { error: report.error, tables: [], striking: null }
  return { error: null, ...organicTables(report, filters, querySupported) }
}
