import type { SeriesPoint } from "@/db/queries"
import { DERIVED_RATIOS } from "./constants"

/**
 * Zips the comparison window onto the current one by position, not by date.
 * The two windows have different dates by definition, and day 1 of each is
 * what you actually want lined up.
 */
export function withComparison(
  current: SeriesPoint[],
  previous: SeriesPoint[],
  keys: string[]
): SeriesPoint[] {
  return current.map((point, i) => {
    const prev = previous[i]
    const merged: SeriesPoint = { ...point }
    for (const key of keys) {
      const value = prev?.[key]
      merged[`${key}__prev`] = typeof value === "number" ? value : null
    }
    return merged
  })
}

export function seriesValues(points: SeriesPoint[], key: string): number[] {
  return points.map((p) =>
    typeof p[key] === "number" ? (p[key] as number) : 0
  )
}

/* ------------------------------------------------------------------ */
/* Bucketing                                                           */
/* ------------------------------------------------------------------ */

export type Bucket = "day" | "week" | "month"

/**
 * 365 daily points in a 700px-wide chart is noise, not information. Long
 * ranges get rolled up so the trend is the thing you see.
 */
export function chooseBucket(spanDays: number): Bucket {
  if (spanDays > 400) return "month"
  if (spanDays > 120) return "week"
  return "day"
}

export const BUCKET_LABEL: Record<Bucket, string> = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
}

function bucketKeyFor(iso: string, bucket: Bucket): string {
  if (bucket === "month") return `${iso.slice(0, 7)}-01`
  if (bucket === "week") {
    const d = new Date(`${iso}T00:00:00Z`)
    // Roll back to Monday so weeks line up with how search traffic actually moves.
    const dow = (d.getUTCDay() + 6) % 7
    d.setUTCDate(d.getUTCDate() - dow)
    return d.toISOString().slice(0, 10)
  }
  return iso
}

/** Strips the "__prev" suffix so comparison keys reuse the base metric's rule. */
function baseKey(key: string) {
  return key.endsWith("__prev") ? key.slice(0, -"__prev".length) : key
}

/**
 * Rolls daily points into weeks or months, applying each metric's real
 * aggregation rule: CTR is recomputed from summed clicks and impressions,
 * average position is impression-weighted, everything else sums.
 */
export function bucketSeries(
  points: SeriesPoint[],
  keys: string[],
  bucket: Bucket,
  keepPartialEdges = false
): SeriesPoint[] {
  if (bucket === "day" || points.length === 0) return points

  const groups = new Map<string, SeriesPoint[]>()
  for (const p of points) {
    const key = bucketKeyFor(String(p.date), bucket)
    const list = groups.get(key) ?? []
    list.push(p)
    groups.set(key, list)
  }

  const num = (p: SeriesPoint, k: string) =>
    typeof p[k] === "number" ? (p[k] as number) : 0

  const ordered = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))

  // A partial first or last bucket draws a cliff that isn't in the data. A
  // 2-day week reads as a collapse. Drop incomplete edges rather than
  // presenting them as real movement.
  const expected = (bucketStart: string) =>
    bucket === "week"
      ? 7
      : new Date(
          Date.UTC(
            Number(bucketStart.slice(0, 4)),
            Number(bucketStart.slice(5, 7)),
            0
          )
        ).getUTCDate()

  if (!keepPartialEdges && ordered.length > 2) {
    const [firstKey, firstRows] = ordered[0]
    if (firstRows.length < expected(firstKey)) ordered.shift()
    const [lastKey, lastRows] = ordered[ordered.length - 1]
    if (lastRows.length < expected(lastKey)) ordered.pop()
  }

  return ordered.map(([date, rows]) => {
    const out: SeriesPoint = { date }
    const comparisonDates = rows
      .map((row) => row.comparisonDate)
      .filter((value): value is string => typeof value === "string")
    if (comparisonDates.length)
      out.comparisonDate =
        comparisonDates[0] === comparisonDates.at(-1)
          ? comparisonDates[0]
          : `${comparisonDates[0]} to ${comparisonDates.at(-1)}`
    for (const key of keys) {
      const suffix = key.endsWith("__prev") ? "__prev" : ""
      const base = baseKey(key)

      const ratio = DERIVED_RATIOS[base]
      // Zero-impression days have no ratio or position, but are observed days.
      const unobserved = rows.some((p) => {
        if (ratio)
          return (
            p[`${ratio[0]}${suffix}`] == null ||
            p[`${ratio[1]}${suffix}`] == null
          )
        if (base === "position")
          return (
            p[`impressions${suffix}`] == null ||
            (num(p, `impressions${suffix}`) > 0 && p[key] == null)
          )
        return p[key] == null
      })
      if (unobserved) {
        out[key] = null
        continue
      }

      if (ratio) {
        const top = rows.reduce((a, p) => a + num(p, `${ratio[0]}${suffix}`), 0)
        const bottom = rows.reduce(
          (a, p) => a + num(p, `${ratio[1]}${suffix}`),
          0
        )
        out[key] = bottom ? top / bottom : 0
        continue
      }

      if (base === "position") {
        let weighted = 0
        let weight = 0
        for (const p of rows) {
          const impr = num(
            p,
            `${p[`position_impressions${suffix}`] != null ? "position_impressions" : "impressions"}${suffix}`
          )
          const pos = num(p, key)
          if (!impr || !pos) continue
          weighted += pos * impr
          weight += impr
        }
        if (weight > 0) {
          out[key] = weighted / weight
        } else {
          out[key] = null
        }
        continue
      }

      out[key] = rows.reduce((a, p) => a + num(p, key), 0)
    }
    return out
  })
}

/** Rolling count means; ratios and position retain their actual weights. */
export function rollingSeries(
  points: SeriesPoint[],
  keys: string[],
  window = 7
): SeriesPoint[] {
  return points.map((point, i) => {
    const out: SeriesPoint = { ...point }
    const rows = points.slice(Math.max(0, i - window + 1), i + 1)
    for (const key of keys) {
      const base = baseKey(key)
      const suffix = key.endsWith("__prev") ? "__prev" : ""
      const ratio = DERIVED_RATIOS[base]
      const number = (row: SeriesPoint, metric: string) =>
        typeof row[metric] === "number" ? (row[metric] as number) : 0
      const total = (metric: string) =>
        rows.reduce((sum, row) => sum + number(row, metric), 0)
      if (
        rows.length < window ||
        rows.some(
          (row) =>
            row[`impressions${suffix}`] == null ||
            (row[key] == null && number(row, `impressions${suffix}`) > 0)
        )
      ) {
        out[`${key}__avg`] = null
      } else if (ratio) {
        const denominator = total(`${ratio[1]}${suffix}`)
        out[`${key}__avg`] = denominator
          ? total(`${ratio[0]}${suffix}`) / denominator
          : null
      } else if (base === "position") {
        const weightKey = rows.some(
          (row) => row[`position_impressions${suffix}`] != null
        )
          ? `position_impressions${suffix}`
          : `impressions${suffix}`
        const denominator = total(weightKey)
        out[`${key}__avg`] = denominator
          ? rows.reduce(
              (sum, row) => sum + number(row, key) * number(row, weightKey),
              0
            ) / denominator
          : null
      } else {
        out[`${key}__avg`] = total(key) / window
      }
    }
    return out
  })
}
