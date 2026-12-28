import { addDays, subDays } from "date-fns"
import { fromISO, previousRange, RANGE_PRESETS, toISO, yearOverYearRange, type DateRange, type RangePreset } from "@/lib/dates"
import type { ResolvedFilters, SearchParams } from "@/lib/searchParams"

/**
 * The date range for visitor pages. Unlike search figures, visits are known
 * within minutes, so the range runs to today in the website's timezone.
 */
export function resolveVisitorFilters(params: SearchParams, timezone: string, now = new Date()): ResolvedFilters {
  const wanted = Array.isArray(params.range) ? params.range[0] : params.range
  const preset: RangePreset = wanted && Object.hasOwn(RANGE_PRESETS, wanted) ? (wanted as RangePreset) : "28d"
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now)
  const spanDays = RANGE_PRESETS[preset].days
  const range: DateRange = { from: toISO(subDays(fromISO(today), spanDays - 1)), to: today }
  const compareMode = (Array.isArray(params.compare) ? params.compare[0] : params.compare) === "year" ? "year" : "previous"
  return { preset, compareMode, range, compare: compareMode === "year" ? yearOverYearRange(range) : previousRange(range), spanDays }
}

/** Every day of a range, as YYYY-MM-DD. */
export function daysOf({ from, to }: DateRange) {
  const days: string[] = []
  for (let day = fromISO(from); toISO(day) <= to; day = addDays(day, 1)) days.push(toISO(day))
  return days
}
