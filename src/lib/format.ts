import { formatDistanceStrict } from "date-fns"

export const formatters = {
  number: (v: number) =>
    new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(v),

  compact: (v: number) =>
    new Intl.NumberFormat("en-US", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(v),

  /** Input is a ratio (0.0432), output "4.32%". */
  percent: (v: number, digits = 2) =>
    new Intl.NumberFormat("en-US", {
      style: "percent",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(v),

  /** Already-a-percentage values (12.4 -> "12.4%"). */
  percentPoints: (v: number, digits = 1) => `${v.toFixed(digits)}%`,

  /** Average SERP position. One decimal, lower is better. */
  position: (v: number) => v.toFixed(1),

  currency: (v: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(v),
}

export function formatMetric(metricKey: string, value: number) {
  switch (metricKey) {
    case "ctr":
    case "bing_ctr":
      return formatters.percent(value)
    case "position":
      return formatters.position(value)
    case "engagement_rate":
      return formatters.percent(value)
    default:
      return formatters.number(value)
  }
}

/**
 * Period-over-period delta. `lowerIsBetter` flips the sentiment so a drop in
 * average position reads as an improvement.
 */
export type Direction = "up" | "down" | "flat"

export type ChangeDisplay = {
  /** Short label for the pill. */
  text: string
  direction: Direction
  isGood: boolean | null
  /** Fuller phrasing for a tooltip: the raw numbers behind the label. */
  title: string
}

/**
 * Turns two numbers into something a person can read at a glance.
 *
 * Percentages are the wrong unit twice over: a ranking that moves 9.6 -> 9.5 is
 * "up 0.1 places", not "-1.3%", and a metric growing from 4 to 235 is "59x",
 * not "+5772%". Both of those were on screen before this existed.
 */
export function describeChange(
  current: number,
  previous: number,
  options: {
    lowerIsBetter?: boolean
    /** "absolute" reports the raw difference, which is right for rank positions. */
    mode?: "percent" | "absolute"
    format?: (n: number) => string
  } = {},
): ChangeDisplay {
  const { lowerIsBetter = false, mode = "percent" } = options
  const format = options.format ?? formatters.number

  const diff = current - previous
  const numericDirection: Direction =
    Math.abs(diff) < 1e-9 ? "flat" : diff > 0 ? "up" : "down"
  const isGood =
    numericDirection === "flat" ? null : lowerIsBetter ? diff < 0 : diff > 0

  /**
   * For a ranking, the arrow should mean "moved up the page", not "the number
   * got bigger". Position 9.6 -> 9.5 is an improvement, and an arrow pointing
   * down at it reads as bad news however it's coloured.
   */
  const direction: Direction =
    lowerIsBetter && numericDirection !== "flat"
      ? numericDirection === "up"
        ? "down"
        : "up"
      : numericDirection

  const from = `${format(previous)} → ${format(current)}`

  if (previous === 0 && current === 0) {
    return { text: "No data", direction: "flat", isGood: null, title: "No data in either period" }
  }

  if (numericDirection === "flat") {
    return { text: "No change", direction: "flat", isGood: null, title: from }
  }

  if (previous === 0) {
    return {
      text: "New",
      direction,
      isGood,
      title: `No data in the comparison period; ${format(current)} now`,
    }
  }

  if (mode === "absolute") {
    const sign = lowerIsBetter ? "" : diff > 0 ? "+" : diff < 0 ? "−" : ""
    return {
      text: `${sign}${format(Math.abs(diff))}`,
      direction,
      isGood,
      title: from,
    }
  }

  const ratio = current / previous
  // Past roughly 10x, a percentage stops conveying anything.
  if (ratio >= 10) {
    return { text: `${ratio.toFixed(ratio >= 100 ? 0 : 1)}×`, direction, isGood, title: from }
  }
  if (ratio > 0 && ratio <= 0.1) {
    return { text: `−${(100 - ratio * 100).toFixed(0)}%`, direction, isGood, title: from }
  }

  const pct = diff / Math.abs(previous)
  const sign = pct > 0 ? "+" : "−"
  return {
    text: `${sign}${Math.abs(pct * 100).toFixed(1)}%`,
    direction,
    isGood,
    title: from,
  }
}


/** A page address shown as its path, since the domain is the same on every row. */
export function displayPath(url: string) {
  try {
    const u = new URL(url)
    return u.pathname === "/" ? "/ (home)" : u.pathname
  } catch {
    return url
  }
}

/** "3 days ago", for when something last happened. */
export function relativeTime(date: Date, now = new Date()) {
  const seconds = (now.getTime() - date.getTime()) / 1000
  if (seconds < 60) return "just now"
  return `${formatDistanceStrict(date, now)} ago`
}
