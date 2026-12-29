/**
 * Visitors, results and recordings: read live from PostHog, only for a website
 * that connected it, and only the pages it chose. PostHog is a fake here.
 *
 *   pnpm test:visitors
 */
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { mock } from "node:test"
import countries from "i18n-iso-countries/index"
import { strFromU8, strToU8, gzipSync } from "fflate"
import { prepareTestDb } from "./test-db"
import { navigation } from "../src/app/siteConfig"
import { savePostHogCredentials } from "../src/lib/posthog/credentials"
import { forgetVisitors, loadDaily, loadRecordings, loadResults, loadSources, visitorSource, withVisits } from "../src/lib/visitors/load"
import { websitePages } from "../src/lib/visitors/pages"
import { resultsQuery, totalsQuery, visitsQuery } from "../src/lib/visitors/queries"
import { resolveVisitorFilters } from "../src/lib/visitors/range"
import { loadReplay, REPLAY_ERRORS } from "../src/lib/visitors/replay"
import { getWebsiteSetup, saveVisitorSettings } from "../src/lib/visitors/store"
import { DEFAULT_VISITOR_SETTINGS, visitorSettingsSchema, type VisitorSettings } from "../src/lib/visitors/types"
import worldMap from "../src/lib/visitors/worldMap.json"

const WS = { id: "ws_test_a", isSample: false }
const SETTINGS: VisitorSettings = {
  ...DEFAULT_VISITOR_SETTINGS, timezone: "Asia/Dubai", hosts: ["www.example.com"], hiddenCountry: "LK",
  action: { event: "book_clicked", property: "button", label: "Book" }, goalPage: "/book",
  goal: { kind: "bookings", event: "booked", itemLabel: "Tour", currency: "AED", ref: "ref", item: "tour", date: "tour_date", guests: "guests", value: "value", adminUrl: null },
}
const RANGE = { from: "2026-12-22", to: "2026-12-28" }, BEFORE = { from: "2026-12-15", to: "2026-12-21" }
const at = (iso: string) => Date.parse(iso)
const asked: string[] = []

const visit = (sid: string, code: string) => [sid, at("2026-12-28T08:00:00Z"), "Somewhere", code, "Mobile", "Safari", "Direct", "$direct", null, "/", [`${at("2026-12-28T08:00:00Z")} /`, `${at("2026-12-28T08:01:00Z")} /tours/a b`], 1, at("2026-12-28T08:01:30Z"), "Tour page", "/tours/a b", 1]
const VISIT_COLUMNS = ["sid", "started", "country", "code", "device", "browser", "channel", "referrer", "campaign", "landing", "pages", "clicks", "click_at", "button", "click_page", "reached"]

function fakePostHog() {
  mock.method(globalThis, "fetch", async (_input: string | URL, init?: RequestInit) => {
    const { name, query: { query } } = JSON.parse(String(init?.body)) as { name: string; query: { query: string } }
    asked.push(query)
    if (name === "athena_results") return Response.json({ columns: ["at", "sid", "ref", "item", "date", "guests", "value"], results: [
      // 20:30 UTC is already the next day in Dubai.
      [at("2026-12-27T20:30:00Z"), "session-a", "T-3", "Dunes", "2027-01-09", 3, 450],
      [at("2026-12-27T20:30:00Z"), "session-a", "T-3", "Dunes", "2027-01-09", 3, 450],
      [at("2026-12-26T09:00:00Z"), "session-lk", "T-2", "Dunes", "soon", 2, 300],
      [at("2026-12-20T09:00:00Z"), "", "T-1", "City", "2026-12-25", 1, 100],
    ] })
    if (name === "athena_visits") return Response.json({ columns: VISIT_COLUMNS, results: [visit("session-a", "GB"), visit("session-lk", "LK")].filter((row) => !query.includes("!= 'LK'") || row[3] !== "LK") })
    if (name === "athena_recorded") return Response.json({ columns: ["sid"], results: [["session-a"]] })
    if (name === "athena_daily") return Response.json({ columns: ["day", "visitors", "clicks", "reached"], results: [["2026-12-28", 5, 2, 1]] })
    if (name === "athena_sources") return Response.json({ columns: ["channel", "referrer", "campaign", "landing", "visits", "clicked", "reached", "booked"], results: [["Direct", "$direct", null, "/", 4, 1, 1, 1], ["Direct", "$direct", null, "/blog", 2, 0, 0, 0], ["Organic Search", "google.com", null, "/", 3, 1, 0, 0]] })
    if (name === "athena_recordings") return Response.json({ columns: ["sid", "started", "ended", "active", "clicks"], results: [["session-lk", at("2026-12-28T08:00:00Z"), at("2026-12-28T08:03:00Z"), 60000, 4], ["session-a", at("2026-12-28T08:00:00Z"), at("2026-12-28T08:02:00Z"), 30000, 2]] })
    throw new Error(`Unexpected question: ${name}`)
  })
}

