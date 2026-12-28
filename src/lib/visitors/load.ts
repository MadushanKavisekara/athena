import "@tanstack/react-start/server-only"
import type { DateRange } from "@/lib/dates"
import { runHogQL, type PostHogCredentials } from "@/lib/posthog/api"
import { getPostHogCredentials } from "@/lib/posthog/credentials"
import { cached, invalidateTag } from "@/server/cache"
import type { Workspace } from "@/db/schema"
import { resultsQuery, dailyQuery, peopleQuery, recordedQuery, recordingsQuery, sourcesQuery, totalsQuery, visitsQuery } from "./queries"
import { daysOf } from "./range"
import * as sample from "./sample"
import { getVisitorSettings } from "./store"
import {
  DEFAULT_VISITOR_SETTINGS,
  type Result, type DayPoint, type HeatCell, type PeopleRow, type Recording, type SourceRow, type SourceTab, type Totals, type Visit, type VisitorSettings,
} from "./types"

/** The most results, visits or recordings one page lists. */
export const LIST_LIMIT = 200
const RESULT_LIMIT = 5000
/** How many results get the visit behind them looked up. */
const RESULT_VISITS = 1000

type Row = Record<string, unknown>
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v))
const num = (v: unknown) => Number(v) || 0

export type VisitorSource =
  | { state: "ready"; settings: VisitorSettings; ask: (name: string, query: string) => Promise<Row[]> }
  | { state: "sample"; settings: VisitorSettings }
  | { state: "connect" }

/** Where a website's visits come from. Callers pass a workspace the person may open. */
export async function visitorSource(workspace: Pick<Workspace, "id" | "isSample">): Promise<VisitorSource> {
  if (workspace.isSample) return { state: "sample", settings: sample.SAMPLE_SETTINGS }
  const [credentials, settings] = await Promise.all([getPostHogCredentials(workspace.id), getVisitorSettings(workspace.id)])
  if (!credentials) return { state: "connect" }
  return {
    state: "ready",
    settings: settings ?? DEFAULT_VISITOR_SETTINGS,
    ask: (name, query) => ask(workspace.id, credentials, name, query),
  }
}

const tagFor = (workspaceId: string) => `visitors:${workspaceId}`
/** Forget answers after the connection or the settings change. */
export const forgetVisitors = (workspaceId: string) => invalidateTag(tagFor(workspaceId))

/**
 * PostHog takes a second or two to answer, so an answer is kept for five
 * minutes. The key includes the project, never the API key.
 */
function ask(workspaceId: string, credentials: PostHogCredentials, name: string, query: string) {
  return cached(
    (_region: string, _project: string, sql: string) => runHogQL(credentials, sql, `athena_${name}`),
    ["visitors", workspaceId],
    { revalidate: 300, tags: [tagFor(workspaceId)] },
  )(credentials.region, credentials.projectId, query)
}

type Ready = Exclude<VisitorSource, { state: "connect" }>

const NO_TOTALS: Totals = { visitors: 0, views: 0, visits: 0, clicks: 0, clickers: 0, reached: 0, contacts: [] }

function toTotals(row: Row | undefined, contacts: number): Totals {
  if (!row) return { ...NO_TOTALS, contacts: Array(contacts).fill(0) }
  return {
    visitors: num(row.visitors), views: num(row.views), visits: num(row.visits),
    clicks: num(row.clicks), clickers: num(row.clickers), reached: num(row.reached),
    contacts: Array.from({ length: contacts }, (_, i) => num(row[`contact_${i}`])),
  }
}

export async function loadTotals(source: Ready, range: DateRange, compare: DateRange) {
  if (source.state === "sample") return sample.totals(range, compare)
  const rows = await source.ask("totals", totalsQuery(source.settings, range, compare))
  const of = (period: string) => toTotals(rows.find((row) => row.period === period), source.settings.contacts.length)
  return { current: of("now"), previous: of("before") }
}

