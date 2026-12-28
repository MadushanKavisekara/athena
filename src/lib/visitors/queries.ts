import type { DateRange } from "@/lib/dates"
import { hogqlString as text } from "@/lib/posthog/api"
import type { VisitorSettings } from "./types"

/**
 * The questions asked of PostHog. Every number is added up there, so a busy
 * website costs the same as a quiet one. Names come from VisitorSettings,
 * whose schema allows only plain ones, and values are quoted.
 */

const startOf = (day: string, tz: string) => `toDateTime(${text(`${day} 00:00:00`)}, ${text(tz)})`
const within = (column: string, range: DateRange, tz: string) =>
  `(${column} >= ${startOf(range.from, tz)} AND ${column} < ${startOf(range.to, tz)} + INTERVAL 1 DAY)`

/**
 * Events from the site's own server, such as a paid order, may carry no
 * address. Page views always do, so test copies are still left out.
 */
const atHosts = (s: VisitorSettings) => `coalesce(toString(properties.$host), '') IN (${["", ...s.hosts].map(text).join(", ")})`

/** Leaves out bots, the hidden country and other copies of the site. */
function counted(s: VisitorSettings) {
  // Events a site's own server sends have no browser, which PostHog takes for a bot.
  const own = [...s.contacts.map((c) => c.event), ...(s.goal ? [s.goal.event] : [])]
  return [
    `(NOT coalesce(toBool(properties.$virt_is_bot), false)${own.length ? ` OR event IN (${own.map(text).join(", ")})` : ""})`,
    s.hosts.length ? atHosts(s) : "",
    s.hiddenCountry ? `coalesce(toString(properties.$geoip_country_code), '') != ${text(s.hiddenCountry)}` : "",
  ].filter(Boolean).join(" AND ")
}

const PAGE = "event = '$pageview'"
const PATH = "toString(properties.$pathname)"
const clicked = (s: VisitorSettings) => (s.action ? `event = ${text(s.action.event)}` : "false")
const reached = (s: VisitorSettings) => (s.goalPage ? `${PAGE} AND ${PATH} = ${text(s.goalPage)}` : "false")
const events = (s: VisitorSettings, extra: string[] = []) =>
  `event IN (${["$pageview", ...(s.action ? [s.action.event] : []), ...extra].map(text).join(", ")})`

/** One row per day of either period. */
export function dailyQuery(s: VisitorSettings, range: DateRange, compare: DateRange) {
  return `SELECT toString(toDate(toTimeZone(timestamp, ${text(s.timezone)}))) AS day,
  uniqIf(person_id, ${PAGE}) AS visitors,
  countIf(${clicked(s)}) AS clicks,
  uniqIf(person_id, ${reached(s)}) AS reached
FROM events
WHERE (${within("timestamp", range, s.timezone)} OR ${within("timestamp", compare, s.timezone)}) AND ${events(s)} AND ${counted(s)}
GROUP BY day ORDER BY day LIMIT 2000`
}

/** One row per period: "now" and "before". */
export function totalsQuery(s: VisitorSettings, range: DateRange, compare: DateRange) {
  const contacts = s.contacts.map((c, i) => `,\n  uniqIf(person_id, event = ${text(c.event)}) AS contact_${i}`).join("")
  return `SELECT if(${within("timestamp", range, s.timezone)}, 'now', 'before') AS period,
  uniqIf(person_id, ${PAGE}) AS visitors,
  countIf(${PAGE}) AS views,
  uniqIf($session_id, ${PAGE}) AS visits,
  countIf(${clicked(s)}) AS clicks,
  uniqIf(person_id, ${clicked(s)}) AS clickers,
  uniqIf(person_id, ${reached(s)}) AS reached${contacts}
FROM events
WHERE (${within("timestamp", range, s.timezone)} OR ${within("timestamp", compare, s.timezone)}) AND ${events(s, s.contacts.map((c) => c.event))} AND ${counted(s)}
GROUP BY period LIMIT 2`
}

/** Visits by where they came from. Rolled up per tab afterwards, since visits add up. */
export function sourcesQuery(s: VisitorSettings, range: DateRange) {
  const booked = s.goal ? `event = ${text(s.goal.event)}` : "false"
  return `SELECT channel, referrer, campaign, landing,
  count() AS visits, sum(clicked) AS clicked, sum(reached) AS reached, sum(booked) AS booked
FROM (
  SELECT $session_id AS sid,
    any(toString(session.$channel_type)) AS channel,
    any(toString(session.$entry_referring_domain)) AS referrer,
    any(toString(session.$entry_utm_campaign)) AS campaign,
    any(toString(session.$entry_pathname)) AS landing,
    max(${clicked(s)}) AS clicked,
    max(${reached(s)}) AS reached,
    max(${booked}) AS booked,
    countIf(${PAGE}) AS views
  FROM events
  WHERE ${within("timestamp", range, s.timezone)} AND ${events(s, s.goal ? [s.goal.event] : [])}
    AND (${s.goal ? `${booked} OR ` : ""}(${counted(s)})) AND notEmpty(toString($session_id))
  GROUP BY sid HAVING views > 0
)
GROUP BY channel, referrer, campaign, landing ORDER BY visits DESC LIMIT 5000`
}