async function ready() {
  const source = await visitorSource(WS)
  assert.ok(source.state === "ready")
  return source
}

async function main() {
  await prepareTestDb()
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
  let passed = 0
  const check = async (label: string, run: () => Promise<void> | void) => { await run(); console.log(`PASS  ${label}`); passed++ }
  const menu = async () => websitePages(navigation, await getWebsiteSetup(WS)).find((group) => group.id === "website")?.items.map((item) => item.name) ?? []

  await check("a page joins the menu only once the website chose it", async () => {
    assert.deepEqual(await menu(), [])
    assert.equal((await visitorSource(WS)).state, "connect")
    await savePostHogCredentials(WS.id, { region: "us", projectId: "1", apiKey: "phx_secret" })
    assert.deepEqual(await menu(), ["Visitors", "Recordings"])
    await saveVisitorSettings(WS.id, { ...SETTINGS, action: null, goal: { ...SETTINGS.goal!, kind: "orders" } })
    assert.deepEqual(await menu(), ["Visitors", "Orders", "Recordings"])
    await saveVisitorSettings(WS.id, SETTINGS)
    assert.deepEqual(await menu(), ["Visitors", "Journeys", "Bookings", "Recordings"])
    assert.equal((await getWebsiteSetup({ id: "ws_test_b", isSample: false })).connected, false)
  })

  await check("names that could change a question are refused, and values are quoted", () => {
    const bad = (patch: Partial<VisitorSettings>) => assert.equal(visitorSettingsSchema.safeParse({ ...SETTINGS, ...patch }).success, false)
    bad({ action: { event: "x'); DROP", property: null, label: "x" } })
    bad({ action: { event: "ok", property: "a) FROM events --", label: "x" } })
    bad({ goal: { ...SETTINGS.goal!, value: "properties.x" } })
    bad({ goalPage: "/book' OR 1=1" })
    bad({ hosts: ["x' OR '1'='1"] })
    bad({ timezone: "Asia/Dubai')" })
    bad({ hiddenCountry: "L'" })
    bad({ goal: { ...SETTINGS.goal!, adminUrl: "javascript:alert(1)" } })
    assert.equal(visitorSettingsSchema.safeParse(SETTINGS).success, true)
    assert.match(visitsQuery(SETTINGS, { ids: ["a'b"], since: 0 }), /IN \('a\\'b'\)/)
  })

  await check("counts leave out bots, other addresses and the hidden country, in the website's own days", () => {
    const query = totalsQuery(SETTINGS, RANGE, BEFORE)
    for (const part of ["$virt_is_bot", "IN ('', 'www.example.com')", "!= 'LK'", "toDateTime('2026-12-22 00:00:00', 'Asia/Dubai')"]) assert.ok(query.includes(part), part)
    assert.ok(!resultsQuery(SETTINGS, RANGE, BEFORE, 10).includes("$virt_is_bot"), "a website's server is not a bot")
    assert.ok(resultsQuery(SETTINGS, RANGE, BEFORE, 10).includes("coalesce(toString(properties.$host), '') IN ('', 'www.example.com')"), "a sale sent by the server without an address still counts")
    const late = new Date("2026-12-27T21:00:00Z")
    assert.equal(resolveVisitorFilters({ range: "7d" }, "Asia/Dubai", late).range.to, "2026-12-28")
    assert.equal(resolveVisitorFilters({ range: "constructor" }, "UTC", late).spanDays, 28)
  })

  fakePostHog()
  await check("results count once, land on the right day and carry their visit", async () => {
    const source = await ready()
    const { current, previous } = await loadResults(source, RANGE, BEFORE)
    assert.deepEqual([current.map((r) => r.ref), previous.map((r) => r.ref)], [["T-3", "T-2"], ["T-1"]])
    assert.equal(current[1].date, "", "a date that isn't one is left out")
    const shown = await withVisits(source, current)
    assert.deepEqual(shown.map((r) => r.ref), ["T-3"], "the hidden country's result is left out")
    assert.equal(shown[0].visit?.recorded, true)
    assert.equal(shown[0].visit?.pages[1].path, "/tours/a b")
    assert.deepEqual(Object.keys(shown[0]).sort(), ["at", "date", "guests", "item", "ref", "value", "visit"])
    const days = await loadDaily(source, RANGE, BEFORE, shown)
    assert.equal(days.length, 7)
    assert.deepEqual(days.at(-1), { date: "2026-12-28", visitors: 5, clicks: 2, reached: 1, results: 1 })
    // A result whose visit was never counted still shows.
    assert.equal((await withVisits(source, previous))[0].visit, null)
  })

  await check("sources add up per tab, and hidden visits have no recording listed", async () => {
    const source = await ready()
    const sources = await loadSources(source, RANGE)
    assert.deepEqual(sources.channel.map((r) => [r.label, r.visits]), [["Direct", 6], ["Organic Search", 3]])
    assert.deepEqual(sources.landing.map((r) => [r.label, r.visits]), [["/", 7], ["/blog", 2]])
    assert.equal(sources.referrer[0].label, "Came directly")
    assert.deepEqual((await loadRecordings(source, RANGE)).map((r) => r.sessionId), ["session-a"])
  })

  await check("answers are kept for a few minutes and dropped when settings change", async () => {
    const source = await ready()
    const before = asked.length
    await loadSources(source, RANGE)
    assert.equal(asked.length, before)
    forgetVisitors(WS.id)
    await loadSources(source, RANGE)
    assert.equal(asked.length, before + 1)
  })
  mock.restoreAll()

  await check("a recording is unpacked in order, and problems read as plain messages", async () => {
    const credentials = { region: "eu", projectId: "1", apiKey: "phx_secret" } as const
    const packed = strFromU8(gzipSync(strToU8(JSON.stringify({ node: "page" }))), true)
    mock.method(globalThis, "fetch", async (input: string | URL) => String(input).includes("start_blob_key")
      ? new Response([JSON.stringify(["w", { type: 3, timestamp: 2, data: { source: 1 } }]), "not json", JSON.stringify(["w", { type: 2, timestamp: 1, data: packed, cv: "2024-10" }])].join("\n"))
      : Response.json({ sources: [{ source: "blob_v2", blob_key: "0" }] }))
    assert.deepEqual(await loadReplay(credentials, "session-a"), [{ type: 2, timestamp: 1, data: { node: "page" } }, { type: 3, timestamp: 2, data: { source: 1 } }])
    mock.restoreAll()
    mock.method(globalThis, "fetch", async () => new Response("{}", { status: 403 }))
    await assert.rejects(loadReplay(credentials, "session-a"), { message: REPLAY_ERRORS.scope })
    mock.restoreAll()
    const { safeErrorMessage } = await import("../src/lib/security")
    for (const message of Object.values(REPLAY_ERRORS)) assert.equal(safeErrorMessage(new Error(message), "hidden"), message)
  })

  await check("the sample website fills every page without asking PostHog", async () => {
    mock.method(globalThis, "fetch", async () => { throw new Error("The sample must not ask PostHog.") })
    const source = await visitorSource({ id: "ws_sample", isSample: true })
    assert.ok(source.state === "sample")
    assert.ok((await loadResults(source, RANGE, BEFORE)).current.length > 0)
    assert.ok((await loadRecordings(source, RANGE)).length > 0)
    assert.deepEqual(await loadDaily(source, RANGE, BEFORE, []), await loadDaily(source, RANGE, BEFORE, []))
    mock.restoreAll()
  })

  await check("the world map has a circle for every country, on the country's own dots", () => {
    const { land, centres, width, height } = worldMap as unknown as { land: Record<string, number[]>; centres: Record<string, [number, number]>; width: number; height: number }
    const offMap = "AS AQ BV CK FJ HM KI MH NR NU WS GS TK TO TV UM WF".split(" ")
    assert.deepEqual(Object.keys(countries.getAlpha2Codes()).filter((code) => !centres[code] && !offMap.includes(code)), [])
    for (const [code, [x, y]] of Object.entries(centres)) {
      assert.ok(x >= 0 && x < width && y >= 0 && y < height, `${code} is on the map`)
      const runs = land[code]
      if (!runs) continue
      assert.ok(runs.some((_, i) => i % 3 === 0 && runs[i + 1] === y && x >= runs[i] && x < runs[i] + runs[i + 2]), `${code} sits on its own dots`)
    }
  })
  console.log(`\n${passed} visitor checks passed.`)
}

main().then(() => process.exit(0)).catch((error) => { mock.restoreAll(); console.error(error); process.exit(1) })
