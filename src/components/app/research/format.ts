import { researchPath } from "@/lib/researchNavigation"

/** Number, date and address formats shared by the research reports. Plain functions, safe on server and client. */

export const compact = (v: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v)
export const whole = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(v)

/** "8 Oct 2026" from a provider timestamp such as "2026-10-08 09:14:00 +00:00". */
export function shortDate(value: string | null | undefined) {
  if (!value) return null
  const date = new Date(value.replace(" ", "T").replace(" +00:00", "Z"))
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
}

/** A page address without its scheme, for compact table cells. */
export function bareUrl(value: string) {
  return value.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") || value
}

export function pathOf(value: string) {
  try {
    const url = new URL(value)
    return `${url.pathname}${url.search}` || "/"
  } catch { return value }
}

/** Opens another research tool with a new target, keeping the market. Makes no request. */
export function exploreHref(input: { locationCode: number; languageCode: string; device: string }, kind: string, target: string) {
  return `${researchPath(kind)}?${new URLSearchParams({ target, locationCode: String(input.locationCode), languageCode: input.languageCode, device: input.device })}`
}

export const INTENT_LABELS = { informational: "Informational", commercial: "Commercial", transactional: "Transactional", navigational: "Navigational" } as const
