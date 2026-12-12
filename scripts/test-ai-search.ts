/**
 * AI search through DataForSEO: the citation tracker asking assistants, the
 * AI Visibility explorer, Google AI Overview checks on target keywords, and
 * the weekly check. DataForSEO is replaced by a fake that answers like its
 * API, so nothing is charged.
 *
 *   pnpm test:ai-search
 */
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { prepareTestDb } from "./test-db"
import { db } from "../src/db"
import { aiCitations, appUsers, keywords, notifications, seoResearchRuns, workspaces } from "../src/db/schema"
import { fetchAiVisibility, normalizeAiAnswer, normalizeAiOverview, normalizeAiVisibility } from "../src/lib/dataforseo/api"
import { AI_ANSWER_CEILING, belongsTo, estimateCost, researchInputSchema } from "../src/lib/dataforseo/types"
import { getResearchHistory, getSeoSummary, saveSeoConnection, updateSeoLimit } from "../src/db/seoResearch"
import { addTrackedPrompts, allQuestions, getAiCheckSchedule, removeTrackedPrompt, saveAiCheckSchedule } from "../src/db/aiTracker"
import { checkKeywordOverview, checkQuestion, describeAnswers } from "../src/lib/ai/checks"
import { findDueJobs, prepareJob } from "../src/lib/jobs/schedule"

const OWNER = "fixture@example.com"
const WS = "ws_test_a"
const scope = { workspaceId: WS, ownerEmail: OWNER }
const credentials = { login: "test@example.com", password: "fixture-secret" }
const paths: string[] = []
const llmCost = 0.004

function answerFor(platform: string, prompt: string) {
  const cites = platform === "chat_gpt" || platform === "perplexity"
  return {
    model_name: `${platform}-model`, money_spent: 0.003,
    items: [{ type: "message", sections: [{ type: "text", text: `About ${prompt}: try example.com and rival.io.`, annotations: [
      { title: "Rival guide", url: "https://www.rival.io/guide" },
      ...(cites ? [{ title: "Example", url: "https://blog.example.com/post" }] : []),
    ] }] }],
    search_results: [{ title: "Forum", url: "https://reddit.com/r/seo" }],
  }
}

function fakeDataForSeo() {
  globalThis.fetch = (async (url: string | URL, options?: RequestInit) => {
    const path = String(url).replace("https://api.dataforseo.com/v3/", "")
    paths.push(path)
    const body = options?.body ? JSON.parse(String(options.body))[0] : {}
    const ok = (result: unknown[], cost = 0) => Response.json({ status_code: 20000, cost, tasks: [{ id: "task", status_code: 20000, cost, result }] })
    if (path === "appendix/user_data") return ok([{ money: { balance: 20 }, price: {} }])
    if (path.endsWith("/llm_responses/models")) {
      return ok([{ model_name: "gpt-4o", web_search_supported: true }, { model_name: "gpt-4.1-mini", web_search_supported: true },
        { model_name: "o3", reasoning: true }, { model_name: "claude-haiku-4-5" }, { model_name: "gemini-2.5-flash-lite" },
        { model_name: "gemini-2.5-flash" }, { model_name: "sonar" }])
    }
    const answer = path.match(/^ai_optimization\/(\w+)\/llm_responses\/live$/)
    if (answer) {
      assert.ok(body.user_prompt)
      assert.equal(body.web_search, answer[1] === "perplexity" ? undefined : true)
      return ok([answerFor(answer[1], body.user_prompt)], 0.0006 + llmCost)
    }
    if (path === "ai_optimization/llm_mentions/target_metrics/live") {
      assert.deepEqual(body.target, [{ domain: "example.com", search_filter: "include", include_subdomains: true }])
      return ok([{ aggregated_metrics: { total: { mentions: 120, ai_search_volume: 5400 },
        platform: [{ key: "chat_gpt", mentions: 80, ai_search_volume: 3000 }, { key: "google", mentions: 40, ai_search_volume: 2400 }],
        sources_domain: [{ key: "example.com", mentions: 30 }, { key: "reddit.com", mentions: 22 }] } }], 0.1)
    }
    if (path === "ai_optimization/llm_mentions/search_mentions/live") {
      return ok([{ total_count: 2, items: [
        { platform: "chat_gpt", question: "best seo dashboard", answer: "Example is good.", ai_search_volume: 900,
          sources: [{ url: "https://example.com/features", domain: "example.com" }, { url: "https://g2.com/x", domain: "g2.com" }],
          last_response_at: "2026-12-01 10:00:00 +00:00" },
        { platform: "google", question: "seo tools list", answer: "Many tools.", ai_search_volume: 300,
          sources: [{ url: "https://www.rival.io/", domain: "www.rival.io" }] },
      ] }], 0.102)
    }
    if (path === "serp/google/organic/live/advanced") {
      assert.equal(body.load_async_ai_overview, true)
      const cited = body.keyword === "seo dashboard"
      return ok([{ items: [
        { type: "ai_overview", references: [{ url: "https://rival.io/a", domain: "rival.io" }, ...(cited ? [{ url: "https://example.com/dash", domain: "example.com" }] : [])] },
        { type: "organic", rank_group: 4, url: "https://example.com/dash" },
      ] }], 0.0035)
    }
    throw new Error(`Unexpected request: ${path}`)
  }) as typeof fetch
}

