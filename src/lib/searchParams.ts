import {
  RANGE_PRESETS,
  resolveRange,
  previousRange,
  yearOverYearRange,
  type DateRange,
  type RangePreset,
} from "./dates"

export type SearchParams = Record<string, string | string[] | undefined>

const one = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v

export type CompareMode = "previous" | "year"

export type ResolvedFilters = {
  preset: RangePreset | "custom"
  compareMode: CompareMode
  range: DateRange
  compare: DateRange
  spanDays: number
}

/**
 * Date range lives in the URL, so a particular view can be linked to or
 * reloaded mid-presentation without losing its place.
 */
export function resolveFilters(params: SearchParams): ResolvedFilters {
  const rawPreset = one(params.range)
  const preset = (
    rawPreset && (rawPreset in RANGE_PRESETS || rawPreset === "custom")
      ? rawPreset
      : "28d"
  ) as RangePreset | "custom"

  const range = resolveRange(preset, {
    from: one(params.from),
    to: one(params.to),
  })

  const compareMode: CompareMode =
    one(params.compare) === "year" ? "year" : "previous"

  const compare =
    compareMode === "year" ? yearOverYearRange(range) : previousRange(range)

  const spanDays =
    (new Date(range.to).getTime() - new Date(range.from).getTime()) /
      86_400_000 +
    1

  return { preset, compareMode, range, compare, spanDays }
}