const dayIn = (at: number, timezone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(at)

/** Every day of the range, with quiet days as zero. */
export async function loadDaily(source: Ready, range: DateRange, compare: DateRange, results: Result[]): Promise<DayPoint[]> {
  if (source.state === "sample") return sample.daily(range)
  const rows = await source.ask("daily", dailyQuery(source.settings, range, compare))
  const byDay = new Map(rows.map((row) => [str(row.day).slice(0, 10), row]))
  const booked = new Map<string, number>()
  for (const b of results) {
    const day = dayIn(b.at, source.settings.timezone)
    booked.set(day, (booked.get(day) ?? 0) + 1)
  }
  return daysOf(range).map((date) => {
    const row = byDay.get(date)
    return { date, visitors: num(row?.visitors), clicks: num(row?.clicks), reached: num(row?.reached), results: booked.get(date) ?? 0 }
  })
}

const TABS: SourceTab[] = ["channel", "referrer", "campaign", "landing"]
const NONE: Record<SourceTab, string> = { channel: "Unknown", referrer: "Came directly", campaign: "No campaign", landing: "Unknown" }

export async function loadSources(source: Ready, range: DateRange): Promise<Record<SourceTab, SourceRow[]>> {
  if (source.state === "sample") return sample.sources(range)
  const rows = await source.ask("sources", sourcesQuery(source.settings, range))
  return Object.fromEntries(TABS.map((tab) => {
    const groups = new Map<string, SourceRow>()
    for (const row of rows) {
      const raw = str(row[tab])
      const label = !raw || raw === "$direct" ? NONE[tab] : raw
      const group = groups.get(label) ?? { label, visits: 0, clicked: 0, reached: 0, booked: 0 }
      group.visits += num(row.visits)
      group.clicked += num(row.clicked)
      group.reached += num(row.reached)
      group.booked += num(row.booked)
      groups.set(label, group)
    }
    return [tab, [...groups.values()].sort((a, b) => b.visits - a.visits).slice(0, 50)]
  })) as Record<SourceTab, SourceRow[]>
}

export type People = { countries: PeopleRow[]; devices: PeopleRow[]; pages: PeopleRow[]; hours: HeatCell[] }

export async function loadPeople(source: Ready, range: DateRange): Promise<People> {
  if (source.state === "sample") return sample.people(range)
  const rows = await source.ask("people", peopleQuery(source.settings, range))
  const of = (kind: string): PeopleRow[] => rows
    .filter((row) => row.kind === kind && num(row.visitors) > 0)
    .map((row) => ({ label: str(row.label) || "Unknown", code: str(row.code) || undefined, visitors: num(row.visitors), clickers: num(row.clickers) }))
    .sort((a, b) => b.visitors - a.visitors)
  return {
    countries: of("country"), devices: of("device"), pages: of("page"),
    hours: of("hour").map(({ label, visitors }) => {
      const [day, hour] = label.split("-").map(Number)
      return { day, hour, value: visitors }
    }),
  }
}

function toVisit(row: Row): Visit {
  const pages = (Array.isArray(row.pages) ? row.pages : []).map((entry) => {
    const value = String(entry)
    const split = value.indexOf(" ")
    return { at: Number(value.slice(0, split)), path: value.slice(split + 1) }
  })
  return {
    sessionId: str(row.sid), startedAt: num(row.started),
    country: str(row.country), countryCode: str(row.code), device: str(row.device), browser: str(row.browser),
    channel: str(row.channel), referrer: str(row.referrer) === "$direct" ? "" : str(row.referrer), campaign: str(row.campaign), landing: str(row.landing),
    pages,
    click: num(row.clicks) ? { at: num(row.click_at), button: str(row.button), page: str(row.click_page) } : null,
    reached: Boolean(num(row.reached)),
    recorded: false,
  }
}

const DAY = 86_400_000

async function visitsById(source: Extract<Ready, { state: "ready" }>, ids: string[], since: number) {
  const unique = [...new Set(ids.filter((id) => /^[\w-]{8,64}$/.test(id)))]
  if (!unique.length) return new Map<string, Visit>()
  // Rounded to the day, so the same list asks the same question again.
  const from = Math.floor((since - DAY) / DAY) * DAY
  const rows = await source.ask("visits", visitsQuery(source.settings, { ids: unique, since: from }))
  return new Map(rows.map((row) => [str(row.sid), toVisit(row)]))
}

async function markRecorded(source: Extract<Ready, { state: "ready" }>, visits: Visit[]) {
  if (!visits.length) return
  const rows = await source.ask("recorded", recordedQuery(visits.map((v) => v.sessionId)))
  const ids = new Set(rows.map((row) => str(row.sid)))
  for (const visit of visits) visit.recorded = ids.has(visit.sessionId)
}

/** Results in either period, newest first, without their visits. */
export async function loadResults(source: Ready, range: DateRange, compare: DateRange): Promise<{ current: Result[]; previous: Result[] }> {
  if (source.state === "sample") return sample.results(range, compare)
  if (!source.settings.goal) return { current: [], previous: [] }
  const rows = await source.ask("results", resultsQuery(source.settings, range, compare, RESULT_LIMIT))
  const seen = new Set<string>()
  const current: Result[] = [], previous: Result[] = []
  for (const row of rows) {
    const result: Result & { sid?: string } = {
      ref: str(row.ref), at: num(row.at), item: str(row.item),
      date: /^\d{4}-\d{2}-\d{2}/.test(str(row.date)) ? str(row.date).slice(0, 10) : "",
      guests: num(row.guests), value: num(row.value), visit: null, sid: str(row.sid),
    }
    // Sent twice (a retry) still counts once.
    if (seen.has(result.ref)) continue
    seen.add(result.ref)
    const day = dayIn(result.at, source.settings.timezone)
    ;(day >= range.from && day <= range.to ? current : previous).push(result)
  }
  return { current, previous }
}

/** Adds the visit behind each result, and leaves out the hidden country's. */
export async function withVisits(source: Ready, results: Result[]): Promise<Result[]> {
  if (source.state === "sample" || !results.length) return results
  const sidOf = (b: Result) => (b as Result & { sid?: string }).sid ?? ""
  const recent = results.slice(0, RESULT_VISITS)
  const since = recent.at(-1)!.at
  const everyCountry = { ...source, settings: { ...source.settings, hiddenCountry: null } }
  const visits = await visitsById(everyCountry, recent.map(sidOf), since)
  await markRecorded(source, [...visits.values()])
  return results.flatMap((result) => {
    const visit = visits.get(sidOf(result)) ?? null
    if (visit && source.settings.hiddenCountry && visit.countryCode === source.settings.hiddenCountry) return []
    const { ref, at, item, date, guests, value } = result
    return [{ ref, at, item, date, guests, value, visit }]
  })
}

/** The latest visits where someone pressed the button. */
export async function loadJourneys(source: Ready, range: DateRange): Promise<Visit[]> {
  if (source.state === "sample") return sample.journeys(range)
  if (!source.settings.action) return []
  const rows = await source.ask("journeys", visitsQuery(source.settings, { range, limit: LIST_LIMIT }))
  const visits = rows.map(toVisit)
  await markRecorded(source, visits)
  return visits
}

/** Recorded visits, newest first. Ones left out of the counts are left out here too. */
export async function loadRecordings(source: Ready, range: DateRange): Promise<Recording[]> {
  if (source.state === "sample") return sample.recordings(range)
  const rows = await source.ask("recordings", recordingsQuery(source.settings, range, LIST_LIMIT))
  if (!rows.length) return []
  const visits = await visitsById(source, rows.map((row) => str(row.sid)), num(rows.at(-1)!.started))
  return rows.flatMap((row) => {
    const visit = visits.get(str(row.sid))
    if (!visit) return []
    return [{
      sessionId: visit.sessionId, startedAt: num(row.started),
      seconds: Math.round((num(row.ended) - num(row.started)) / 1000),
      activeSeconds: Math.round(num(row.active) / 1000),
      clicks: num(row.clicks), visit: { ...visit, recorded: true },
    }]
  })
}