async function main() {
  await prepareTestDb()
  process.env.OAUTH_TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64")
  const site = (await db.select().from(workspaces).where(eq(workspaces.id, WS)))[0]
  let passed = 0
  const check = async (label: string, run: () => Promise<void> | void) => { await run(); console.log(`PASS  ${label}`); passed++ }

  await check("answers are read from text sections, citations and search results", () => {
    const answer = normalizeAiAnswer("chatgpt", answerFor("chat_gpt", "q"), "example.com")
    assert.equal(answer.cited, true)
    assert.equal(answer.position, 2)
    assert.equal(answer.citedUrl, "https://blog.example.com/post")
    assert.deepEqual(answer.others, ["rival.io", "reddit.com"])
    assert.match(answer.text, /About q/)
    const none = normalizeAiAnswer("claude", answerFor("claude", "q"), "example.com")
    assert.equal(none.cited, false)
    assert.equal(normalizeAiAnswer("gemini", { items: [{ annotations: [{ url: "javascript:alert(1)" }] }] }, "example.com").citations.length, 0)
    assert.equal(belongsTo("https://shop.example.com/x", "www.example.com"), true)
    assert.equal(belongsTo("https://notexample.com", "example.com"), false)
  })

  await check("AI Overviews show whether the site is a source", () => {
    const overview = normalizeAiOverview({ items: [{ type: "ai_overview", items: [{ references: [{ url: "https://www.example.com/a" }] }] }] }, "example.com")
    assert.deepEqual([overview.present, overview.cited, overview.citedUrl], [true, true, "https://www.example.com/a"])
    assert.equal(normalizeAiOverview({ items: [{ type: "organic" }] }, "example.com").present, false)
  })

  await check("AI Visibility needs a domain and summarises mentions", () => {
    assert.equal(researchInputSchema.safeParse({ kind: "ai_visibility", target: "https://example.com/page", locationCode: 2840, languageCode: "en", device: "desktop", limit: 100 }).success, false)
    const result = normalizeAiVisibility("example.com",
      { aggregated_metrics: { total: { mentions: 5 }, platform: [{ key: "google", mentions: 5 }], sources_domain: [{ key: "www.example.com", mentions: 3 }, { key: "g2.com", mentions: 2 }] } },
      { items: [{ question: "q", sources: [{ domain: "example.com", url: "https://example.com/" }] }] })
    assert.equal(result.ai?.mentions, 5)
    assert.deepEqual(result.ai?.sources.map((s) => s.key), ["g2.com"])
    assert.equal(result.rows[0].cited, true)
  })

  await db.insert(appUsers).values({ email: "a@example.com" }).onConflictDoNothing()
  await saveSeoConnection(scope, credentials, { balance: 20, prices: {} }, 2_000_000)
  fakeDataForSeo()

  await check("connections saved before the AI tools still get a price for them", async () => {
    const summary = await getSeoSummary(scope)
    assert.equal(estimateCost(summary.prices.ai_answers, 1), Math.ceil(AI_ANSWER_CEILING * 1_000_000))
    assert.ok(estimateCost(summary.prices.ai_visibility, 100)! > 0)
  })

  await check("a price above the approved one stops before anything is asked", async () => {
    paths.length = 0
    const outcome = await checkQuestion(scope, site, "best seo dashboard", ["chatgpt"], 1)
    assert.equal(outcome.ok, false)
    assert.ok(!outcome.ok && "priceMicros" in outcome && outcome.priceMicros === 25_000)
    assert.ok(!paths.some((p) => p.includes("llm_responses/live")))
  })

  await check("asking four assistants records each answer and the real charge", async () => {
    paths.length = 0
    const outcome = await checkQuestion(scope, site, "best seo dashboard", ["chatgpt", "claude", "gemini", "perplexity"], 100_000)
    assert.ok(outcome.ok)
    if (!outcome.ok) return
    assert.equal(outcome.costMicros, 4 * 4600)
    assert.equal(describeAnswers(outcome.answers), "Cited by ChatGPT, Perplexity.")
    const rows = await db.select().from(aiCitations).where(eq(aiCitations.workspaceId, WS))
    assert.equal(rows.length, 4)
    const chatgpt = rows.find((r) => r.platform === "chatgpt")!
    assert.deepEqual([chatgpt.wasCited, chatgpt.position, chatgpt.source, chatgpt.model], [true, 2, "dataforseo", "chat_gpt-model"])
    assert.equal(chatgpt.sources?.length, 3)
    assert.match(rows.find((r) => r.platform === "claude")!.competitorsCited ?? "", /rival\.io/)
    // The cheap model that can search is chosen, never the reasoning one.
    const [run] = await db.select().from(seoResearchRuns).where(eq(seoResearchRuns.id, outcome.id))
    assert.equal(run.status, "complete")
    assert.equal(run.reservedMicros, 100_000)
    assert.equal(run.costMicros, 18_400)
  })

  await check("tracker checks stay out of Saved Research but count toward the daily limit", async () => {
    assert.equal((await getResearchHistory(scope)).length, 0)
    assert.equal((await getSeoSummary(scope)).usedMicros, 18_400)
  })

  await check("the daily limit stops a check before any assistant is asked", async () => {
    await updateSeoLimit(scope, 30_000)
    paths.length = 0
    const outcome = await checkQuestion(scope, site, "another question", ["chatgpt"], 100_000)
    assert.equal(outcome.ok, false)
    assert.match(!outcome.ok ? outcome.error : "", /daily workspace limit/)
    assert.ok(!paths.some((p) => p.includes("llm_responses/live")))
    await updateSeoLimit(scope, 2_000_000)
  })

  await check("tracked questions are kept, de-duplicated and removable", async () => {
    assert.deepEqual(await addTrackedPrompts(WS, ["How do I track AI traffic?", "how do I track ai traffic?", "Best SEO dashboard"]), { added: 1, full: false })
    assert.deepEqual(await allQuestions(WS), ["How do I track AI traffic?", "best seo dashboard"])
    await removeTrackedPrompt(WS, "best seo dashboard")
    assert.deepEqual(await allQuestions(WS), ["How do I track AI traffic?"])
    assert.equal((await db.select().from(aiCitations).where(eq(aiCitations.workspaceId, WS))).length, 0)
  })

  await check("AI Visibility collects totals and questions in two calls", async () => {
    paths.length = 0
    const input = researchInputSchema.parse({ kind: "ai_visibility", target: "www.example.com", locationCode: 2840, languageCode: "en", device: "desktop", limit: 100 })
    const { result, costMicros } = await fetchAiVisibility(credentials, input, "tag")
    assert.equal(paths.length, 2)
    assert.equal(costMicros, 202_000)
    assert.equal(result.ai?.aiSearchVolume, 5400)
    assert.deepEqual(result.rows.map((r) => r.cited), [true, false])
    assert.deepEqual(result.rows[1].sourceDomains, ["rival.io"])
  })

  await check("a keyword's AI Overview result is saved on the keyword", async () => {
    await db.insert(keywords).values([
      { id: "kw_dash", workspaceId: WS, keyword: "seo dashboard", isTarget: true },
      { id: "kw_tools", workspaceId: WS, keyword: "seo tools", isTarget: true },
    ])
    assert.ok((await checkKeywordOverview(scope, site, { id: "kw_dash", keyword: "seo dashboard" }, 10_000)).ok)
    assert.ok((await checkKeywordOverview(scope, site, { id: "kw_tools", keyword: "seo tools" }, 10_000)).ok)
    const rows = await db.select().from(keywords).where(eq(keywords.workspaceId, WS))
    const dash = rows.find((r) => r.id === "kw_dash")!, tools = rows.find((r) => r.id === "kw_tools")!
    assert.deepEqual([dash.aiOverview, dash.aiOverviewUrl], ["cited", "https://example.com/dash"])
    assert.deepEqual([tools.aiOverview, tools.aiOverviewSources], ["not_cited", ["rival.io"]])
    assert.ok(dash.aiOverviewCheckedAt)
  })

  await check("the weekly check is due only when switched on and DataForSEO is connected", async () => {
    await db.insert(appUsers).values({ email: OWNER, role: "owner" }).onConflictDoNothing()
    await saveSeoConnection({ workspaceId: WS, ownerEmail: OWNER }, credentials, { balance: 20, prices: {} }, 2_000_000)
    const due = async () => (await findDueJobs(new Date(), WS)).some((j) => j.job === "ai")
    assert.equal(await due(), false)
    await saveAiCheckSchedule(WS, { weekly: true, platforms: ["chatgpt", "perplexity"] })
    assert.equal(await due(), true)
    await db.update(workspaces).set({ hiddenPages: ["/ai-search"] }).where(eq(workspaces.id, WS))
    assert.equal(await due(), false)
    await db.update(workspaces).set({ hiddenPages: [] }).where(eq(workspaces.id, WS))
  })

  await check("the weekly check asks every question and sends one notification", async () => {
    await addTrackedPrompts(WS, ["Which SEO tool tracks AI search?"])
    const execute = await prepareJob(WS, "ai")
    assert.ok(execute)
    await execute!()
    const rows = await db.select().from(aiCitations).where(eq(aiCitations.workspaceId, WS))
    assert.equal(rows.length, 4)
    assert.deepEqual([...new Set(rows.map((r) => r.platform))].sort(), ["chatgpt", "perplexity"])
    const [note] = await db.select().from(notifications).where(and(eq(notifications.ownerEmail, OWNER), eq(notifications.href, "/ai-search")))
    assert.equal(note.title, "Cited in 4 of 4 AI answers this week")
    assert.ok((await getAiCheckSchedule(WS)).lastRunAt)
    assert.equal((await findDueJobs(new Date(), WS)).some((j) => j.job === "ai"), false)
  })

  console.log(`\n${passed} AI search checks passed.`)
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error)
  process.exit(1)
})