/** Countries, devices, pages and busy hours, told apart by \`kind\`. */
export function peopleQuery(s: VisitorSettings, range: DateRange) {
  const local = `toTimeZone(timestamp, ${text(s.timezone)})`
  const group = (kind: string, label: string, code: string, limit: number) => `SELECT * FROM (
  SELECT ${text(kind)} AS kind, ${label} AS label, ${code} AS code,
    uniqIf(person_id, ${PAGE}) AS visitors, uniqIf(person_id, ${clicked(s)}) AS clickers
  FROM events
  WHERE ${within("timestamp", range, s.timezone)} AND ${events(s)} AND ${counted(s)}
  GROUP BY label ORDER BY visitors DESC LIMIT ${limit})`
  return [
    group("country", "toString(properties.$geoip_country_name)", "any(upper(toString(properties.$geoip_country_code)))", 100),
    group("device", "toString(properties.$device_type)", "''", 10),
    group("page", PATH, "''", 50),
    group("hour", `concat(toString(toDayOfWeek(${local})), '-', toString(toHour(${local})))`, "''", 168),
  ].join("\nUNION ALL\n")
}

/** Results in either period, newest first. */
export function resultsQuery(s: VisitorSettings, range: DateRange, compare: DateRange, limit: number) {
  if (!s.goal) throw new Error("Nothing counts as a result yet.")
  const b = s.goal
  // Read as written: PostHog turns a date property into a moment in its own timezone.
  const raw = (key: string | null) => (key ? `JSONExtractString(properties, ${text(key)})` : "''")
  const number = (key: string | null) => (key ? `toFloat(toString(properties.${key}))` : "0")
  return `SELECT toUnixTimestamp64Milli(timestamp) AS at,
  toString($session_id) AS sid,
  ${b.ref ? `coalesce(nullIf(toString(properties.${b.ref}), ''), toString(uuid))` : "toString(uuid)"} AS ref,
  ${raw(b.item)} AS item,
  ${raw(b.date)} AS date,
  ${number(b.guests)} AS guests,
  ${number(b.value)} AS value
FROM events
WHERE (${within("timestamp", range, s.timezone)} OR ${within("timestamp", compare, s.timezone)}) AND event = ${text(b.event)}${s.hosts.length ? ` AND ${atHosts(s)}` : ""}
ORDER BY timestamp DESC LIMIT ${limit}`
}

/** Recorded visits, newest first. */
export function recordingsQuery(s: VisitorSettings, range: DateRange, limit: number) {
  return `SELECT session_id AS sid,
  toUnixTimestamp64Milli(min(start_time)) AS started,
  toUnixTimestamp64Milli(max(end_time)) AS ended,
  sum(active_milliseconds) AS active,
  sum(click_count) AS clicks
FROM session_replay_events
WHERE ${within("start_time", range, s.timezone)} AND is_deleted = 0
GROUP BY session_id HAVING ended - started >= 3000
ORDER BY started DESC LIMIT ${limit}`
}

/** Which of these visits have a recording. */
export function recordedQuery(ids: string[]) {
  return `SELECT DISTINCT session_id AS sid FROM session_replay_events WHERE session_id IN (${ids.map(text).join(", ")}) AND is_deleted = 0 LIMIT ${ids.length}`
}

/** The story of each visit: either these ones, or the latest where someone clicked. */
export function visitsQuery(s: VisitorSettings, which: { ids: string[]; since: number } | { range: DateRange; limit: number }) {
  const byId = "ids" in which
  const button = s.action?.property ? `toString(properties.${s.action.property})` : "''"
  return `SELECT toString($session_id) AS sid,
  toUnixTimestamp64Milli(min(timestamp)) AS started,
  any(toString(properties.$geoip_country_name)) AS country,
  any(upper(toString(properties.$geoip_country_code))) AS code,
  any(toString(properties.$device_type)) AS device,
  any(toString(properties.$browser)) AS browser,
  any(toString(session.$channel_type)) AS channel,
  any(toString(session.$entry_referring_domain)) AS referrer,
  any(toString(session.$entry_utm_campaign)) AS campaign,
  any(toString(session.$entry_pathname)) AS landing,
  arraySlice(arraySort(groupArrayIf(concat(toString(toUnixTimestamp64Milli(timestamp)), ' ', ${PATH}), ${PAGE})), 1, 60) AS pages,
  countIf(${clicked(s)}) AS clicks,
  toUnixTimestamp64Milli(minIf(timestamp, ${clicked(s)})) AS click_at,
  argMinIf(${button}, timestamp, ${clicked(s)}) AS button,
  argMinIf(${PATH}, timestamp, ${clicked(s)}) AS click_page,
  max(${reached(s)}) AS reached
FROM events
WHERE ${byId ? `$session_id IN (${which.ids.map(text).join(", ")}) AND timestamp >= toDateTime(${Math.floor(which.since / 1000)})` : within("timestamp", which.range, s.timezone)}
  AND ${events(s)} AND ${counted(s)} AND notEmpty(toString($session_id))
GROUP BY sid${byId ? "" : " HAVING clicks > 0"}
ORDER BY ${byId ? "started" : "click_at"} DESC LIMIT ${byId ? which.ids.length : which.limit}`
}

/** Events the site sends, for the setup form, with the properties of each. */
export const eventNamesQuery = `SELECT event, count() AS times FROM events
WHERE timestamp >= now() - INTERVAL 90 DAY AND (event = '$pageview' OR NOT startsWith(event, '$'))
GROUP BY event ORDER BY times DESC LIMIT 60`
/** Recent events with their properties, to offer the property names. */
export const eventPropertiesQuery = `SELECT event, properties FROM events
WHERE timestamp >= now() - INTERVAL 90 DAY AND NOT startsWith(event, '$')
ORDER BY timestamp DESC LIMIT 300`
