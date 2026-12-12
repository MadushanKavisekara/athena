/**
 * The morning schedule: keyword positions filled from Search Console, the
 * weekly audit and index check coming due, and the notification bell.
 *
 *   pnpm test:automation
 */
import assert from "node:assert/strict"
import { and, eq } from "drizzle-orm"
import { subDays, subHours } from "date-fns"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import {
  auditRuns,
  connections,
  googleCredentials,
  indexRuns,
  keywordRankings,
  appUsers,
  keywords,
  notifications,
  workspaces,
} from "../src/db/schema"
import { fillRankingsFromSearchConsole, upsertManualKeywordPosition } from "../src/db/keywordPositions"
import { setSearchConsoleStandIn } from "../src/lib/searchDetail"
import { fakeSearchConsole, type FakeSearchRow } from "../src/lib/searchStandIn"
import { getNotifications, notify, resolveNotification } from "../src/db/notifications"
import { findDueJobs } from "../src/lib/jobs/schedule"
import { dueSources, syncSources } from "../src/lib/sync/syncAll"
import { runSourceSync } from "../src/lib/sync/runSync"

const OWNER = "fixture@example.com"
let passed = 0

async function check(label: string, run: () => Promise<void>) {
  await run()
  console.log(`PASS  ${label}`)
  passed++
}

async function rankings(keywordId: string) {
  const rows = await db.select().from(keywordRankings).where(eq(keywordRankings.keywordId, keywordId))
  return new Map(rows.map((r) => [r.date, r]))
}

