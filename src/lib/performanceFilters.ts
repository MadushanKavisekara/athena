import { format, subDays } from "date-fns"
import {
  RANGE_PRESETS,
  toISO,
  previousRange,
  yearOverYearRange,
  latestCompleteDate,
  earliestGscDate,
  formatRange,
  fromISO,
  type DateRange,
} from "./dates"
import type { SearchParams } from "./searchParams"

export const SEARCH_TYPES = {
  web: "Web",
  image: "Image",
  video: "Video",
  news: "News",
  discover: "Discover",
  googleNews: "Google News",
} as const
export const DIMENSIONS = {
  query: "Queries",
  page: "Pages",
  country: "Countries",
  device: "Devices",
  searchAppearance: "Search appearance",
  date: "Dates",
} as const
export const MATCH_OPERATORS = {
  contains: "Contains",
  notContains: "Does not contain",
  equals: "Exactly matches",
  notEquals: "Does not exactly match",
  includingRegex: "Matches regex",
  excludingRegex: "Does not match regex",
} as const
export type MatchOperator = keyof typeof MATCH_OPERATORS
export type FilterDimension =
  "country" | "device" | "query" | "page" | "searchAppearance"
export type PerformanceDimension = keyof typeof DIMENSIONS
export type SearchType = keyof typeof SEARCH_TYPES
export type DimensionFilter = {
  dimension: FilterDimension
  operator: MatchOperator
  expression: string
}
export type PerformanceFilters = {
  engine: "google" | "bing" | "all"
  preset: string
  range: DateRange
  compareRange: DateRange
  compare: "none" | "previous" | "year" | "custom" | "dimension"
  comparisonLabel: string
  dimension: PerformanceDimension
  searchType: SearchType
  filters: DimensionFilter[]
  compareDimension: FilterDimension | "searchType"
  compareOperator: MatchOperator
  compareA: string
  compareB: string
  granularity: "auto" | "day" | "week" | "month"
  fresh: boolean
  hourly: boolean
  errors: string[]
}
export const PERFORMANCE_PARAMS = [
  "country",
  "device",
  "query",
  "queryOp",
  "page",
  "pageOp",
  "appearance",
  "searchType",
  "dimension",
  "compareDimension",
  "compareOperator",
  "compareA",
  "compareB",
  "fresh",
]
export function pacificDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
export function validDate(s: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  )
}
export const spanDays = (range: DateRange) =>
  (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 + 1
const member = <T extends string>(
  value: string | undefined,
  values: readonly T[],
  fallback: T
): T => (values.includes(value as T) ? (value as T) : fallback)

export function resolvePerformanceFilters(
  params: SearchParams,
  now = new Date()
): PerformanceFilters {
  const get = (key: string) => one(params[key]) ?? ""
  const errors: string[] = []
  const preset = member(
    get("range"),
    [...Object.keys(RANGE_PRESETS), "custom", "24h"],
    "28d"
  )
  const hourly = preset === "24h"
  const end =
    get("fresh") === "1" ||
    ["country", "device", "searchAppearance"].includes(get("dimension"))
      ? new Date(`${pacificDate(now)}T12:00:00Z`)
      : latestCompleteDate(now)
  let range: DateRange = { from: toISO(subDays(end, 27)), to: toISO(end) }
  if (preset === "custom") range = { from: get("from"), to: get("to") }
  else if (preset === "16m")
    range = { from: earliestGscDate(now), to: toISO(end) }
  else if (!hourly)
    range = {
      from: toISO(
        subDays(
          end,
          RANGE_PRESETS[preset as keyof typeof RANGE_PRESETS].days - 1
        )
      ),
      to: toISO(end),
    }
  else {
    // Google dates follow Pacific time, including daylight saving time.
    const pt = (date: Date) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date)
    range = { from: pt(new Date(now.getTime() - 24 * 3600_000)), to: pt(now) }
  }
  const validateRange = (r: DateRange, label: string) => {
    if (!validDate(r.from) || !validDate(r.to) || r.from > r.to)
      errors.push(`${label}: choose valid dates with the start before the end.`)
    else if (spanDays(r) > 550)
      errors.push(`${label}: choose a period of 550 days or fewer.`)
    else if (r.to > toISO(now))
      errors.push(`${label}: the end date cannot be in the future.`)
  }
  validateRange(range, "Date range")
  // Keep malformed URL dates out of date arithmetic and chart allocation.
  if (errors.length) range = { from: toISO(subDays(end, 27)), to: toISO(end) }
  const compare = member(
    get("compare"),
    ["none", "previous", "year", "custom", "dimension"],
    hourly ? "none" : "previous"
  )
  const compareRange =
    compare === "custom"
      ? { from: get("compareFrom"), to: get("compareTo") }
      : compare === "year"
        ? yearOverYearRange(range)
        : compare === "dimension"
          ? range
          : previousRange(range)
  if (compare === "custom") validateRange(compareRange, "Comparison period")
  if (hourly && !["none", "previous"].includes(compare))
    errors.push(
      "The 24-hour view supports comparison with the previous 24 hours only."
    )
  const filters: DimensionFilter[] = []
  const add = (
    dimension: FilterDimension,
    expression: string,
    operator: MatchOperator = "equals"
  ) => {
    if (!expression) return
    if (expression.length > 4096)
      errors.push(`${dimension}: use at most 4,096 characters.`)
    else filters.push({ dimension, operator, expression })
  }
  const country = get("country").toLowerCase()
  if (country && !/^[a-z]{3}$/.test(country))
    errors.push("Choose a country with a three-letter country code.")
  else add("country", country)
  const device = get("device").toUpperCase()
  if (device && !["DESKTOP", "MOBILE", "TABLET"].includes(device))
    errors.push("Choose desktop, mobile or tablet.")
  else add("device", device)
  add(
    "query",
    get("query"),
    member(
      get("queryOp"),
      Object.keys(MATCH_OPERATORS) as MatchOperator[],
      "contains"
    )
  )
  add(
    "page",
    get("page"),
    member(
      get("pageOp"),
      Object.keys(MATCH_OPERATORS) as MatchOperator[],
      "contains"
    )
  )
  add("searchAppearance", get("appearance"))
  const compareDimension = member(
    get("compareDimension"),
    ["country", "device", "query", "page", "searchAppearance", "searchType"],
    "device"
  )
  const compareA = get("compareA"),
    compareB = get("compareB")
  if (compare === "dimension") {
    if (!compareA || !compareB || compareA === compareB)
      errors.push("Choose two different values to compare.")
    if (compareA.length > 4096 || compareB.length > 4096)
      errors.push("Comparison values must be at most 4,096 characters.")
    if (
      compareDimension === "country" &&
      ![compareA, compareB].every((v) => /^[a-z]{3}$/i.test(v))
    )
      errors.push("Choose two valid countries.")
    if (
      compareDimension === "device" &&
      ![compareA, compareB].every((v) =>
        ["DESKTOP", "MOBILE", "TABLET"].includes(v)
      )
    )
      errors.push("Choose two valid devices.")
    if (
      compareDimension === "searchType" &&
      ![compareA, compareB].every((v) => Object.keys(SEARCH_TYPES).includes(v))
    )
      errors.push("Choose two valid search types.")
  }
  if (compare === "dimension") {
    const index = filters.findIndex(
      (filter) => filter.dimension === compareDimension
    )
    if (index >= 0) filters.splice(index, 1)
  }
  const searchType = member(
    get("searchType"),
    Object.keys(SEARCH_TYPES) as SearchType[],
    "web"
  )
  const hasGoogleFilter =
    filters.length > 0 ||
    compare === "dimension" ||
    searchType !== "web" ||
    hourly ||
    get("fresh") === "1" ||
    ["country", "device", "searchAppearance"].includes(get("dimension"))
  // A Search Console segment cannot be mixed with unfiltered Bing totals.
  const engine = hasGoogleFilter
    ? "google"
    : member(get("engine"), ["google", "bing", "all"], "all")
  const comparisonLabel =
    compare === "dimension"
      ? `${compareA} vs ${compareB}`
      : compare === "custom"
        ? formatRange(compareRange)
        : compare === "year"
          ? `Same period last year (${formatRange(compareRange)})`
          : hourly
            ? "Previous 24 hours"
            : `Previous period (${formatRange(compareRange)})`
  return {
    engine,
    preset,
    range,
    compareRange,
    compare,
    comparisonLabel,
    filters,
    searchType,
    compareDimension,
    compareOperator: member(
      get("compareOperator"),
      Object.keys(MATCH_OPERATORS) as MatchOperator[],
      "equals"
    ),
    compareA,
    compareB,
    dimension: hourly
      ? "date"
      : member(
          get("dimension"),
          Object.keys(DIMENSIONS) as PerformanceDimension[],
          ["discover", "googleNews"].includes(searchType) ? "page" : "query"
        ),
    granularity: member(
      get("granularity"),
      ["auto", "day", "week", "month"],
      "auto"
    ),
    fresh: get("fresh") === "1",
    hourly,
    errors,
  }
}

