import type {
  DimensionFilter,
  PerformanceFilters,
  PerformanceDimension,
  SearchType,
} from "./performanceFilters"
import { segmentFilters } from "./performanceFilters"
import type { DateRange } from "./dates"
import type { Matrix } from "@/db/queries"

export type SearchRow = {
  keys?: string[] | null
  clicks?: number | null
  impressions?: number | null
  position?: number | null
}
export type PerformanceRequest = {
  startDate: string
  endDate: string
  dimensions: string[]
  type: string
  dataState: string
  aggregationType: string
  dimensionFilterGroups?: { groupType: string; filters: DimensionFilter[] }[]
  rowLimit: number
  startRow: number
}
export type PerformanceResponse = {
  rows?: SearchRow[] | null
  metadata?: {
    first_incomplete_date?: string | null
    first_incomplete_hour?: string | null
  }
}
export type PerformanceRow = {
  currentReturned?: boolean
  key: string
  clicks: number
  impressions: number
  ctr: number
  position: number
  previous?: {
    clicks: number
    impressions: number
    ctr: number
    position: number
  }
}
export type QueryPerformance = (
  request: PerformanceRequest
) => Promise<PerformanceResponse>
export const ROW_LIMIT = 25_000

export function performanceRequest(
  filters: PerformanceFilters,
  range: DateRange,
  dimension: string,
  secondary = false
): PerformanceRequest {
  const segment = segmentFilters(filters, secondary)
  const searchType =
    filters.compare === "dimension" && filters.compareDimension === "searchType"
      ? ((secondary ? filters.compareB : filters.compareA) as SearchType)
      : filters.searchType
  return {
    startDate: range.from,
    endDate: range.to,
    dimensions: [dimension],
    type: searchType,
    dataState: filters.hourly ? "hourly_all" : filters.fresh ? "all" : "final",
    aggregationType:
      dimension === "page" ||
      dimension === "searchAppearance" ||
      segment.some((f) => ["page", "searchAppearance"].includes(f.dimension)) ||
      ["discover", "googleNews"].includes(searchType)
        ? "auto"
        : "byProperty",
    ...(segment.length
      ? { dimensionFilterGroups: [{ groupType: "and", filters: segment }] }
      : {}),
    rowLimit: ROW_LIMIT,
    startRow: 0,
  }
}
export function toPerformanceMatrix(rows: SearchRow[]): Matrix {
  return new Map(
    rows.flatMap((row) => {
      if (!row.keys?.[0]) return []
      const clicks = row.clicks ?? 0,
        impressions = row.impressions ?? 0
      const cell = (value: number) => ({
        value,
        source: "gsc" as const,
        isOverride: false,
      })
      return [
        [
          row.keys[0],
          {
            clicks: cell(clicks),
            impressions: cell(impressions),
            ctr: cell(impressions ? clicks / impressions : 0),
            position: cell(row.position ?? 0),
          },
        ],
      ]
    })
  )
}
export function toPerformanceRows(rows: SearchRow[]): PerformanceRow[] {
  return rows.flatMap((row) =>
    row.keys?.[0]
      ? [
          {
            key: row.keys[0],
            clicks: row.clicks ?? 0,
            impressions: row.impressions ?? 0,
            ctr: row.impressions ? (row.clicks ?? 0) / row.impressions : 0,
            position: row.position ?? 0,
          },
        ]
      : []
  )
}
export function comparePerformanceRows(
  current: PerformanceRow[],
  previous: PerformanceRow[],
  enabled: boolean
): PerformanceRow[] {
  if (!enabled) return current
  const a = new Map(current.map((r) => [r.key, r])),
    b = new Map(previous.map((r) => [r.key, r]))
  // Include disappearing queries and pages, as well as newly visible ones.
  return [...new Set([...a.keys(), ...b.keys()])]
    .map((key) => ({
      ...(a.get(key) ?? {
        key,
        clicks: 0,
        impressions: 0,
        ctr: 0,
        position: 0,
      }),
      currentReturned: a.has(key),
      previous: b.get(key),
    }))
    .sort((x, y) => y.clicks - x.clicks)
}
export function dimensionAvailable(
  dimension: PerformanceDimension,
  searchType: string
) {
  return !(
    ["discover", "googleNews"].includes(searchType) && dimension === "query"
  )
}
