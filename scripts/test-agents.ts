/**
 * AI agents: signing in, what their keys can reach, and what ends them. Goes
 * through the real request gate with the official MCP client, so it covers
 * what Claude and other apps do when they connect.
 */
import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import module from "node:module"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { eq } from "drizzle-orm"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { subDays } from "date-fns"
import { db, dbReady } from "../src/db"
import { bootstrapInstance } from "../src/db/bootstrap"
import * as schema from "../src/db/schema"
import { latestCompleteDate, toISO } from "../src/lib/dates"
import { requestStorage } from "../src/server/context"

if (process.env.DATABASE !== "memory") throw new Error("Agent tests require the in-memory database.")
process.env.SESSION_SECRET = randomBytes(32).toString("base64")
process.env.OAUTH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64")
process.env.APP_URL = "http://localhost:3000"
delete process.env.DEV_AUTH_EMAIL

const jar = new Map<string, string>()
Object.assign(globalThis, { __athenaSecurityCookies: jar })
type Next = (specifier: string, context: object) => { url: string; shortCircuit?: boolean }
const hooks = (module as unknown as { registerHooks: (hooks: { resolve: (s: string, c: object, n: Next) => ReturnType<Next> }) => { deregister: () => void } }).registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/server/request") return { url: pathToFileURL(resolve("scripts/security-fixtures/request.mjs")).href, shortCircuit: true }
    return next(specifier, context)
  },
})

const ORIGIN = "http://localhost:3000"
const OWNER = "owner@example.com", VIEWER = "viewer@example.com"
const REDIRECT = "http://localhost:4455/callback"

let checks = 0
async function check(label: string, run: () => unknown | Promise<unknown>) {
  await run()
  checks++
  console.log(`PASS  ${label}`)
}