async function main() {
  await prepareTestDb()
  const ws = "ws_test_a"

  await db.insert(keywords).values([
    { id: "kw_a", workspaceId: ws, keyword: "Design Subscription", isTarget: true },
    { id: "kw_b", workspaceId: ws, keyword: "logo design" },
  ])
  // What Search Console answers, instead of asking Google.
  const day = (date: string, query: string, position: number): FakeSearchRow => ({ date, query, impressions: 10, clicks: 1, position })
  const searches: FakeSearchRow[] = [
    day("2026-09-01", "design subscription", 8.4),
    day("2026-09-02", "design subscription", 7.9),
    day("2026-09-03", "design subscription", 7.1),
    day("2026-09-01", "logo design", 22),
    day("2026-09-01", "unrelated search", 3),
  ]
  setSearchConsoleStandIn(() => fakeSearchConsole(searches))

  await check("positions fill in from Search Console for the exact search term, ignoring case", async () => {
    await fillRankingsFromSearchConsole(ws)
    const a = await rankings("kw_a")
    assert.equal(a.size, 3)
    assert.equal(a.get("2026-09-02")?.position, 7.9)
    assert.equal(a.get("2026-09-02")?.source, "gsc")
    assert.equal(a.get("2026-09-01")?.position, 8.4)
    assert.equal((await rankings("kw_b")).get("2026-09-01")?.position, 22)
  })

  await check("hand-entered and imported positions are never replaced", async () => {
    await upsertManualKeywordPosition({ keywordId: "kw_a", date: "2026-09-02", position: 4 })
    await db.update(keywordRankings).set({ position: 5, source: "csv" })
      .where(and(eq(keywordRankings.keywordId, "kw_a"), eq(keywordRankings.date, "2026-09-03")))
    await fillRankingsFromSearchConsole(ws, { from: "2026-09-01", to: "2026-09-03" })
    const a = await rankings("kw_a")
    assert.equal(a.get("2026-09-02")?.position, 4)
    assert.equal(a.get("2026-09-02")?.source, "manual")
    assert.equal(a.get("2026-09-03")?.position, 5)
    assert.equal(a.get("2026-09-03")?.source, "csv")
    assert.equal(a.get("2026-09-01")?.source, "gsc")
  })

  await check("a revised day from Google replaces the earlier automatic position", async () => {
    searches[0] = day("2026-09-01", "design subscription", 6.5)
    await fillRankingsFromSearchConsole(ws, { from: "2026-09-01", to: "2026-09-01" })
    assert.equal((await rankings("kw_a")).get("2026-09-01")?.position, 6.5)
  })

  await check("a renamed keyword drops positions for its old search term", async () => {
    await db.update(keywords).set({ keyword: "brand identity" }).where(eq(keywords.id, "kw_b"))
    await fillRankingsFromSearchConsole(ws, { keywordIds: ["kw_b"] })
    assert.equal((await rankings("kw_b")).size, 0)
  })

  await check("a notice on the same unread topic is updated, not repeated", async () => {
    await notify({ workspaceId: ws, level: "error", title: "Search Console didn't update", body: "First", topic: "sync:ws_test_a:gsc" })
    await notify({ workspaceId: ws, level: "error", title: "Search Console didn't update", body: "Second", topic: "sync:ws_test_a:gsc" })
    const list = await getNotifications(OWNER)
    assert.equal(list.length, 1)
    assert.equal(list[0].body, "Second")
    assert.equal(list[0].workspaceName, "Test A")
  })

  await check("a source working again clears its unread failure notice", async () => {
    await resolveNotification(OWNER, "sync:ws_test_a:gsc")
    const [notice] = await getNotifications(OWNER)
    assert.ok(notice.readAt)
    await notify({ workspaceId: ws, level: "error", title: "Search Console didn't update", topic: "sync:ws_test_a:gsc" })
    assert.equal((await getNotifications(OWNER)).length, 2, "a new failure after reading is a new notice")
  })

  await check("a failed update leaves a notice in the owner's bell", async () => {
    await db.delete(notifications)
    const outcomes = await syncSources([{
      workspaceId: "ws_test_b", ownerEmail: OWNER, workspaceName: "Test B", provider: "ga4", status: "connected",
      bingSiteUrl: null, gscProperty: null, ga4PropertyId: "123", hasGoogle: "ws_test_b",
    }])
    assert.ok(outcomes[0].error)
    const [notice] = await getNotifications(OWNER)
    assert.equal(notice.title, "Google Analytics didn't update")
    assert.equal(notice.level, "error")
    assert.equal(notice.href, "/settings/integrations")
  })

  const now = new Date()
  const jobsFor = async (id: string) => (await findDueJobs(now)).filter((j) => j.workspaceId === id).map((j) => j.job)

  await check("a site never audited gets its weekly audit; no index check without Google", async () => {
    assert.deepEqual(await jobsFor("ws_test_b"), ["audit"])
  })

  await check("with Search Console connected, the daily update and index check are due too", async () => {
    await db.update(workspaces).set({ gscProperty: "sc-domain:example.org" }).where(eq(workspaces.id, "ws_test_b"))
    await db.insert(googleCredentials).values({ workspaceId: "ws_test_b", encryptedTokens: "x", scopes: [] })
    await db.insert(connections).values({ id: "conn_b", workspaceId: "ws_test_b", provider: "gsc", status: "connected" })
    assert.deepEqual(await jobsFor("ws_test_b"), ["sync", "audit", "index"])
  })

  await check("an audit from four days ago isn't due; one from eight days ago is", async () => {
    await db.insert(auditRuns).values({ id: "audit_old", workspaceId: "ws_test_b", status: "done", startedAt: subDays(now, 4) })
    assert.ok(!(await jobsFor("ws_test_b")).includes("audit"))
    await db.update(auditRuns).set({ startedAt: subDays(now, 8) }).where(eq(auditRuns.id, "audit_old"))
    assert.ok((await jobsFor("ws_test_b")).includes("audit"))
  })

  await check("imported audits don't count as the weekly run", async () => {
    await db.insert(auditRuns).values({ id: "audit_import", workspaceId: "ws_test_b", status: "done", origin: "import", startedAt: subDays(now, 1) })
    assert.ok((await jobsFor("ws_test_b")).includes("audit"))
  })

  await check("a failed weekly run waits until the next morning to try again", async () => {
    await db.insert(indexRuns).values({ id: "index_failed", workspaceId: "ws_test_b", status: "error", startedAt: subHours(now, 3) })
    assert.ok(!(await jobsFor("ws_test_b")).includes("index"))
    await db.update(indexRuns).set({ startedAt: subHours(now, 23) }).where(eq(indexRuns.id, "index_failed"))
    assert.ok((await jobsFor("ws_test_b")).includes("index"))
  })

  await check("a check still running isn't started twice; one stuck for a day is tried again", async () => {
    await db.delete(indexRuns)
    await db.insert(indexRuns).values({ id: "index_running", workspaceId: "ws_test_b", status: "running", startedAt: subHours(now, 1) })
    assert.ok(!(await jobsFor("ws_test_b")).includes("index"))
    await db.update(indexRuns).set({ startedAt: subHours(now, 23) }).where(eq(indexRuns.id, "index_running"))
    assert.ok((await jobsFor("ws_test_b")).includes("index"))
  })

  await check("turning off Audits or Indexing in the sidebar pauses its weekly run, not the daily update", async () => {
    await db.update(workspaces).set({ hiddenPages: ["/audits", "/indexing"] }).where(eq(workspaces.id, "ws_test_b"))
    assert.deepEqual(await jobsFor("ws_test_b"), ["sync"])
    await db.update(workspaces).set({ hiddenPages: ["/indexing"] }).where(eq(workspaces.id, "ws_test_b"))
    assert.deepEqual(await jobsFor("ws_test_b"), ["sync", "audit"])
    await db.update(workspaces).set({ hiddenPages: [] }).where(eq(workspaces.id, "ws_test_b"))
    assert.deepEqual(await jobsFor("ws_test_b"), ["sync", "audit", "index"])
  })

  await check("an owner away for over 45 days keeps the daily update but pauses weekly jobs", async () => {
    const [site] = await db.select({ owner: workspaces.ownerEmail }).from(workspaces).where(eq(workspaces.id, "ws_test_b"))
    await db.update(appUsers).set({ lastSignInAt: subDays(now, 60) }).where(eq(appUsers.email, site.owner))
    assert.deepEqual(await jobsFor("ws_test_b"), ["sync"])
    await db.update(appUsers).set({ lastSignInAt: subDays(now, 10) }).where(eq(appUsers.email, site.owner))
    assert.deepEqual(await jobsFor("ws_test_b"), ["sync", "audit", "index"])
  })

  await check("a source skipped during setup gets no automatic index check", async () => {
    await db.delete(indexRuns)
    await db.update(connections).set({ status: "skipped" }).where(eq(connections.id, "conn_b"))
    assert.deepEqual(await jobsFor("ws_test_b"), ["audit"])
  })

  await check("a sample site gets no update, audit or index check, and can't be updated by hand", async () => {
    await db.update(connections).set({ status: "connected" }).where(eq(connections.id, "conn_b"))
    await db.update(workspaces).set({ isSample: true }).where(eq(workspaces.id, "ws_test_b"))
    assert.deepEqual(await jobsFor("ws_test_b"), [])
    assert.deepEqual(await dueSources("ws_test_b"), [])
    await assert.rejects(runSourceSync("ws_test_b", "gsc"), /sample website/)
    await db.update(workspaces).set({ isSample: false }).where(eq(workspaces.id, "ws_test_b"))
  })

  console.log(`\n${passed} passed`)
  process.exit(0)
}

main().catch((error) => {
  console.error("FAIL ", error instanceof Error ? error.message : error)
  process.exit(1)
})
