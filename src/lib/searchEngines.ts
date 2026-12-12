import type { DayRow, Matrix } from "@/db/queries"

/**
 * Google and Bing combined, the default view of Organic Search.
 *
 * Bing's daily figures are stored under prefixed keys (bing_clicks, ...).
 * Folding them into Google's keys gives a matrix the normal helpers already
 * understand: aggregate() and toSeries() then recompute CTR from the combined
 * clicks and impressions instead of averaging two CTRs. Position stays
 * Google's alone, since Bing reports no daily position.
 */
export function combineEngines(google: Matrix, bing: Matrix): Matrix {
  const combined: Matrix = new Map()
  for (const date of new Set([...google.keys(), ...bing.keys()])) {
    const g = google.get(date) ?? {}
    const b = bing.get(date) ?? {}
    const day: DayRow = {}
    for (const key of ["clicks", "impressions"] as const) {
      const gc = g[key]
      const bc = b[`bing_${key}`]
      if (!gc && !bc) continue
      day[key] = {
        value: (gc?.value ?? 0) + (bc?.value ?? 0),
        source: (gc ?? bc)!.source,
        isOverride: Boolean(gc?.isOverride || bc?.isOverride),
      }
    }
    if (g.position) day.position = g.position
    combined.set(date, day)
  }
  return combined
}

type EngineRow = {
  key: string
  clicks: number
  impressions: number
  ctr: number
  position: number
  clicksChange?: number
  positionChange?: number | null
}

/**
 * Merges per-engine query or page rows on their key. Clicks and impressions
 * add up, CTR is recomputed from them, and position (and its change) is
 * weighted by each engine's impressions, the same way Search Console weights
 * position across days.
 */
export function mergeEngineRows(...lists: EngineRow[][]): EngineRow[] {
  const byKey = new Map<string, EngineRow[]>()
  for (const list of lists) {
    for (const row of list) {
      const key = row.key.trim().toLowerCase()
      byKey.set(key, [...(byKey.get(key) ?? []), row])
    }
  }

  return [...byKey.values()]
    .map((rows) => {
      const clicks = rows.reduce((a, r) => a + r.clicks, 0)
      const impressions = rows.reduce((a, r) => a + r.impressions, 0)
      const weighted = (pick: (r: EngineRow) => number | null | undefined) => {
        let sum = 0
        let weight = 0
        for (const r of rows) {
          const value = pick(r)
          if (value == null || r.impressions <= 0) continue
          sum += value * r.impressions
          weight += r.impressions
        }
        return weight ? sum / weight : null
      }
      const hasChange = rows.some((r) => r.clicksChange !== undefined)
      return {
        key: rows[0].key,
        clicks,
        impressions,
        ctr: impressions ? clicks / impressions : 0,
        position: weighted((r) => r.position) ?? 0,
        clicksChange: hasChange ? rows.reduce((a, r) => a + (r.clicksChange ?? 0), 0) : undefined,
        positionChange: weighted((r) => r.positionChange),
      }
    })
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
}
