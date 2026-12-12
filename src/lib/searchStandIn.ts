import type { PerformanceRequest, PerformanceResponse, QueryPerformance } from "@/lib/performanceData"

/** One day of one search (or page) as Search Console would report it. */
export type FakeSearchRow = {
  date: string
  query?: string
  page?: string
  clicks: number
  impressions: number
  position: number
}

/**
 * Answers Search Console requests from a list of rows, the way Google does
 * (for tests, and for the sample website, which has no Google account):
 * the date range, regular-expression filters on query or page, grouping by
 * the requested dimensions (position weighted by impressions), most clicks
 * first, and paging with startRow and rowLimit.
 */
export function fakeSearchConsole(rows: FakeSearchRow[]): QueryPerformance {
  return async (request: PerformanceRequest): Promise<PerformanceResponse> => {
    const filters = request.dimensionFilterGroups?.flatMap((group) => group.filters) ?? []
    const matching = rows.filter((row) => {
      if (row.date < request.startDate || row.date > request.endDate) return false
      return filters.every((filter) => {
        const value = filter.dimension === "query" ? row.query : filter.dimension === "page" ? row.page : undefined
        if (value === undefined) return false
        if (filter.operator === "includingRegex") return new RegExp(filter.expression).test(value)
        if (filter.operator === "equals") return value === filter.expression
        return true
      })
    })
    const groups = new Map<string, { keys: string[]; clicks: number; impressions: number; weighted: number }>()
    for (const row of matching) {
      const keys = request.dimensions.map((d) => (d === "date" ? row.date : d === "query" ? row.query : d === "page" ? row.page : undefined) ?? "")
      if (keys.some((k) => !k)) continue
      const id = JSON.stringify(keys)
      const group = groups.get(id) ?? { keys, clicks: 0, impressions: 0, weighted: 0 }
      group.clicks += row.clicks
      group.impressions += row.impressions
      group.weighted += row.position * row.impressions
      groups.set(id, group)
    }
    const start = request.startRow ?? 0
    return {
      rows: [...groups.values()]
        .sort((a, b) => b.clicks - a.clicks)
        .slice(start, start + request.rowLimit)
        .map((g) => ({ keys: g.keys, clicks: g.clicks, impressions: g.impressions, position: g.impressions ? g.weighted / g.impressions : 0 })),
    }
  }
}
