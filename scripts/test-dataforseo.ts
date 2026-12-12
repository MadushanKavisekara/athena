import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { eq, sql } from "drizzle-orm"
import { prepareTestDb } from "./test-db"
import { db } from "../src/db"
import { appUsers, seoResearchRuns } from "../src/db/schema"
import { buildRequest, DataForSeoError, estimateMicros, fetchResearch, normalizeResults, readAccount } from "../src/lib/dataforseo/api"
import { DEFAULT_AI_PRICES, estimateCost, researchInputSchema, safeWebUrl, type ResearchPrices } from "../src/lib/dataforseo/types"
import { createResearchQuote, disconnectSeo, finishResearch, getResearchHistory, getResearchRun, getSeoConnection, getSeoSummary, reserveResearch, saveResearchView, saveSeoConnection, updateSeoLimit, reconcileResearchCharge } from "../src/db/seoResearch"
import { resolveSourceStatus, SOURCE_BY_ID } from "../src/lib/dataSources"

const credentials = { login: "test@example.com", password: "fixture-secret" }
const input = researchInputSchema.parse({ kind: "keywords", target: "https://Example.com/", locationCode: 2840, languageCode: "en", device: "mobile", limit: 100 })
const rules = [{ cost_type: "per_request", cost: 0.012 }, { cost_type: "per_result", cost: 0.00012 }]
const prices: ResearchPrices = { keywords: rules, competitors: rules, backlinks: rules, serp: [{ cost_type: "per_request", cost: 0.002 }] }
const account = { balance: 50, prices }
const scope = { workspaceId: "ws_test_a", ownerEmail: "a@example.com" }
const otherUser = { ...scope, ownerEmail: "b@example.com" }
const otherWorkspace = { ...scope, workspaceId: "ws_test_b" }
const originalFetch = globalThis.fetch
let calls = 0
let payload: Record<string, unknown> | undefined
const sentPayload = () => payload
function respond(result: unknown, status = 20000, cost = 0) {
  globalThis.fetch = async (url, options) => {
    calls++
    assert.ok(String(url).startsWith("https://api.dataforseo.com/v3/"))
    assert.equal(options?.cache, "no-store")
    assert.equal(options?.redirect, "error")
    assert.equal((options?.headers as Record<string, string>).Authorization, `Basic ${Buffer.from("test@example.com:fixture-secret").toString("base64")}`)
    payload = options?.body ? JSON.parse(String(options.body))[0] : undefined
    return Response.json({ status_code: 20000, cost, tasks: [{ id: "provider-task", status_code: status, cost, result: [result] }] })
  }
}