/** Views that Athena's saved totals cannot answer, so they ask Search Console directly. */
export function needsLiveGoogle(filters: PerformanceFilters) {
  return (
    filters.filters.length > 0 ||
    filters.searchType !== "web" ||
    filters.compare === "dimension" ||
    filters.hourly ||
    filters.fresh
  )
}

/**
 * Search Console only serves its last 16 months. A live view that reaches
 * further back starts on the oldest day it keeps and drops a period
 * comparison it can't fill, instead of failing outright. A half-empty
 * comparison would read as a collapse in traffic, so it is dropped whole.
 */
export function fitSearchConsoleRetention(
  filters: PerformanceFilters,
  now = new Date()
): { filters: PerformanceFilters; notice: string | null } {
  const earliest = earliestGscDate(now)
  if (filters.hourly || filters.errors.length || filters.range.to < earliest)
    return { filters, notice: null }
  let next = filters
  const notes: string[] = []
  if (filters.range.from < earliest) {
    const range = { from: earliest, to: filters.range.to }
    next = {
      ...next,
      range,
      compareRange: next.compare === "dimension" ? range : next.compareRange,
    }
    notes.push(
      `Google keeps 16 months of data, so this view starts on ${format(fromISO(earliest), "d MMM yyyy")}.`
    )
  }
  if (
    next.compare !== "none" &&
    next.compare !== "dimension" &&
    next.compareRange.from < earliest
  ) {
    next = { ...next, compare: "none" }
    notes.push(
      "The comparison is hidden because Google only keeps 16 months of data, and the earlier period falls outside that. Choose a shorter range to compare."
    )
  }
  return { filters: next, notice: notes.join(" ") || null }
}

export function segmentFilters(
  filters: PerformanceFilters,
  secondary = false
): DimensionFilter[] {
  if (
    filters.compare !== "dimension" ||
    filters.compareDimension === "searchType"
  )
    return filters.filters
  const dimension = filters.compareDimension
  const expression = secondary ? filters.compareB : filters.compareA
  return [
    ...filters.filters.filter((f) => f.dimension !== dimension),
    {
      dimension,
      expression:
        dimension === "country" ? expression.toLowerCase() : expression,
      operator: ["query", "page"].includes(dimension)
        ? filters.compareOperator
        : "equals",
    },
  ]
}
