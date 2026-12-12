import "@tanstack/react-start/server-only"
import { dimensionLabel } from "@/lib/google/performance"
import type { PerformanceReport } from "@/lib/google/performance"
import type { PerformanceFilters as Filters } from "@/lib/performanceFilters"

/** Discover and Google News have no search terms, only pages. */
export function querySupportedFor(filters: Filters) {
  return ![
    filters.searchType,
    ...(filters.compare === "dimension" && filters.compareDimension === "searchType"
      ? [filters.compareA, filters.compareB]
      : []),
  ].some((type) => ["discover", "googleNews"].includes(type))
}

/** Row labels for a table: country names, device names, times in PT. */
export function rowLabels(rows: { key: string }[], dimension: string, hourly: boolean) {
  return Object.fromEntries(
    rows.map((row) => [
      row.key,
      hourly
        ? `${new Date(row.key).toLocaleString("en-GB", { timeZone: "America/Los_Angeles" })} PT`
        : dimensionLabel(dimension, row.key),
    ]),
  )
}

/** Organic Search's top-queries and top-pages tables, and striking distance. */
export function organicTables(report: PerformanceReport, filters: Filters, querySupported: boolean) {
  const queries = report.queries ?? [],
    pages = report.pages ?? []
  const tables: { dimension: Filters["dimension"]; title: string; rows: typeof report.rows }[] = filters.hourly
    ? [{ dimension: "date", title: "Recent hours", rows: report.rows }]
    : [
        ...(querySupported ? [{ dimension: "query" as const, title: "Top queries", rows: queries }] : []),
        { dimension: "page", title: "Top pages", rows: pages },
      ]
  return {
    tables: tables.map(({ dimension, title, rows }) => ({
      dimension,
      title,
      rows,
      labels: rowLabels(rows, dimension, filters.hourly),
    })),
    striking:
      !filters.hourly && querySupported
        ? queries
            .filter((row) => row.currentReturned !== false && row.impressions > 0 && row.position >= 8 && row.position <= 20)
            .sort((a, b) => b.impressions - a.impressions)
        : null,
  }
}