async function main() {
  await prepareTestDb()
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64")
  await db.insert(appUsers).values([{ email: scope.ownerEmail }, { email: otherUser.ownerEmail }])
  assert.equal(input.target, "example.com")
  assert.equal(input.device, "desktop")
  for (const target of ["javascript:alert(1)", "https://user:pass@example.com", "https://localhost/", "https://example.com:8080/"]) {
    assert.equal(researchInputSchema.safeParse({ ...input, target }).success, false, target)
  }
  assert.equal(researchInputSchema.safeParse({ ...input, kind: "serp", target: "site:example.com" }).success, false)
  assert.equal(researchInputSchema.safeParse({ ...input, kind: "competitors", target: "https://example.com/page" }).success, false)
  assert.equal(researchInputSchema.safeParse({ ...input, limit: 10000 }).success, false)
  assert.equal(safeWebUrl("javascript:alert(1)"), null)
  assert.equal(estimateMicros(rules, 100), 24000)
  assert.throws(() => estimateMicros(undefined, 100))
  assert.throws(() => estimateMicros([{ cost_type: "unknown", cost: 1 }], 100))
  const serp = researchInputSchema.parse({ ...input, kind: "serp", target: "C++ 10%", device: "mobile" })
  assert.equal(serp.limit, 10)
  assert.equal(buildRequest(serp).payload.keyword, "C%2B%2B 10%25")
  assert.equal(buildRequest(serp).payload.max_crawl_pages, 1)
  assert.equal(resolveSourceStatus(SOURCE_BY_ID.dataforseo, { dataforseoConnection: true }, "connected"), "connected")
  assert.equal(resolveSourceStatus(SOURCE_BY_ID.dataforseo, {}, "connected"), "disconnected")
  console.log("PASS input validation, scope markers and bounded request pricing")

  respond({ money: { balance: 50 }, price: {
    dataforseo_labs: { ranked_keywords: { live: { priority_normal: rules } }, competitors_domain: { live: { priority_normal: rules } } },
    serp: { live: { advanced: { priority_normal: prices.serp } } }, backlinks: { backlinks: { live: { priority_normal: rules } } },
  } })
  assert.deepEqual(await readAccount(credentials), { ...account, prices: { ...DEFAULT_AI_PRICES, ...prices } })
  assert.equal(payload, undefined)
  respond({ money: { balance: 0 }, price: { dataforseo_labs: { ranked_keywords: { live: { priority_normal: [{ cost_type: "new_multiplier", cost: 1 }] } } } } })
  assert.deepEqual((await readAccount(credentials)).prices, DEFAULT_AI_PRICES)
  const fixture = { total_count: 1000, items: [{ keyword_data: { keyword: "test", keyword_info: { search_volume: 0, cpc: null }, keyword_properties: { keyword_difficulty: 12 } }, ranked_serp_element: { serp_item: { rank_group: 3, url: "https://example.com/page" }, last_updated_time: "2026-10-01" } }] }
  respond(fixture, 20000, 0.01212)
  const results = await fetchResearch(credentials, input, "test-tag")
  assert.equal(results.costMicros, 12120)
  assert.equal(results.result.rows[0].volume, 0)
  assert.equal(results.result.rows[0].cpc, null)
  assert.equal(results.result.rows[0].position, 3)
  assert.equal(sentPayload()?.tag, "test-tag")
  assert.equal(sentPayload()?.limit, 100)
  assert.deepEqual(normalizeResults("keywords", null), { rows: [], total: 0 })
  assert.equal(normalizeResults("serp", { items: [{ type: "paid", url: "https://ads.example.com" }, { type: "organic", title: "Title", url: "javascript:alert(1)", rank_group: 1 }] }).rows[0].url, null)
  assert.equal(normalizeResults("competitors", { items: [{ domain: "competitor.com", intersections: 12, full_domain_metrics: { organic: { etv: 300 } } }] }).rows[0].estimatedTraffic, 300)
  assert.equal(normalizeResults("backlinks", { items: [{ domain_from: "example.org", url_from: "https://example.org/", url_to: "https://example.com/", dofollow: false }] }).rows[0].dofollow, false)
  const ranked = normalizeResults("keywords", { total_count: 40, metrics: { organic: { count: 40, etv: 512.5, pos_1: 2, pos_2_3: 3, pos_4_10: 5, pos_11_20: 10, pos_21_30: 4, pos_91_100: 16, is_up: 6, is_down: 2, is_new: 1, is_lost: 0 } },
    items: [{ keyword_data: { keyword: "seo agency", keyword_info: { search_volume: 900, cpc: 2.5, monthly_searches: [{ year: 2026, month: 9, search_volume: 1000 }, { year: 2025, month: 10, search_volume: 700 }, { year: 2026, month: 1, search_volume: 800 }] },
      keyword_properties: { keyword_difficulty: 41 }, search_intent_info: { main_intent: "commercial" } },
      ranked_serp_element: { serp_item: { rank_group: 4, rank_absolute: 6, etv: 37.2, url: "https://example.com/seo", rank_changes: { previous_rank_absolute: 9, is_new: false } } } },
    { keyword_data: { keyword: "odd intent", search_intent_info: { main_intent: "unknown" } }, ranked_serp_element: { serp_item: { rank_changes: { is_new: true } } } }] })
  assert.deepEqual(ranked.keywords, { keywords: 40, traffic: 512.5, buckets: { p1: 2, p2_3: 3, p4_10: 5, p11_20: 10, p21_100: 20 }, up: 6, down: 2, new: 1, lost: 0 })
  assert.equal(ranked.rows[0].intent, "commercial")
  assert.equal(ranked.rows[0].positionChange, 3)
  assert.equal(ranked.rows[0].estimatedTraffic, 37.2)
  assert.deepEqual(ranked.rows[0].trend, [700, 800, 1000])
  assert.equal(ranked.rows[1].intent, null)
  assert.equal(ranked.rows[1].isNew, true)
  assert.equal(ranked.rows[1].trend, null)
  const rivals = normalizeResults("competitors", { items: [{ domain: "rival.com", intersections: 50, avg_position: 12.4, full_domain_metrics: { organic: { etv: 900, count: 3000, pos_1: 10, pos_2_3: 20, pos_4_10: 70 } } }] })
  assert.equal(rivals.rows[0].keywords, 3000)
  assert.equal(rivals.rows[0].top10, 100)
  assert.equal(rivals.rows[0].avgPosition, 12.4)
  const links = normalizeResults("backlinks", { total_count: 7, items: [{ domain_from: "blog.org", url_from: "https://blog.org/post", url_to: "https://example.com/", page_from_title: "A post", domain_from_rank: 412, first_seen: "2026-09-01 10:00:00 +00:00", is_new: true, item_type: "anchor", text_pre: "We used", anchor: "Example", text_post: "for SEO." }] })
  assert.equal(links.rows[0].domainRank, 412)
  assert.equal(links.rows[0].title, "A post")
  assert.equal(links.rows[0].textBefore, "We used")
  const page = normalizeResults("serp", { se_results_count: 2100000, check_url: "https://www.google.com/search?q=test", items: [
    { type: "ai_overview", rank_absolute: 1, references: [{ domain: "a.com", url: "https://a.com/x", title: "A" }], items: [{ text: "Summary", references: [{ domain: "a.com", url: "https://a.com/x" }, { domain: "b.com", url: "https://b.com/" }] }] },
    { type: "local_pack", rank_absolute: 2, title: "Place one", domain: "one.com", rating: { value: 4.8, votes_count: 210 } },
    { type: "local_pack", rank_absolute: 3, title: "Place two", url: "javascript:alert(1)" },
    { type: "organic", rank_absolute: 4, rank_group: 1, title: "First", url: "https://first.com/", domain: "first.com" },
    { type: "people_also_ask", rank_absolute: 5, items: [{ title: "How much?", expanded_element: [{ url: "https://first.com/price", domain: "first.com" }] }, { title: "" }] },
    { type: "related_searches", rank_absolute: 6, items: ["cheap seo", 42] },
    { type: "carousel", rank_absolute: 7, title: "Things" },
  ] })
  assert.equal(page.rows.length, 1)
  assert.equal(page.serp?.resultsCount, 2100000)
  assert.deepEqual(page.serp?.blocks.map((b) => b.type), ["ai_overview", "local_pack", "organic", "people_also_ask", "related_searches", "other"])
  assert.deepEqual(page.serp?.blocks[0].items?.map((i) => i.url), ["https://a.com/x", "https://b.com/"])
  assert.equal(page.serp?.blocks[0].description, "Summary")
  assert.equal(page.serp?.blocks[1].items?.length, 2)
  assert.equal(page.serp?.blocks[1].items?.[1].url, null)
  assert.deepEqual(page.serp?.blocks[3].items, [{ title: "How much?", url: "https://first.com/price", domain: "first.com" }])
  assert.deepEqual(page.serp?.blocks[4].items, [{ title: "cheap seo" }])
  assert.equal(page.serp?.blocks[5].rawType, "carousel")
  const backlinks = researchInputSchema.parse({ ...input, kind: "backlinks", limit: 500 })
  assert.equal(backlinks.mode, "one_per_domain")
  assert.equal(buildRequest(backlinks).payload.mode, "one_per_domain")
  assert.equal(buildRequest({ ...backlinks, mode: undefined }).payload.mode, "as_is")
  assert.equal(researchInputSchema.parse(input).mode, undefined)
  assert.equal(researchInputSchema.safeParse({ ...input, limit: 501 }).success, false)
  assert.equal(estimateCost(rules, 500), estimateMicros(rules, 500))
  assert.equal(estimateCost(undefined, 100), null)
  respond(null, 40200, 0)
  await assert.rejects(() => fetchResearch(credentials, input, "test"), (error) => error instanceof DataForSeoError && error.costMicros === 0 && error.message.includes("balance"))
  respond({ unexpected: true }, 20000, 0.012)
  await assert.rejects(() => fetchResearch(credentials, input, "test"), (error) => error instanceof DataForSeoError && error.costMicros === 12000)
  const beforeTimeout = calls
  globalThis.fetch = async () => { calls++; throw new Error("fixture-secret should never be echoed") }
  await assert.rejects(() => fetchResearch(credentials, input, "test"), (error) => error instanceof DataForSeoError && error.costMicros === null && !error.message.includes("fixture-secret"))
  assert.equal(calls, beforeTimeout + 1)
  globalThis.fetch = async () => new Response("fixture-secret", { status: 401 })
  await assert.rejects(() => readAccount(credentials), (error) => error instanceof DataForSeoError && error.costMicros === 0 && !error.message.includes("fixture-secret"))
  // The provider sends this minimal envelope when an account can connect but
  // cannot yet run searches, including zero-cost sandbox searches.
  globalThis.fetch = async () => {
    calls++
    return Response.json({ status_code: 40104, status_message: "fixture-secret" }, { status: 403 })
  }
  const beforeVerification = calls
  await assert.rejects(() => fetchResearch(credentials, serp, "test"), (error) => error instanceof DataForSeoError &&
    error.costMicros === 0 && error.message.includes("40104") && error.message.includes("https://app.dataforseo.com/") && !error.message.includes("fixture-secret"))
  assert.equal(calls, beforeVerification + 1)
  globalThis.fetch = async () => Response.json({ status_code: 20000, tasks: [{ status_code: 40207, cost: 0 }] }, { status: 403 })
  await assert.rejects(() => fetchResearch(credentials, input, "test"), (error) => error instanceof DataForSeoError &&
    error.costMicros === 0 && error.message.includes("IP restrictions"))
  globalThis.fetch = async () => Response.json({ status_code: 50999, cost: 0.002, status_message: "fixture-secret" }, { status: 500 })
  await assert.rejects(() => fetchResearch(credentials, input, "test"), (error) => error instanceof DataForSeoError &&
    error.costMicros === 2000 && error.message.includes("50999") && !error.message.includes("fixture-secret"))
  for (const body of ["<html>fixture-secret</html>", JSON.stringify({ message: "fixture-secret" })]) {
    globalThis.fetch = async () => new Response(body, { status: 403 })
    await assert.rejects(() => fetchResearch(credentials, input, "test"), (error) => error instanceof DataForSeoError &&
      error.costMicros === null && error.message.includes("HTTP 403") && !error.message.includes("fixture-secret"))
  }
  console.log("PASS account prices, result mappings, task-level errors and no paid retries")

  await saveSeoConnection(scope, credentials, account, 30000)
  let connection = (await getSeoConnection(scope))!
  assert.ok(connection.encryptedCredentials && !connection.encryptedCredentials.includes("fixture-secret"))
  assert.equal(await getSeoConnection(otherUser), null)
  assert.equal(await getSeoConnection(otherWorkspace), null)
  assert.ok(!JSON.stringify(await getSeoSummary(scope)).includes("encryptedCredentials"))
  const quote = await createResearchQuote(scope, input, 24000, connection.revision, account)
  await assert.rejects(() => reserveResearch(otherUser, quote.id))
  await assert.rejects(() => reserveResearch(otherWorkspace, quote.id))
  const reservation = await reserveResearch(scope, quote.id)
  assert.equal(reservation.alreadyStarted, false)
  assert.equal((await reserveResearch(scope, quote.id)).alreadyStarted, true)
  const second = await createResearchQuote(scope, input, 24000, connection.revision, account)
  await assert.rejects(() => reserveResearch(scope, second.id), /daily workspace limit/)
  assert.equal((await getSeoSummary(scope)).usedMicros, 24000)
  await finishResearch(scope, quote.id, { costMicros: 12120, result: results.result, providerTaskId: "provider-task" })
  assert.equal((await getSeoSummary(scope)).usedMicros, 12120)
  assert.equal(await getResearchRun(otherUser, quote.id), null)
  assert.equal(await getResearchRun(otherWorkspace, quote.id), null)
  assert.deepEqual(await getResearchHistory(otherUser), [])
  await assert.rejects(() => saveResearchView(otherUser, quote.id, "stolen", { search: "", sort: "label", direction: "asc", pageUrl: "" }))
  await saveResearchView(scope, quote.id, "Service pages", { search: "test", sort: "volume", direction: "desc", pageUrl: "https://example.com/page" })
  assert.equal((await getResearchRun(scope, quote.id))?.savedView?.search, "test")
  await disconnectSeo(scope)
  assert.equal((await getSeoSummary(scope)).connected, false)
  assert.equal((await getResearchHistory(scope)).length, 1)
  await assert.rejects(() => reserveResearch(scope, second.id), /Connect/)
  await saveSeoConnection(scope, credentials, account, 30000)
  assert.equal((await getSeoSummary(scope)).usedMicros, 12120)
  await assert.rejects(() => reserveResearch(scope, second.id), /expired/)
  connection = (await getSeoConnection(scope))!
  const stale = await createResearchQuote(scope, input, 1000, connection.revision, account)
  await db.update(seoResearchRuns).set({ createdAt: new Date(Date.now() - 6 * 60_000) }).where(eq(seoResearchRuns.id, stale.id))
  await assert.rejects(() => reserveResearch(scope, stale.id), /expired/)
  const unknown = await createResearchQuote(scope, input, 1000, connection.revision, account)
  await reserveResearch(scope, unknown.id)
  await finishResearch(scope, unknown.id, { costMicros: null, error: "Unknown charge" })
  assert.equal((await getSeoSummary(scope)).usedMicros, 13120)
  await assert.rejects(() => reconcileResearchCharge(otherUser, unknown.id, 0))
  await assert.rejects(() => reconcileResearchCharge(scope, unknown.id, 0), /two minutes/)
  await db.update(seoResearchRuns).set({ startedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(seoResearchRuns.id, unknown.id))
  await reconcileResearchCharge(scope, unknown.id, 100)
  assert.equal((await getSeoSummary(scope)).usedMicros, 12220)
  await assert.rejects(() => reconcileResearchCharge(scope, unknown.id, 0), /no unresolved/)
  await updateSeoLimit(scope, 0)
  await assert.rejects(() => createResearchQuote(scope, input, 1, connection.revision, account), /exceeds/)
  const [rls] = await db.select({ count: sql<number>`count(*)::int` }).from(sql`pg_class`).where(sql`relname in ('seo_data_connections', 'seo_research_runs') and relrowsecurity = true`)
  assert.equal(rls.count, 2)
  await saveSeoConnection(otherUser, credentials, account, 1000)
  const otherConnection = (await getSeoConnection(otherUser))!
  const simultaneousA = await createResearchQuote(otherUser, input, 1000, otherConnection.revision, account)
  const simultaneousB = await createResearchQuote(otherUser, input, 1000, otherConnection.revision, account)
  const simultaneous = await Promise.allSettled([reserveResearch(otherUser, simultaneousA.id), reserveResearch(otherUser, simultaneousB.id)])
  assert.equal(simultaneous.filter((r) => r.status === "fulfilled").length, 1)
  assert.equal((await getSeoSummary(otherUser)).usedMicros, 1000)
  console.log("PASS encrypted storage, user/workspace isolation, idempotency, budget reservations, expiry, saved views, reconnection and RLS")
}

main().then(() => { globalThis.fetch = originalFetch; console.log("DataForSEO tests passed."); process.exit(0) }).catch((error) => { globalThis.fetch = originalFetch; console.error(error); process.exit(1) })