async function main() {
  // Loaded after the stand-in for the app's request is in place.
  const { upsertFacts } = await import("../src/db/facts")
  const { setSearchConsoleStandIn } = await import("../src/lib/searchDetail")
  await dbReady
  await bootstrapInstance(OWNER)
  await db.insert(schema.appUsers).values({ email: VIEWER, role: "member" })
  await db.insert(schema.workspaces).values([
    { id: "ws_a", ownerEmail: OWNER, name: "Alpha", slug: "alpha", domain: "alpha.example", gscProperty: "sc-domain:alpha.example", shareToken: "secret-share", indexNowKey: "secret-key" },
    { id: "ws_b", ownerEmail: OWNER, name: "Beta", slug: "beta", domain: "beta.example", hiddenPages: ["/content"] },
    { id: "ws_old", ownerEmail: OWNER, name: "Old", slug: "old", domain: "old.example", archivedAt: new Date() },
  ])
  await db.insert(schema.workspaceMembers).values({ workspaceId: "ws_a", email: VIEWER, level: "view", pages: ["/keywords", "/"] })
  const last = latestCompleteDate()
  await upsertFacts(Array.from({ length: 56 }, (_, i) => {
    const date = toISO(subDays(last, i)), recent = i < 28
    return Object.entries({ clicks: recent ? 20 : 10, impressions: recent ? 100 : 200, position: recent ? 5 : 8 })
      .map(([metricKey, value]) => ({ workspaceId: "ws_a", channelId: "organic_search", date, metricKey, value, source: "gsc" as const }))
  }).flat())
  await db.insert(schema.keywords).values({ id: "kw_1", workspaceId: "ws_a", keyword: "alpha shoes", isTarget: true, priority: "high" })
  await db.insert(schema.contentItems).values({ id: "c_1", workspaceId: "ws_a", title: "Shoe guide", status: "writing", keywordId: "kw_1", targetKeyword: "alpha shoes" })
  await db.insert(schema.annotations).values({ id: "n_1", ownerEmail: OWNER, workspaceId: "ws_a", date: toISO(last), title: "New home page", type: "other" })
  await db.insert(schema.indexPages).values({ workspaceId: "ws_a", url: "https://alpha.example/lost", verdict: "NEUTRAL", coverageState: "Crawled - currently not indexed", checkedAt: new Date() })
  await db.insert(schema.backlinkSnapshots).values({ workspaceId: "ws_a", date: toISO(last), referringDomains: 12, totalBacklinks: 40, newDomains: 1, lostDomains: 0, source: "manual" })
  await db.insert(schema.aiCitations).values([
    { id: "a_1", workspaceId: "ws_a", prompt: "Best shoes?", platform: "claude", wasCited: false, checkedAt: "2026-11-01" },
    { id: "a_2", workspaceId: "ws_a", prompt: "Best shoes?", platform: "claude", wasCited: true, checkedAt: "2026-12-01" },
    { id: "a_0", workspaceId: "ws_a", prompt: "Older question?", platform: "claude", wasCited: false, checkedAt: "2026-10-01" },
  ])
  await db.insert(schema.auditRuns).values({
    id: "audit_1", workspaceId: "ws_a", status: "done", startedAt: new Date(), data: {
      audit: { site: "alpha.example", month: "", monthKey: "", date: "", gscRange: null, scoped: 2 },
      sitewide: { utm: { sev: "high", cat: "Links", title: "Tagged <code>links</code>", ev: "Seen", steps: ["Remove <b>tags</b>"], where: "Footer" } },
      pages: ["/", "/shop"].map((path, i) => ({ id: `p${i}`, path, type: "Page", title: path, gsc: null, facts: { inbound: 1, weight: "", alt: "" }, meta: { d: "", h1: [], generic: false }, issues: [{ sw: "utm" }] })),
    },
  })
  const asked: { dimensionFilterGroups?: unknown; startDate: string }[] = []
  setSearchConsoleStandIn((id) => id !== "ws_a" ? null : async (request) => {
    asked.push(request)
    const recent = request.endDate === toISO(last)
    return { rows: recent
      ? [{ keys: ["alpha shoes"], clicks: 9, impressions: 90, position: 9.04 }, { keys: ["new boots"], clicks: 3, impressions: 30, position: 3 }]
      : [{ keys: ["alpha shoes"], clicks: 5, impressions: 80, position: 12 }, { keys: ["gone sandals"], clicks: 7, impressions: 50, position: 4 }] }
  })

  const { guardRequest } = await import("../src/server/gate")
  const oauth = await import("../src/server/agents/oauth")
  const { handleAgentRequest } = await import("../src/server/agents/mcp")
  const agents = await import("../src/db/agents")
  const access = await import("../src/lib/auth/access")
  const { createSessionValue, SESSION_COOKIE } = await import("../src/lib/auth/session")
  const clients = await import("../src/lib/agents/clients")
  const actions = await import(pathToFileURL(resolve("src/server/actions/agents.ts")).href) as typeof import("../src/server/actions/agents")

  const ROUTES: Record<string, (request: Request) => Response | Promise<Response>> = {
    "/mcp": handleAgentRequest, "/oauth/register": oauth.register, "/oauth/token": oauth.token, "/oauth/revoke": oauth.revoke,
    "/.well-known/oauth-protected-resource/mcp": oauth.resourceMetadata, "/.well-known/oauth-authorization-server": oauth.serverMetadata,
  }
  const app = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    const route = ROUTES[new URL(request.url).pathname]
    return requestStorage.run({ waitUntil: () => {}, changed: false, memo: new Map(), nonce: "n" }, () =>
      guardRequest(request, { serverFn: false, nonce: "n", next: async () => route ? route(request) : new Response("page", { status: 404 }) }))
  }
  const signIn = (email: string) => { jar.clear(); jar.set(SESSION_COOKIE, createSessionValue(email)) }
  const post = (path: string, values: Record<string, string>) => app(`${ORIGIN}${path}`, { method: "POST", body: new URLSearchParams(values) })
  const registerApp = async (body: unknown) => app(`${ORIGIN}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })

  const { client_id: clientId } = await (await registerApp({ client_name: "Test app", redirect_uris: [REDIRECT] })).json() as { client_id: string }
  const ask = (verifier: string, extra: Record<string, string> = {}) => ({
    client_id: clientId, redirect_uri: REDIRECT, response_type: "code", state: "s 1", resource: `${ORIGIN}/mcp`,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", ...extra,
  })
  const approve = async (email: string, limits: { level: "view" | "edit"; workspaceIds: string[] | null }) => {
    signIn(email)
    const verifier = randomBytes(32).toString("base64url")
    const href = await oauth.approveAuthorization(ask(verifier), limits)
    jar.clear()
    return { verifier, url: new URL(href!) }
  }
  type Keys = { access_token: string; refresh_token: string; error?: string }
  const redeem = (code: string, verifier: string, extra = {}) => post("/oauth/token", { grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT, ...extra })
  const connect = async (email: string, limits: { level: "view" | "edit"; workspaceIds: string[] | null } = { level: "view", workspaceIds: null }) => {
    const { verifier, url } = await approve(email, limits)
    const response = await redeem(url.searchParams.get("code")!, verifier)
    assert.equal(response.status, 200)
    return response.json() as Promise<Keys>
  }
  const renew = (refresh: string) => post("/oauth/token", { grant_type: "refresh_token", refresh_token: refresh, client_id: clientId })
  const raw = (key?: string, headers: Record<string, string> = {}) => app(`${ORIGIN}/mcp`, {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(key ? { authorization: `Bearer ${key}` } : {}), ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  })
  const open = async (key: string, options: object = {}) => {
    const client = new Client({ name: "test", version: "1" }, options)
    await client.connect(new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), { fetch: app as typeof fetch, requestInit: { headers: { authorization: `Bearer ${key}` } } }))
    return {
      client,
      call: async (name: string, args: Record<string, unknown> = {}) => {
        const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return { error: result.isError ? result.content[0].text : null, data: (result.isError ? null : JSON.parse(result.content[0].text)) as any, text: result.content[0].text }
      },
    }
  }

  await check("Without a key an app is pointed to the sign-in", async () => {
    const response = await raw()
    assert.equal(response.status, 401)
    assert.match(response.headers.get("www-authenticate")!, /resource_metadata="http:\/\/localhost:3000\/\.well-known\/oauth-protected-resource\/mcp"/)
    const resource = await (await app(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`)).json() as { resource: string }
    assert.equal(resource.resource, `${ORIGIN}/mcp`)
    const server = await (await app(`${ORIGIN}/.well-known/oauth-authorization-server`)).json() as Record<string, unknown>
    assert.equal(server.issuer, ORIGIN)
    assert.equal(server.client_id_metadata_document_supported, true)
  })
  await check("A browser sign-in is not a key", async () => {
    signIn(OWNER)
    assert.equal((await raw(undefined, { cookie: `${SESSION_COOKIE}=${createSessionValue(OWNER)}` })).status, 401)
    jar.clear()
  })
  await check("Only secure sites and this computer may call from a page", async () => {
    assert.equal((await raw(undefined, { origin: "http://evil.example" })).status, 403)
    assert.equal((await raw(undefined, { origin: "null" })).status, 403)
    assert.equal((await raw(undefined, { origin: "https://claude.ai" })).status, 401)
  })
  await check("Unsafe return addresses are refused", async () => {
    for (const uri of ["javascript://x/%0aalert(1)", "http://evil.example/cb", "data:text/html,x", "https://a.example/#x", "https://user@a.example/", "file:///etc", "nonsense"]) {
      assert.equal((await registerApp({ redirect_uris: [uri] })).status, 400, uri)
    }
    assert.equal((await registerApp({ redirect_uris: ["cursor://anysphere.cursor-mcp/oauth/callback"] })).status, 201)
    assert.equal((await registerApp("x".repeat(20_000))).status, 400)
  })
  await check("An app can't be faked or sent somewhere else", async () => {
    signIn(OWNER)
    const status = async (extra: Record<string, string>) => (await oauth.readAuthorization(ask("v", extra))).status
    assert.equal(await status({}), "ready")
    assert.equal(await status({ client_id: `${clientId}x` }), "refused")
    assert.equal(await status({ client_id: "https://127.0.0.1/app.json" }), "refused")
    assert.equal(await status({ redirect_uri: "https://evil.example/callback" }), "refused")
    assert.equal(await status({ redirect_uri: "http://localhost:4455/other" }), "refused")
    assert.equal(await status({ redirect_uri: "http://localhost:9999/callback" }), "ready")
    assert.equal(await status({ code_challenge_method: "plain" }), "return")
    assert.equal(await status({ resource: "https://other.example/mcp" }), "return")
    jar.clear()
    await assert.rejects(oauth.approveAuthorization(ask("v"), { level: "view", workspaceIds: null }), /Sign in first/)
  })
  await check("Names shown for approval are tidied", () => {
    assert.equal(clients.registerClient({ client_name: "Cl\u202eaude\n\n  x", redirect_uris: [REDIRECT] })?.name, "Cl aude x")
  })
  await check("Saying no goes back without a code", async () => {
    const url = new URL((await oauth.declineAuthorization(ask("v")))!)
    assert.equal(url.searchParams.get("error"), "access_denied")
    assert.equal(url.searchParams.get("code"), null)
    assert.equal(url.searchParams.get("state"), "s 1")
  })
  await check("The code needs the app's own proof, and works once", async () => {
    const wrong = await approve(OWNER, { level: "view", workspaceIds: null })
    assert.equal(wrong.url.searchParams.get("iss"), ORIGIN)
    assert.equal((await redeem(wrong.url.searchParams.get("code")!, "wrong")).status, 400)
    assert.equal((await redeem(wrong.url.searchParams.get("code")!, wrong.verifier)).status, 400, "ended after a wrong proof")
    const { verifier, url } = await approve(OWNER, { level: "view", workspaceIds: null })
    const keys = await (await redeem(url.searchParams.get("code")!, verifier)).json() as Keys
    assert.equal((await raw(keys.access_token)).status, 200)
    assert.equal((await redeem(url.searchParams.get("code")!, verifier)).status, 400)
    assert.equal((await raw(keys.access_token)).status, 401, "a replayed code ends the connection")
  })
  await check("No usable key is stored", async () => {
    const keys = await connect(OWNER)
    const stored = JSON.stringify(await Promise.all([db.select().from(schema.agentTokens), db.select().from(schema.agentConnections)]))
    assert.ok(!stored.includes(keys.access_token) && !stored.includes(keys.refresh_token))
    assert.equal((await raw(keys.refresh_token)).status, 401, "a renewal key can't open anything")
  })
  await check("Keys renew, and an old renewal key used late ends the connection", async () => {
    const first = await connect(OWNER)
    const second = await (await renew(first.refresh_token)).json() as Keys
    assert.equal((await raw(second.access_token)).status, 200)
    assert.equal((await renew(first.refresh_token)).status, 200, "a repeat straight away is a retry")
    assert.equal((await post("/oauth/token", { grant_type: "refresh_token", refresh_token: second.refresh_token, client_id: "other" })).status, 400)
    await db.update(schema.agentTokens).set({ usedAt: new Date(Date.now() - 120_000) }).where(eq(schema.agentTokens.hash, createHash("sha256").update(first.refresh_token).digest("base64url")))
    const late = await renew(first.refresh_token)
    assert.equal((await late.json() as Keys).error, "invalid_grant")
    assert.equal((await raw(second.access_token)).status, 401)
  })
  await check("Expired keys stop working", async () => {
    const keys = await connect(OWNER)
    await db.update(schema.agentTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.agentTokens.hash, createHash("sha256").update(keys.access_token).digest("base64url")))
    const response = await raw(keys.access_token)
    assert.equal(response.status, 401)
    assert.match(response.headers.get("www-authenticate")!, /invalid_token/)
  })

  const ownerKeys = await connect(OWNER)
  const owner = await open(ownerKeys.access_token)
  await check("The official client lists every tool, all read-only", async () => {
    const { tools } = await owner.client.listTools()
    assert.equal(tools.length, 11)
    assert.ok(tools.every((tool) => tool.annotations?.readOnlyHint === true && tool.description))
  })
  await check("The newest protocol version works too", async () => {
    const modern = await open(ownerKeys.access_token, { versionNegotiation: { mode: "auto" } })
    assert.equal((await modern.call("list_websites")).data.websites.length, 2)
    await modern.client.close()
  })
  await check("Websites are listed without archived ones or secrets", async () => {
    const { data, text } = await owner.call("list_websites")
    assert.deepEqual(data.websites.map((site: { id: string }) => site.id).sort(), ["ws_a", "ws_b"])
    assert.ok(!/secret|sc-domain|owner@/.test(text))
    assert.ok(!data.websites.find((site: { id: string }) => site.id === "ws_b").tools.includes("list_content"))
  })
  await check("Totals combine correctly and compare with the period before", async () => {
    const { data } = await owner.call("get_performance", { website: "https://alpha.example/", interval: "week" })
    assert.deepEqual(data.totals.clicks, { current: 560, previous: 280, change: "+100.0%", better: true })
    assert.equal(data.totals.ctr_percent.current, 20)
    assert.equal(data.totals.position.better, true)
    assert.equal(data.totals.position.previous, 8)
    assert.ok(data.trend.length >= 3 && data.trend.every((row: { clicks: number }) => row.clicks === 140))
    assert.equal(data.totals.sessions, undefined, "figures Athena doesn't have are left out, not zero")
  })
  await check("Missing days are reported", async () => {
    const { data } = await owner.call("get_performance", { website: "ws_a", range: "90d" })
    assert.equal(data.totals.clicks.missing_days, 34)
    assert.equal(data.totals.clicks.previous, null)
    const uneven = (await owner.call("get_performance", { website: "ws_a", from: toISO(subDays(last, 39)), to: toISO(last) })).data
    assert.match(uneven.totals.clicks.change, /Not a fair comparison/)
    assert.equal((await owner.call("get_performance", { website: "ws_b" })).data.note, "No figures for this period.")
  })
  await check("Search terms sort, filter and show what was lost", async () => {
    const top = (await owner.call("get_search_terms", { website: "ws_a" })).data
    assert.deepEqual(top.rows[0], { query: "alpha shoes", clicks: 9, impressions: 90, ctr_percent: 10, position: 9, previous: { clicks: 5, impressions: 80, position: 12 } })
    assert.equal(top.total, 2)
    const lost = (await owner.call("get_search_terms", { website: "ws_a", sort: "lost" })).data
    assert.deepEqual(lost.rows.map((row: { query: string; position: null }) => [row.query, row.position]), [["gone sandals", null]])
    const near = (await owner.call("get_search_terms", { website: "ws_a", min_position: 8, max_position: 20 })).data
    assert.equal(near.total, 1)
    asked.length = 0
    await owner.call("get_search_terms", { website: "ws_a", page: "https://alpha.example/shop" })
    assert.match(JSON.stringify(asked[0].dimensionFilterGroups), /alpha\.example\/shop/)
    assert.match((await owner.call("get_search_terms", { website: "ws_b" })).error!, /isn't connected/)
  })
  await check("A comparison Google no longer keeps in full isn't made up", async () => {
    const year = (await owner.call("get_search_terms", { website: "ws_a", range: "365d" })).data
    assert.deepEqual([year.compared_with, year.rows[0].previous, year.only_since], [null, null, undefined])
    assert.match((await owner.call("get_search_terms", { website: "ws_a", range: "365d", sort: "gained" })).error!, /shorter range/)
    assert.match((await owner.call("get_search_terms", { website: "ws_a", range: "180d", engine: "bing", sort: "lost" })).error!, /Bing only keeps/)
  })
  await check("The rest of the tools answer", async () => {
    assert.equal((await owner.call("list_keywords", { website: "ws_a" })).data.rows[0].blog.title, "Shoe guide")
    assert.equal((await owner.call("list_keywords", { website: "ws_a", without_blog: true })).data.total, 0)
    assert.equal((await owner.call("list_content", { website: "ws_a", status: "writing" })).data.total, 1)
    const audit = (await owner.call("get_audit", { website: "ws_a" })).data
    assert.deepEqual([audit.problems.total, audit.problems.rows[0].page_count, audit.problems.rows[0].problem, audit.problems.rows[0].fix], [1, 2, "Tagged links", ["Remove tags"]])
    assert.equal((await owner.call("get_audit", { website: "ws_a", page: "https://alpha.example/shop/" })).data.problems.length, 1)
    assert.equal((await owner.call("get_indexing", { website: "ws_a" })).data.total, 1)
    assert.equal((await owner.call("get_backlinks", { website: "ws_a" })).data.history[0].linking_websites, 12)
    assert.equal((await owner.call("list_notes", { website: "ws_a" })).data.notes[0].title, "New home page")
    assert.match((await owner.call("get_competitors", { website: "ws_a" })).data.note, /No competitors/)
    const ai = (await owner.call("get_ai_search", { website: "ws_a" })).data
    assert.deepEqual([ai.questions.total, ai.questions.cited], [2, 1], "only the latest check of a question counts")
    assert.equal(ai.questions.rows[0].question, "Best shoes?", "newest first")
  })
  await check("Odd questions get a clear answer, not a crash", async () => {
    assert.match((await owner.call("get_performance", { website: "nowhere" })).error!, /list_websites/)
    assert.match((await owner.call("get_performance", { website: "ws_old" })).error!, /list_websites/)
    assert.match((await owner.call("list_content", { website: "ws_b" })).error!, /turned off/)
    assert.match((await owner.call("get_performance", { website: "ws_a", from: "2026-12-01" })).error!, /both from and to/)
    assert.match((await owner.call("get_performance", { website: "ws_a", from: "1900-01-01", to: "2026-12-01" })).error!, /at most/)
    const bad = await owner.call("get_performance", { website: "ws_a", from: "2026-02-31", to: "2026-12-01" }).catch((error: Error) => ({ error: error.message }))
    assert.match(bad.error!, /real date/)
  })
  await check("An agent kept to one website can't see the others", async () => {
    const one = await open((await connect(OWNER, { level: "view", workspaceIds: ["ws_b"] })).access_token)
    assert.deepEqual((await one.call("list_websites")).data.websites.map((site: { id: string }) => site.id), ["ws_b"])
    assert.match((await one.call("list_keywords", { website: "ws_a" })).error!, /list_websites/)
  })
  await check("A person with some pages gives their agent only those", async () => {
    const guest = await open((await connect(VIEWER, { level: "edit", workspaceIds: null })).access_token)
    const { data, text } = await guest.call("list_websites")
    assert.deepEqual(data.websites[0].tools, ["get_performance", "list_keywords"])
    assert.ok(!text.includes("sources"))
    assert.equal((await guest.call("list_keywords", { website: "ws_a" })).data.total, 1)
    assert.match((await guest.call("list_content", { website: "ws_a" })).error!, /isn't shared/)
    const performance = (await guest.call("get_performance", { website: "ws_a" })).data
    assert.deepEqual([performance.totals, performance.notes], [{}, undefined], "no figures or notes from pages they can't open")
  })
  await check("The app's own checks hold an agent to its limits", async () => {
    const as = <T,>(level: "view" | "edit", run: () => Promise<T>) => requestStorage.run({
      waitUntil: () => {}, changed: false, memo: new Map(), nonce: "n", agent: { connectionId: "x", email: OWNER, level, workspaceIds: ["ws_a"] },
    }, run)
    await assert.rejects(as("view", () => access.requirePageAccess("ws_a", "/keywords", "edit")), /not change it/)
    assert.equal((await as("edit", () => access.requirePageAccess("ws_a", "/keywords", "edit"))).id, "ws_a")
    await assert.rejects(as("edit", () => access.requirePageAccess("ws_b", "/keywords")), /not found/)
    await assert.rejects(as("edit", () => access.requireWorkspaceAccess("ws_a")), /AI agents/)
    await assert.rejects(as("edit", () => access.requireOwner()), /AI agents/)
  })
  await check("Only an agent allowed to edit can add, and only where it may", async () => {
    assert.equal((await owner.call("add_note", { website: "ws_a", date: "2026-12-01", title: "x" }).catch(() => ({ error: "unknown" }))).error !== null, true)
    const editor = await open((await connect(OWNER, { level: "edit", workspaceIds: ["ws_a", "ws_b"] })).access_token)
    const { tools } = await editor.client.listTools()
    assert.deepEqual(tools.filter((tool) => !tool.annotations?.readOnlyHint).map((tool) => tool.name), ["add_keywords", "add_blog", "add_note"])
    assert.ok(tools.every((tool) => tool.annotations?.destructiveHint === false))

    assert.deepEqual((await editor.call("add_keywords", { website: "ws_a", keywords: ["red\nshoes", "Alpha Shoes"], priority: "low", topic: "Shoes" })).data, { done: "Added 1 keyword.", already_there: ["Alpha Shoes"] })
    assert.match((await editor.call("add_keywords", { website: "ws_a", keywords: ["alpha shoes"], topic: "Shoes" })).error!, /already on the list/)
    const rows = await db.select().from(schema.keywords).where(eq(schema.keywords.workspaceId, "ws_a"))
    assert.deepEqual(rows.map((row) => [row.keyword, row.priority, row.cluster]).sort(), [["alpha shoes", "high", null], ["red shoes", "low", "Shoes"]], "existing keywords keep their settings")

    assert.equal((await editor.call("add_blog", { website: "ws_a", title: "Boot guide", keyword: "winter boots", planned_for: "2027-01-10", notes: "Cover sizing" })).error, null)
    const [blog] = await db.select().from(schema.contentItems).where(eq(schema.contentItems.title, "Boot guide"))
    assert.deepEqual([blog.status, blog.targetKeyword, blog.plannedPublishDate, blog.workspaceId], ["planned", "winter boots", "2027-01-10", "ws_a"])
    assert.match((await editor.call("add_blog", { website: "ws_a", title: "boot GUIDE" })).error!, /already on the board/)
    assert.match((await editor.call("add_blog", { website: "ws_b", title: "Hidden" })).error!, /turned off/)

    assert.equal((await editor.call("add_note", { website: "ws_a", date: "2026-12-05", title: "Launch", type: "campaign" })).error, null)
    assert.match((await editor.call("add_note", { website: "ws_a", date: "2026-12-05", title: "launch" })).error!, /already there/)
    const [note] = await db.select().from(schema.annotations).where(eq(schema.annotations.title, "Launch"))
    assert.deepEqual([note.workspaceId, note.ownerEmail], ["ws_a", OWNER])

    // Someone who may only look can't get round that with an editing agent.
    const guest = await open((await connect(VIEWER, { level: "edit", workspaceIds: null })).access_token)
    assert.ok(!(await guest.call("list_websites")).text.includes("add_keywords"))
    assert.match((await guest.call("add_keywords", { website: "ws_a", keywords: ["sneaky"] })).error!, /not change it/)
    assert.equal((await db.select().from(schema.keywords).where(eq(schema.keywords.keyword, "sneaky"))).length, 0)
  })
  await check("The app's buttons approve, change and disconnect only your own agents", async () => {
    signIn(VIEWER)
    assert.match((await actions.approveAgent(ask("v"), { level: "view", workspaceIds: ["ws_b"] }) as { error: string }).error, /at least one website/, "not a website they can open")
    assert.equal((await actions.approveAgent({}, { level: "view", workspaceIds: null })).ok, false)
    assert.equal((await actions.approveAgent(ask("v"), { level: "admin" as "view", workspaceIds: null })).ok, false)
    assert.equal((await actions.approveAgent(ask("v"), { level: "view", workspaceIds: null })).ok, true)
    jar.clear()
    const keys = await connect(OWNER)
    const [mine] = await agents.listAgentConnections(OWNER)
    signIn(VIEWER)
    assert.equal((await actions.changeAgent(mine.id, { level: "edit", workspaceIds: null })).ok, false)
    await actions.disconnectAgent(mine.id)
    assert.equal((await raw(keys.access_token)).status, 200)
    signIn(OWNER)
    assert.equal((await actions.changeAgent(mine.id, { level: "view", workspaceIds: ["ws_b"] })).ok, true)
    const changed = await open(keys.access_token)
    assert.equal((await changed.call("list_websites")).data.websites.length, 1, "a change applies to the key already in use")
    assert.equal((await actions.disconnectAgent(mine.id)).ok, true)
    assert.equal((await raw(keys.access_token)).status, 401)
    jar.clear()
    await assert.rejects(actions.approveAgent(ask("v"), { level: "view", workspaceIds: null }), /Sign in first/)
    await assert.rejects(actions.disconnectAgent(mine.id), /Sign in first/)
  })
  await check("A familiar name on an unknown site gets a warning", () => {
    assert.deepEqual(clients.returnPlace("https://claude.ai/api/mcp/auth_callback"), { host: "claude.ai", trust: "known" })
    for (const uri of ["https://claude.ai.evil.example/cb", "https://evil.example/claude.ai", "https://claude.ai:8443/cb", "https://vscode.dev/redirect"]) assert.equal(clients.returnPlace(uri).trust, "unknown", uri)
    assert.deepEqual(clients.returnPlace(REDIRECT), { host: null, trust: "computer" })
  })
  await check("Taking away access works at once", async () => {
    const keys = await connect(VIEWER)
    const [connection] = await agents.listAgentConnections(VIEWER)
    assert.equal(await agents.deleteAgentConnection(connection.id, OWNER), null, "nobody can end someone else's")
    assert.equal((await raw(keys.access_token)).status, 200)
    await agents.deleteAgentConnection(connection.id, VIEWER)
    assert.equal((await raw(keys.access_token)).status, 401)
    assert.equal((await renew(keys.refresh_token)).status, 400)
    const left = await connect(VIEWER)
    await post("/oauth/revoke", { token: left.refresh_token, client_id: clientId })
    assert.equal((await raw(left.access_token)).status, 401)
  })
  await check("Removing a person stops their agents, and deleting them clears the keys", async () => {
    const keys = await connect(VIEWER)
    await db.update(schema.appUsers).set({ active: false }).where(eq(schema.appUsers.email, VIEWER))
    assert.equal((await raw(keys.access_token)).status, 401)
    assert.equal((await renew(keys.refresh_token)).status, 400)
    await (await import("../src/db/deleteData")).purgeAccount(VIEWER)
    assert.equal((await db.select().from(schema.agentConnections).where(eq(schema.agentConnections.email, VIEWER))).length, 0)
  })
  await check("One request carries one call, and not a huge one", async () => {
    const keys = await connect(OWNER)
    const send = (body: string) => app(`${ORIGIN}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${keys.access_token}` }, body })
    const one = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }
    assert.equal((await send(JSON.stringify([one, { ...one, id: 2 }]))).status, 400)
    assert.equal((await send(JSON.stringify({ ...one, params: { pad: "x".repeat(200_000) } }))).status, 413)
    assert.equal((await send("{")).status, 400)
    assert.equal((await send(JSON.stringify(one))).status, 200)
  })
  await check("One agent can't flood Athena", async () => {
    const keys = await connect(OWNER)
    let status = 200
    for (let i = 0; i < 130 && status === 200; i++) status = (await raw(keys.access_token)).status
    assert.equal(status, 429)
  })
  await owner.client.close()
  console.log(`\n${checks} agent checks passed.`)
}

main().then(() => { hooks.deregister(); process.exit(0) }, (error) => { console.error(error); process.exit(1) })
