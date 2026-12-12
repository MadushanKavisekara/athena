/**
 * The PostHog connection: the morning update reads visits from search and AI
 * assistants, writes them below Google Analytics, and keeps the key private.
 * PostHog itself is replaced by a fake that answers like its query API.
 *
 *   pnpm test:posthog
 */
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { mock } from "node:test"
import { and, eq } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import { aiReferralDaily, connections, metricDaily, settings, workspaces } from "../src/db/schema"
import { getPostHogSummary, savePostHogCredentials } from "../src/lib/posthog/credentials"
import { upsertFacts } from "../src/db/facts"
import { dueSources } from "../src/lib/sync/syncAll"
import { runSourceSync } from "../src/lib/sync/runSync"
import { POSTHOG_ERRORS, runHogQL } from "../src/lib/posthog/api"

const WS = "ws_test_a"
const queries: { url: string; auth: string; sql: string }[] = []

function fakePostHog(status = 200) {
  mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { query: { query: string } }
    const sql = body.query.query
    queries.push({ url: String(input), auth: String((init?.headers as Record<string, string>).Authorization), sql })
    if (status !== 200) return new Response("{}", { status })
    // Answer only for the days asked, as PostHog would.
    const [from, to] = [...sql.matchAll(/toDate\('(\d{4}-\d{2}-\d{2})'\)/g)].map((m) => m[1])
    const inRange = (row: unknown[]) => String(row[0]) >= from && String(row[0]) <= to
    if (sql.includes("Organic Search")) {
      return Response.json({ columns: ["day", "sessions"], results: [["2026-11-02", 40], ["2026-11-03", 55]].filter(inRange) })
    }
    if (sql.includes("$entry_referring_domain IN")) {
      return Response.json({
        columns: ["day", "domain", "path", "sessions", "engaged"],
        results: [
          ["2026-11-02", "chatgpt.com", "/blog/a", 6, 4],
          ["2026-11-02", "www.perplexity.ai", "/blog/a", 3, 1],
          ["2026-11-03", "chat.openai.com", "/pricing", 2, 2],
          ["2026-11-03", "news.example.com", "/", 9, 9],
        ].filter(inRange),
      })
    }
    return Response.json({ columns: ["1"], results: [[1]] })
  })
}

async function metric(date: string, key: string) {
  const [row] = await db.select().from(metricDaily).where(and(eq(metricDaily.workspaceId, WS), eq(metricDaily.date, date), eq(metricDaily.metricKey, key)))
  return row
}

