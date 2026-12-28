import { z } from "zod"
import { GOAL_KINDS, type GoalKind } from "./goals"

/**
 * What Athena counts on a website, read live from its PostHog project. Only
 * these choices are saved; visits, results and recordings are asked of
 * PostHog when a page needs them and never stored.
 */

/** A PostHog event or property name: letters, numbers and a few safe marks. */
const name = z.string().trim().max(120).regex(/^[\w$][\w $.:/-]*$/, "Use the name exactly as it appears in PostHog.")
/** Property names are written into a query as a path, so they are stricter. */
const property = z.string().trim().max(80).regex(/^[A-Za-z_$][\w$]*$/, "Property names use letters, numbers and _ only.")
const path = z.string().trim().max(200).regex(/^\/[^\s'"\\?#]*$/, "Start the page with /, such as /book.")
const host = z.string().trim().toLowerCase().max(200).regex(/^[a-z0-9.-]+(:\d+)?$/, "Use a website address without https://, such as www.example.com.")

export const isTimezone = (value: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value })
    return /^[\w+/-]+$/.test(value)
  } catch {
    return false
  }
}

export const visitorSettingsSchema = z.object({
  /** Days and hours are counted in this timezone. */
  timezone: z.string().max(60).refine(isTimezone, "Choose a timezone from the list."),
  /** Only count visits to these addresses. Empty counts every one. */
  hosts: z.array(host).max(10),
  /** ISO code of a country to leave out, usually where the team works. */
  hiddenCountry: z.string().regex(/^[A-Z]{2}$/).nullable(),
  /** The button that leads there, and the property naming which one it was. */
  action: z.object({ event: name, property: property.nullable(), label: z.string().trim().min(1).max(40) }).nullable(),
  goalPage: path.nullable(),
  /** What counts as a result here, such as a booking or an order. Null shows no page for it. */
  goal: z.object({
    kind: z.enum(GOAL_KINDS as [GoalKind, ...GoalKind[]]),
    event: name,
    /** What people choose between, such as "Safari" or "Product". */
    itemLabel: z.string().trim().min(1).max(30),
    currency: z.string().regex(/^[A-Z]{3}$/, "Use a three-letter currency, such as USD."),
    ref: property.nullable(),
    item: property.nullable(),
    date: property.nullable(),
    guests: property.nullable(),
    value: property.nullable(),
    /** Where the owner sees who sent it. */
    adminUrl: z.url({ protocol: /^https$/, error: "Use a full https:// address." }).max(300).nullable(),
  }).nullable(),
  contacts: z.array(z.object({ event: name, label: z.string().trim().min(1).max(40) })).max(6),
})

export type VisitorSettings = z.infer<typeof visitorSettingsSchema>

export const DEFAULT_VISITOR_SETTINGS: VisitorSettings = {
  timezone: "UTC", hosts: [], hiddenCountry: null, action: null, goalPage: null, goal: null, contacts: [],
}

export type Totals = {
  visitors: number
  views: number
  visits: number
  clicks: number
  clickers: number
  reached: number
  /** People who used each contact link, in the order of the settings. */
  contacts: number[]
}

export type DayPoint = { date: string; visitors: number; clicks: number; reached: number; results: number }

export type SourceRow = { label: string; visits: number; clicked: number; reached: number; booked: number }
export type SourceTab = "channel" | "referrer" | "campaign" | "landing"

export type PeopleRow = { label: string; code?: string; visitors: number; clickers: number }
/** Monday is 1. */
export type HeatCell = { day: number; hour: number; value: number }

/** One visit, with where it came from and the pages opened, in order. */
export type Visit = {
  sessionId: string
  startedAt: number
  country: string
  countryCode: string
  device: string
  browser: string
  channel: string
  referrer: string
  campaign: string
  landing: string
  pages: { path: string; at: number }[]
  click: { at: number; button: string; page: string } | null
  reached: boolean
  recorded: boolean
}

export type Result = {
  ref: string
  at: number
  item: string
  /** YYYY-MM-DD, or empty. */
  date: string
  guests: number
  value: number
  visit: Visit | null
}

export type Recording = {
  sessionId: string
  startedAt: number
  seconds: number
  activeSeconds: number
  clicks: number
  visit: Visit
}

/** "🇦🇪" from "AE". */
export function flag(code?: string) {
  return code && /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : ""
}
