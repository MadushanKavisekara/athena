import {
  addDays,
  differenceInCalendarDays,
  eachDayOfInterval,
  format,
  parseISO,
  subDays,
  subMonths,
} from "date-fns"
import { GSC_DATA_LAG_DAYS, GSC_RETENTION_MONTHS } from "./constants"

export type DateRange = { from: string; to: string }

export const toISO = (d: Date) => format(d, "yyyy-MM-dd")
export const fromISO = (s: string) => parseISO(s)

/**
 * The most recent day Search Console is likely to have finalised. Using
 * "today" makes every dashboard end in a misleading cliff down to zero.
 */
export function latestCompleteDate(now = new Date()) {
  return subDays(now, GSC_DATA_LAG_DAYS)
}

export const RANGE_PRESETS = {
  "7d": { label: "Last 7 days", days: 7 },
  "28d": { label: "Last 28 days", days: 28 },
  "90d": { label: "Last 3 months", days: 90 },
  "180d": { label: "Last 6 months", days: 180 },
  "365d": { label: "Last 12 months", days: 365 },
  "16m": { label: "Last 16 months", days: 486 },
} as const

export type RangePreset = keyof typeof RANGE_PRESETS

export function resolveRange(
  preset: RangePreset | "custom",
  custom?: Partial<DateRange>,
  now = new Date(),
): DateRange {
  if (preset === "custom" && custom?.from && custom?.to) {
    return { from: custom.from, to: custom.to }
  }
  const key = (preset === "custom" ? "28d" : preset) as RangePreset
  const to = latestCompleteDate(now)
  const from = subDays(to, RANGE_PRESETS[key].days - 1)
  return { from: toISO(from), to: toISO(to) }
}

/** The immediately preceding window of equal length, for period-over-period. */
export function previousRange({ from, to }: DateRange): DateRange {
  const start = fromISO(from)
  const end = fromISO(to)
  const days = differenceInCalendarDays(end, start) + 1
  return {
    from: toISO(subDays(start, days)),
    to: toISO(subDays(end, days)),
  }
}

/** Same window one year earlier. The honest comparison for seasonal traffic. */
export function yearOverYearRange({ from, to }: DateRange): DateRange {
  return {
    from: toISO(subMonths(fromISO(from), 12)),
    to: toISO(subMonths(fromISO(to), 12)),
  }
}

export function rangeDays({ from, to }: DateRange) {
  return eachDayOfInterval({ start: fromISO(from), end: fromISO(to) }).map(toISO)
}

/** Oldest date Search Console will still serve. */
export function earliestGscDate(now = new Date()) {
  return toISO(addDays(subMonths(now, GSC_RETENTION_MONTHS), 1))
}

export function formatDateLabel(iso: string, span: number) {
  if (iso.includes("T")) return new Date(iso).toLocaleTimeString("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit" })
  const d = fromISO(iso)
  if (span > 180) return format(d, "MMM yyyy")
  if (span > 31) return format(d, "MMM d")
  return format(d, "MMM d")
}

const SHORT = "d MMM"

/** "8 Sep to 5 Oct 2026", with the year shown once unless the range spans two. */
export function formatRange({ from, to }: DateRange) {
  const start = fromISO(from),
    end = fromISO(to)
  // A hand-typed date that doesn't parse is reported as an error elsewhere.
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return `${from} to ${to}`
  const sameYear = start.getFullYear() === end.getFullYear()
  return `${format(start, sameYear ? SHORT : SHORT + " yyyy")} to ${format(end, SHORT + " yyyy")}`
}

/** "the previous 28 days (2 Jul to 29 Jul)": context for every delta on screen. */
/** The comparison window in a few words, for a card footer: "the previous 28 days". */
export function shortComparison(range: DateRange, mode: "previous" | "year") {
  const days = differenceInCalendarDays(fromISO(range.to), fromISO(range.from)) + 1
  return mode === "year" ? "the same days last year" : `the previous ${days} days`
}

export function describeComparison(
  range: DateRange,
  compare: DateRange,
  mode: "previous" | "year",
) {
  const days = differenceInCalendarDays(fromISO(range.to), fromISO(range.from)) + 1
  const window = formatRange(compare)
  return mode === "year"
    ? `the same ${days} days a year earlier (${window})`
    : `the previous ${days} days (${window})`
}