async function main() {
  await prepareTestDb()
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
  let passed = 0
  const check = async (label: string, run: () => Promise<void>) => { await run(); console.log(`PASS  ${label}`); passed++ }

  await savePostHogCredentials(WS, { region: "eu", projectId: "4242", apiKey: "phx_secret_test" })
  await db.insert(connections).values({ id: "conn_ph", workspaceId: WS, provider: "posthog", status: "configured", config: { region: "eu", projectId: "4242" } })

  await check("the stored key is encrypted and the summary never includes it", async () => {
    const [row] = await db.select().from(settings).where(eq(settings.key, `posthog:${WS}`))
    assert(typeof row.value === "string" && !row.value.includes("phx_secret_test"))
    const summary = await getPostHogSummary(WS)
    assert.deepEqual(summary, { connected: true, region: "eu", projectId: "4242" })
    assert(!JSON.stringify(summary).includes("phx_secret"))
  })

  await check("a connected PostHog project is included in the morning update", async () => {
    const due = await dueSources(WS)
    assert(due.some((row) => row.provider === "posthog"))
  })

  fakePostHog()
  await check("the first sync reads 16 months in parts from the EU host with the key", async () => {
    const result = await runSourceSync(WS, "posthog")
    assert(result.written > 0)
    assert(queries.every((q) => q.url === "https://eu.posthog.com/api/projects/4242/query/"))
    assert(queries.every((q) => q.auth === "Bearer phx_secret_test"))
    const organicQueries = queries.filter((q) => q.sql.includes("Organic Search"))
    assert(organicQueries.length >= 5, `expected the range in parts, got ${organicQueries.length}`)
  })

  await check("path rules are left out, so Bing searches never count as Copilot", async () => {
    const ai = queries.find((q) => q.sql.includes("$entry_referring_domain IN"))!
    assert(ai.sql.includes("'chatgpt.com'") && ai.sql.includes("'www.chatgpt.com'"))
    assert(!ai.sql.includes("'bing.com'"))
  })

  await check("visits from search and AI assistants land as PostHog figures", async () => {
    assert.equal((await metric("2026-11-02", "sessions"))?.value, 40)
    assert.equal((await metric("2026-11-02", "sessions"))?.source, "posthog")
    assert.equal((await metric("2026-11-02", "ai_sessions"))?.value, 9)
    assert.equal((await metric("2026-11-02", "ai_engaged_sessions"))?.value, 5)
    assert.equal((await metric("2026-11-03", "ai_sessions"))?.value, 2)
    assert.equal((await metric("2026-11-04", "sessions"))?.value, 0)
  })

  await check("assistants and landing pages are recorded, unknown referrers skipped", async () => {
    const rows = await db.select().from(aiReferralDaily).where(eq(aiReferralDaily.workspaceId, WS))
    const chatgpt = rows.filter((r) => r.aiSource === "chatgpt")
    assert.equal(chatgpt.reduce((sum, r) => sum + Number(r.sessions), 0), 8)
    assert(rows.some((r) => r.aiSource === "perplexity" && r.landingPage === "/blog/a"))
    assert(rows.every((r) => r.source === "posthog"))
  })

  await check("Google Analytics figures outrank PostHog's", async () => {
    await upsertFacts([{ workspaceId: WS, channelId: "organic_search", date: "2026-11-02", metricKey: "sessions", value: 70, source: "ga4" }])
    await db.update(workspaces).set({ ga4PropertyId: "123" }).where(eq(workspaces.id, WS))
    await db.insert(connections).values({ id: "conn_ga", workspaceId: WS, provider: "ga4", status: "connected" })
    await db.update(connections).set({ lastSyncedAt: null }).where(eq(connections.id, "conn_ph"))
    const before = await db.select().from(aiReferralDaily).where(eq(aiReferralDaily.workspaceId, WS))
    await runSourceSync(WS, "posthog")
    assert.equal((await metric("2026-11-02", "sessions"))?.value, 70)
    assert.equal((await metric("2026-11-02", "sessions"))?.source, "ga4")
    const after = await db.select().from(aiReferralDaily).where(eq(aiReferralDaily.workspaceId, WS))
    assert.equal(after.length, before.length, "PostHog leaves GA4's assistant breakdown alone")
  })

  mock.restoreAll()
  await check("PostHog's refusals become plain messages", async () => {
    for (const [status, message] of [[401, POSTHOG_ERRORS.key], [403, POSTHOG_ERRORS.scope], [404, POSTHOG_ERRORS.project], [429, POSTHOG_ERRORS.busy]] as const) {
      fakePostHog(status)
      await assert.rejects(runHogQL({ region: "us", projectId: "1", apiKey: "x" }, "SELECT 1"), { message })
      mock.restoreAll()
    }
  })

  await check("a failed update is recorded with a readable reason", async () => {
    fakePostHog(401)
    await assert.rejects(runSourceSync(WS, "posthog"), { message: POSTHOG_ERRORS.key })
    const [row] = await db.select().from(connections).where(eq(connections.id, "conn_ph"))
    assert.equal(row.status, "error")
    assert.equal(row.lastError, POSTHOG_ERRORS.key)
    mock.restoreAll()
  })

  console.log(`\n${passed} PostHog checks passed.`)
}

main().then(() => process.exit(0)).catch((error) => {
  mock.restoreAll()
  console.error(error)
  process.exit(1)
})
