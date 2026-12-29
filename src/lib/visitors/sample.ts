import type { DateRange } from "@/lib/dates"
import { daysOf } from "./range"
import type { Result, DayPoint, HeatCell, PeopleRow, Recording, SourceRow, SourceTab, Totals, Visit, VisitorSettings } from "./types"

/**
 * The sample website's visitors, made up on the spot. The same day always
 * gives the same numbers, so every page agrees.
 */
export const SAMPLE_SETTINGS: VisitorSettings = {
  timezone: "UTC", hosts: [], hiddenCountry: null,
  action: { event: "book_demo_clicked", property: "button", label: "Book a demo" },
  goalPage: "/demo",
  goal: { kind: "bookings", event: "demo_booked", itemLabel: "Plan", currency: "USD", ref: "ref", item: "plan", date: "date", guests: "seats", value: "value", adminUrl: null },
  contacts: [{ event: "email_clicked", label: "Email" }, { event: "phone_clicked", label: "Phone" }, { event: "message_sent", label: "Contact form" }],
}

/** A steady pseudo-random number in [0, 1) for a word. */
function chance(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
const pick = <T>(list: readonly T[], seed: string) => list[Math.floor(chance(seed) * list.length)]

const COUNTRIES = [["United States", "US", 0.34], ["United Kingdom", "GB", 0.17], ["Germany", "DE", 0.11], ["Canada", "CA", 0.09], ["India", "IN", 0.08], ["Australia", "AU", 0.07], ["Netherlands", "NL", 0.05], ["France", "FR", 0.04], ["Brazil", "BR", 0.02], ["Singapore", "SG", 0.015], ["United Arab Emirates", "AE", 0.01], ["Japan", "JP", 0.005]] as const
const PAGES = [["/", 0.42], ["/pricing", 0.24], ["/features/rank-tracking", 0.17], ["/blog/seo-analytics-dashboard", 0.15], ["/blog/track-ai-traffic-ga4", 0.12], ["/demo", 0.08], ["/compare/alternatives", 0.07]] as const
const CHANNELS = [["Organic Search", "google.com", 0.44], ["Direct", "", 0.26], ["AI", "chatgpt.com", 0.12], ["Referral", "news.ycombinator.com", 0.08], ["Organic Social", "linkedin.com", 0.06], ["Email", "", 0.04]] as const
const PLANS = [["Starter", 49], ["Team", 149], ["Agency", 399]] as const
const BUTTONS = ["Header", "Homepage", "Pricing table", "Blog post"] as const

function day(date: string): DayPoint {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  const quiet = weekday === 0 || weekday === 6 ? 0.55 : 1
  const visitors = Math.round(410 * quiet * (0.82 + chance(`${date}v`) * 0.36))
  const clicks = Math.round(visitors * (0.04 + chance(`${date}c`) * 0.025))
  return { date, visitors, clicks, reached: Math.round(clicks * 0.8), results: Math.round(clicks * (0.06 + chance(`${date}b`) * 0.12)) }
}

export const daily = (range: DateRange) => daysOf(range).map(day)

function sum(range: DateRange): Totals {
  const days = daily(range)
  const add = (key: "visitors" | "clicks" | "reached") => days.reduce((total, d) => total + d[key], 0)
  const visitors = Math.round(add("visitors") * 0.86), clicks = add("clicks")
  const people = (share: number) => Math.round(visitors * share)
  return { visitors, views: Math.round(visitors * 2.4), visits: Math.round(visitors * 1.18), clicks, clickers: Math.round(clicks * 0.82), reached: Math.round(add("reached") * 0.84), contacts: [people(0.011), people(0.004), people(0.007)] }
}
export const totals = (range: DateRange, compare: DateRange) => ({ current: sum(range), previous: sum(compare) })

const shares = <T extends readonly [string, ...unknown[]]>(rows: readonly T[], range: DateRange, share: (row: T) => number): SourceRow[] => {
  const { visits } = sum(range)
  return rows.map((row) => {
    const n = Math.round(visits * share(row)), rate = 0.025 + chance(row[0]) * 0.05
    return { label: row[0], visits: n, clicked: Math.round(n * rate), reached: Math.round(n * rate * 0.8), booked: Math.round(n * rate * 0.12) }
  })
}
export function sources(range: DateRange): Record<SourceTab, SourceRow[]> {
  return {
    channel: shares(CHANNELS, range, (row) => row[2]),
    referrer: shares(CHANNELS.map((row) => [row[1] || "Came directly", row[2]] as const).filter((row, i, all) => all.findIndex((other) => other[0] === row[0]) === i), range, (row) => row[1]),
    campaign: shares([["No campaign", 0.93], ["december-newsletter", 0.04], ["launch-week", 0.03]] as const, range, (row) => row[1]),
    landing: shares(PAGES, range, (row) => row[1] * 0.75),
  }
}

export function people(range: DateRange) {
  const { visitors } = sum(range)
  const rows = (list: readonly (readonly [string, number, string?])[]): PeopleRow[] => list.map(([label, share, code]) => {
    const n = Math.round(visitors * share)
    return { label, code, visitors: n, clickers: Math.round(n * (0.02 + chance(label) * 0.05)) }
  })
  const hours: HeatCell[] = []
  for (let d = 1; d <= 7; d++) for (let hour = 0; hour < 24; hour++) {
    const work = Math.exp(-((hour - 14) ** 2) / 26) * (d >= 6 ? 0.45 : 1)
    hours.push({ day: d, hour, value: Math.round((visitors / 70) * work * (0.7 + chance(`${d}h${hour}`) * 0.6)) })
  }
  return {
    countries: rows(COUNTRIES.map(([label, code, share]) => [label, share, code] as const)),
    devices: rows([["Desktop", 0.63], ["Mobile", 0.34], ["Tablet", 0.03]]),
    pages: rows(PAGES),
    hours,
  }
}

function visit(seed: string, at: number, booked = false): Visit {
  const [country, countryCode] = pick(COUNTRIES, `${seed}country`)
  const [channel, referrer] = pick(CHANNELS, `${seed}channel`)
  const first = pick(PAGES, `${seed}landing`)[0]
  const middle = pick(PAGES.slice(1, 5), `${seed}middle`)[0]
  const steps = [first, middle].filter((path, i, all) => path !== all[i - 1] && path !== "/demo")
  if (!steps.length) steps.push("/")
  const reached = booked || chance(`${seed}reach`) < 0.8
  let clock = at - 240_000
  const pages = [...steps, ...(reached ? ["/demo"] : [])].map((path, i) => ({ path, at: (clock += 20_000 + Math.round(chance(`${seed}${i}`) * 90_000)) }))
  const before = pages.filter((page) => page.path !== "/demo").at(-1)!
  return {
    sessionId: `sample-${seed}`, startedAt: pages[0].at, country, countryCode,
    device: chance(`${seed}device`) < 0.62 ? "Desktop" : "Mobile", browser: pick(["Chrome", "Safari", "Edge"], `${seed}browser`),
    channel, referrer, campaign: "", landing: pages[0].path, pages,
    click: { at: before.at + 9_000, button: pick(BUTTONS, `${seed}button`), page: before.path },
    reached, recorded: chance(`${seed}recorded`) < 0.85,
  }
}

const momentOn = (date: string, seed: string) => Date.parse(`${date}T00:00:00Z`) + Math.round((8 + chance(seed) * 11) * 3_600_000)
const newestFirst = <T extends { at: number } | { startedAt: number }>(rows: T[]) =>
  rows.sort((a, b) => ("at" in b ? b.at : b.startedAt) - ("at" in a ? a.at : a.startedAt))

function resultsIn(range: DateRange): Result[] {
  return newestFirst(daily(range).flatMap(({ date, results: count }) => Array.from({ length: count }, (_, i) => {
    const seed = `${date}-${i}`, at = momentOn(date, seed)
    const [item, price] = pick(PLANS, `${seed}plan`), guests = 1 + Math.floor(chance(`${seed}seats`) * 6)
    return {
      ref: `BP-${date.slice(2).replaceAll("-", "")}${i + 1}`, at, item, guests, value: price * guests,
      date: new Date(at + (1 + Math.floor(chance(`${seed}ahead`) * 9)) * 86_400_000).toISOString().slice(0, 10),
      visit: visit(seed, at, true),
    }
  }))).filter((result) => result.at <= Date.now())
}
export const results = (range: DateRange, compare: DateRange) => ({ current: resultsIn(range), previous: resultsIn(compare) })

const recentVisits = (range: DateRange) => newestFirst(daysOf(range).slice(-14).flatMap((date) =>
  Array.from({ length: 7 }, (_, i) => visit(`${date}~${i}`, momentOn(date, `${date}~${i}`))))).filter((v) => v.startedAt <= Date.now())

export const journeys = (range: DateRange) => recentVisits(range)
export const recordings = (range: DateRange): Recording[] => recentVisits(range).filter((v) => v.recorded).map((v) => {
  const seconds = Math.round((v.pages.at(-1)!.at - v.startedAt) / 1000) + 40
  return { sessionId: v.sessionId, startedAt: v.startedAt, seconds, activeSeconds: Math.round(seconds * 0.6), clicks: 3 + Math.floor(chance(v.sessionId) * 14), visit: v }
})
