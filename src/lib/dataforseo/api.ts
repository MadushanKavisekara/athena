import "@tanstack/react-start/server-only"
import { z } from "zod"
import type { AiAnswer, AiOverviewCheck, AiPlatformId, AiVisibilitySummary, KeywordSummary, PriceRule, ResearchInput, ResearchKind, ResearchPrices, ResearchResult, ResearchRow, SerpBlock, SerpBlockItem, SerpBlockType } from "./types"
import { AI_ANSWER_CEILING, AI_PLATFORMS, belongsTo, DEFAULT_AI_PRICES, estimateCost, hostOf, safeWebUrl, SEARCH_INTENTS, SERP_BLOCKS } from "./types"

export type ApiCredentials = { login: string; password: string }
export class DataForSeoError extends Error {
  constructor(message: string, public costMicros: number | null = null) { super(message) }
}
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {}
const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null
const string = (v: unknown) => typeof v === "string" ? v : null
/** Provider text is shown on screen, so keep it to a sensible length. */
const text = (v: unknown, max = 300) => typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null
const list = (v: unknown) => Array.isArray(v) ? v.map(record) : []
const url = (v: unknown) => typeof v === "string" ? safeWebUrl(v) : null
const micros = (v: number) => Math.ceil(v * 1_000_000)

const envelopeSchema = z.object({
  status_code: z.number(), cost: z.number().nonnegative().optional(),
  tasks: z.array(z.object({
    id: z.string().nullable().optional(), status_code: z.number(),
    cost: z.number().nonnegative().optional(), result: z.array(z.unknown()).nullable().optional(),
  })).nullable().optional(),
})

function errorMessage(code: number) {
  if (code === 40100 || code === 401) return "DataForSEO did not accept the API login and password."
  if (code === 40104) return "DataForSEO requires account verification (code 40104). Complete verification at https://app.dataforseo.com/ before running another search."
  if (code === 40200 || code === 402) return "Your DataForSEO balance is too low. Add credit in your provider account."
  if (code === 40202 || code === 429) return "DataForSEO has reached an account or rate limit. Check the provider dashboard."
  if (code === 40207) return "DataForSEO blocked the server IP address (code 40207). Check the IP restrictions under API Access in your provider dashboard."
  if (code === 403) return "DataForSEO rejected the request (HTTP 403) without a recognized API error. Check API Access in your provider dashboard or contact DataForSEO support."
  return `DataForSEO could not complete this request (code ${code}). Check the target, market and account limits.`
}

/** No retries: a timed-out paid POST may already have been billed. */
async function request(credentials: ApiCredentials, path: string, payload?: Record<string, unknown>) {
  let response: Response
  try {
    response = await fetch(`https://api.dataforseo.com/v3/${path}`, {
      method: payload ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.login}:${credentials.password}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: payload ? JSON.stringify([payload]) : undefined,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45_000),
    })
  } catch {
    throw new DataForSeoError("DataForSEO did not return a response. The request was not retried; its reserved cost is retained until its charge is known.")
  }
  const httpError = () => new DataForSeoError(errorMessage(response.status), [401, 402, 429].includes(response.status) ? 0 : null)
  let raw: unknown
  try { raw = await response.json() } catch {
    if (!response.ok) throw httpError()
    throw new DataForSeoError("DataForSEO returned an unreadable response.")
  }
  const parsed = envelopeSchema.safeParse(raw)
  if (!parsed.success) {
    if (!response.ok) throw httpError()
    throw new DataForSeoError("DataForSEO returned an unexpected response format.")
  }
  const body = parsed.data
  const task = body.tasks?.[0]
  const charge = body.cost ?? task?.cost
  const costMicros = charge === undefined ? null : micros(charge)
  // API rejection details can arrive with HTTP 403, including unverified accounts.
  // Map known codes locally so provider response text cannot expose credentials.
  const errorCode = body.status_code !== 20000 ? body.status_code :
    task && task.status_code !== 20000 && task.status_code !== 40102 ? task.status_code : null
  if (errorCode !== null) {
    const rejectedBeforeExecution = [40100, 40104, 40207].includes(errorCode)
    throw new DataForSeoError(errorMessage(errorCode), costMicros ?? (rejectedBeforeExecution ? 0 : null))
  }
  if (!response.ok) throw new DataForSeoError(errorMessage(response.status), costMicros ?? httpError().costMicros)
  if (!task) throw new DataForSeoError("DataForSEO returned no task details.", costMicros)
  return { result: task.result?.[0], results: task.result ?? [], costMicros, taskId: task.id ?? null }
}

export async function readAccount(credentials: ApiCredentials) {
  const { result } = await request(credentials, "appendix/user_data")
  const data = record(result)
  const balance = number(record(data.money).balance)
  if (balance === null) throw new DataForSeoError("DataForSEO returned no account balance. Credentials were not saved.")
  const price = record(data.price)
  const labs = record(price.dataforseo_labs)
  const candidates: Partial<Record<ResearchKind, unknown>> = {
    keywords: record(record(labs.ranked_keywords).live).priority_normal,
    competitors: record(record(labs.competitors_domain).live).priority_normal,
    backlinks: record(record(record(price.backlinks).backlinks).live).priority_normal,
    serp: record(record(record(price.serp).live).advanced).priority_normal,
  }
  const prices: ResearchPrices = {}
  const rules = z.array(z.object({ cost_type: z.enum(["per_request", "per_result"]), cost: z.number().finite().nonnegative() })).min(1)
  for (const [kind, value] of Object.entries(candidates)) {
    const parsed = rules.safeParse(value)
    if (parsed.success) prices[kind as ResearchKind] = parsed.data
  }
  return { balance, prices: { ...aiPrices(record(price.ai_optimization), prices.serp, rules), ...prices } }
}

/**
 * Rates for the AI tools: the account's own where its price list has them,
 * DataForSEO's published ones otherwise. Either way they are a ceiling, and
 * the charge each response reports is what gets recorded.
 */
function aiPrices(ai: Record<string, unknown>, serp: PriceRule[] | undefined, rules: z.ZodType<PriceRule[]>): ResearchPrices {
  const live = (...path: string[]) => {
    const node = path.reduce<Record<string, unknown>>((at, key) => record(at[key]), ai)
    const parsed = rules.safeParse(record(node.live).priority_normal)
    return parsed.success ? parsed.data : null
  }
  const perRequest = (r: PriceRule[] | null) => r?.filter((x) => x.cost_type === "per_request").reduce((t, x) => t + x.cost, 0) ?? null
  const prices: ResearchPrices = { ...DEFAULT_AI_PRICES }
  const mentions = live("llm_mentions", "search_mentions"), metrics = live("llm_mentions", "target_metrics")
  if (mentions && metrics) {
    prices.ai_visibility = [
      { cost_type: "per_request", cost: (perRequest(mentions) ?? 0) + (perRequest(metrics) ?? 0) },
      ...mentions.filter((x) => x.cost_type === "per_result"),
    ]
  }
  const bases = AI_PLATFORMS.map((p) => perRequest(live(p.api, "llm_responses"))).filter((v): v is number => v !== null)
  if (bases.length) prices.ai_answers = [{ cost_type: "per_result", cost: Math.max(...bases) + AI_ANSWER_CEILING - 0.0006 }]
  const page = estimateCost(serp, 10)
  if (page !== null) prices.ai_overviews = [{ cost_type: "per_result", cost: page / 1_000_000 + 0.002 }]
  return prices
}

export function estimateMicros(rules: PriceRule[] | undefined, limit: number) {
  // Reserve for every requested row, even if the provider returns fewer.
  const estimate = estimateCost(rules, limit)
  if (estimate === null) throw new DataForSeoError("Current pricing is unavailable for this dataset. No paid request was made.", 0)
  return estimate
}

export function buildRequest(input: ResearchInput): { path: string; payload: Record<string, unknown> } {
  const common = { location_code: input.locationCode, language_code: input.languageCode }
  switch (input.kind) {
    case "keywords": return { path: "dataforseo_labs/google/ranked_keywords/live", payload: {
      ...common, target: input.target, limit: input.limit, ignore_synonyms: true,
      filters: ["ranked_serp_element.serp_item.type", "=", "organic"],
      order_by: ["keyword_data.keyword_info.search_volume,desc"],
    } }
    case "competitors": return { path: "dataforseo_labs/google/competitors_domain/live", payload: {
      ...common, target: input.target, limit: input.limit, exclude_top_domains: true,
    } }
    case "backlinks": return { path: "backlinks/backlinks/live", payload: {
      target: input.target, limit: input.limit, mode: input.mode ?? "as_is", filters: ["is_lost", "=", false],
      order_by: ["domain_from_rank,desc"],
    } }
    case "serp": return { path: "serp/google/organic/live/advanced", payload: {
      ...common, keyword: input.target.replace(/%/g, "%25").replace(/\+/g, "%2B"),
      device: input.device, depth: 10, max_crawl_pages: 1,
    } }
    default: throw new DataForSeoError("This research is collected by its own page.", 0)
  }
}

function keywordRow(item: Record<string, unknown>): ResearchRow[] {
  const keyword = record(item.keyword_data)
  const info = record(keyword.keyword_info)
  const ranked = record(item.ranked_serp_element)
  const serp = record(ranked.serp_item)
  const changes = record(serp.rank_changes)
  if (!string(keyword.keyword)) return []
  const intent = string(record(keyword.search_intent_info).main_intent)
  const now = number(serp.rank_absolute), before = number(changes.previous_rank_absolute)
  const trend = list(info.monthly_searches)
    .map((m) => ({ at: (number(m.year) ?? 0) * 12 + (number(m.month) ?? 0), volume: number(m.search_volume) }))
    .filter((m) => m.at > 0 && m.volume !== null)
    .sort((a, b) => a.at - b.at).slice(-12).map((m) => m.volume!)
  return [{ label: string(keyword.keyword)!, url: url(serp.url), position: number(serp.rank_group),
    volume: number(info.search_volume), cpc: number(info.cpc),
    difficulty: number(record(keyword.keyword_properties).keyword_difficulty), observedAt: string(ranked.last_updated_time),
    estimatedTraffic: number(serp.etv),
    intent: SEARCH_INTENTS.find((i) => i === intent) ?? null,
    positionChange: now !== null && before !== null ? before - now : null,
    isNew: typeof changes.is_new === "boolean" ? changes.is_new : null,
    trend: trend.length > 1 ? trend : null }]
}

function keywordSummary(data: Record<string, unknown>): KeywordSummary {
  const organic = record(record(data.metrics).organic)
  const at = (key: string) => number(organic[key])
  const sum = (...keys: string[]) => keys.reduce((total, key) => total + (at(key) ?? 0), 0)
  const hasBuckets = at("pos_1") !== null
  return {
    keywords: at("count") ?? number(data.total_count), traffic: at("etv"),
    buckets: hasBuckets ? { p1: sum("pos_1"), p2_3: sum("pos_2_3"), p4_10: sum("pos_4_10"), p11_20: sum("pos_11_20"),
      p21_100: sum("pos_21_30", "pos_31_40", "pos_41_50", "pos_51_60", "pos_61_70", "pos_71_80", "pos_81_90", "pos_91_100") } : null,
    up: at("is_up"), down: at("is_down"), new: at("is_new"), lost: at("is_lost"),
  }
}

const SERP_ALIASES: Record<string, SerpBlockType> = {
  ai_overview: "ai_overview", featured_snippet: "featured_snippet", answer_box: "answer_box", local_pack: "local_pack",
  map: "local_pack", people_also_ask: "people_also_ask", organic: "organic", paid: "paid", video: "video", short_videos: "video",
  images: "images", top_stories: "top_stories", shopping: "shopping", popular_products: "shopping",
  knowledge_graph: "knowledge_graph", related_searches: "related_searches", people_also_search: "people_also_search",
}

function blockItems(type: SerpBlockType, item: Record<string, unknown>): SerpBlockItem[] {
  const named = (rows: Record<string, unknown>[], title: (row: Record<string, unknown>) => unknown) => rows.flatMap((row) => {
    const label = text(title(row), 200)
    return label ? [{ title: label, url: url(row.url), domain: string(row.domain) ?? string(row.source) }] : []
  })
  if (type === "ai_overview") {
    const references = [...list(item.references), ...list(item.items).flatMap((element) => list(element.references))]
    const seen = new Set<string>()
    return named(references, (r) => r.title ?? r.domain ?? r.source).filter((r) => {
      const key = r.url ?? r.title
      return seen.has(key) ? false : (seen.add(key), true)
    })
  }
  if (type === "people_also_ask") return list(item.items).flatMap((q) => {
    const expanded = list(q.expanded_element)[0] ?? {}
    const title = text(q.title, 200)
    return title ? [{ title, url: url(expanded.url), domain: string(expanded.domain) }] : []
  })
  if (type === "related_searches" || type === "people_also_search") {
    return (Array.isArray(item.items) ? item.items : []).flatMap((v) => text(v, 120) ? [{ title: text(v, 120)! }] : [])
  }
  if (type === "images") return named(list(item.items), (r) => r.alt ?? r.title)
  return named(list(item.items), (r) => r.title)
}

/** Every block of the results page in order, with one local pack per run of places. */
function serpBlocks(items: Record<string, unknown>[]): SerpBlock[] {
  const blocks: SerpBlock[] = []
  for (const item of items) {
    const raw = string(item.type) ?? "other"
    const type = SERP_ALIASES[raw] ?? "other"
    const rank = number(item.rank_absolute)
    if (type === "local_pack" && raw === "local_pack") {
      const place = { title: text(item.title, 200) ?? "Unnamed place", url: url(item.url), domain: string(item.domain),
        rating: number(record(item.rating).value), votes: number(record(item.rating).votes_count) }
      const last = blocks.at(-1)
      if (last?.type === "local_pack") { last.items = [...(last.items ?? []), place]; continue }
      blocks.push({ type, rank, items: [place] })
      continue
    }
    const items = blockItems(type, item).slice(0, 12)
    blocks.push({
      type, rank, ...(type === "other" ? { rawType: raw.slice(0, 40) } : {}),
      position: type === "organic" ? number(item.rank_group) : null,
      title: text(item.title, 200), url: url(item.url), domain: string(item.domain),
      description: text(item.description) ?? (type === "ai_overview" ? text(list(item.items)[0]?.text) : null),
      ...(items.length ? { items } : {}),
    })
  }
  return blocks.filter((b) => b.type in SERP_BLOCKS)
}

export function normalizeResults(kind: ResearchKind, value: unknown): ResearchResult {
  if (value === undefined || value === null) return { rows: [], total: 0 }
  const data = record(value)
  if (data.items !== null && !Array.isArray(data.items)) throw new DataForSeoError("The provider returned an unsupported result format.")
  const items = (Array.isArray(data.items) ? data.items : []).map(record)
  const rows = items.flatMap<ResearchRow>((item) => {
    if (kind === "keywords") return keywordRow(item)
    if (kind === "serp") {
      if (item.type !== "organic") return []
      return [{ label: string(item.title) ?? string(item.domain) ?? "Untitled result", url: url(item.url),
        position: number(item.rank_group), description: string(item.description), observedAt: string(data.datetime) }]
    }
    if (kind === "competitors") {
      if (!string(item.domain)) return []
      const organic = record(record(item.full_domain_metrics).organic)
      const top10 = ["pos_1", "pos_2_3", "pos_4_10"].map((key) => number(organic[key]))
      return [{ label: string(item.domain)!, url: url(`https://${item.domain}`), intersections: number(item.intersections),
        estimatedTraffic: number(organic.etv), avgPosition: number(item.avg_position), keywords: number(organic.count),
        top10: top10.every((v) => v === null) ? null : top10.reduce<number>((total, v) => total + (v ?? 0), 0) }]
    }
    return [{ label: string(item.domain_from) ?? "Unknown source", url: url(item.url_to), sourceUrl: url(item.url_from),
      anchor: string(item.anchor), dofollow: typeof item.dofollow === "boolean" ? item.dofollow : null, observedAt: string(item.last_seen),
      title: text(item.page_from_title, 200), domainRank: number(item.domain_from_rank), firstSeen: string(item.first_seen),
      isNew: typeof item.is_new === "boolean" ? item.is_new : null, linkType: string(item.item_type),
      textBefore: text(item.text_pre, 160), textAfter: text(item.text_post, 160) }]
  })
  const result: ResearchResult = { rows, total: number(data.total_count) }
  if (kind === "keywords") result.keywords = keywordSummary(data)
  if (kind === "serp") result.serp = { resultsCount: number(data.se_results_count), checkUrl: url(data.check_url), blocks: serpBlocks(items) }
  return result
}

export async function fetchResearch(credentials: ApiCredentials, input: ResearchInput, tag: string) {
  const { path, payload } = buildRequest(input)
  const response = await request(credentials, path, { ...payload, tag })
  try {
    return { ...response, result: normalizeResults(input.kind, response.result) }
  } catch {
    throw new DataForSeoError("DataForSEO returned data Athena could not read. The reported charge has been recorded.", response.costMicros)
  }
}

/* ------------------------------------------------------------------ */
/* AI search                                                           */
/* ------------------------------------------------------------------ */

/** Adds charges that are each known, or null as soon as one is not. */
const addCosts = (costs: (number | null)[]) => costs.some((c) => c === null) ? null : costs.reduce<number>((t, c) => t + (c ?? 0), 0)

/**
 * How visible a domain is in AI answers: DataForSEO's totals by platform and
 * source, and the questions whose answers mention it. Two paid calls.
 */
export async function fetchAiVisibility(credentials: ApiCredentials, input: ResearchInput, tag: string) {
  const domain = input.target.replace(/^www\./, "")
  const base = {
    target: [{ domain, search_filter: "include", include_subdomains: true }],
    location_code: input.locationCode, language_code: input.languageCode, tag,
  }
  const metrics = await request(credentials, "ai_optimization/llm_mentions/target_metrics/live", base)
  let mentions: Awaited<ReturnType<typeof request>>
  try {
    mentions = await request(credentials, "ai_optimization/llm_mentions/search_mentions/live", {
      ...base, limit: input.limit, order_by: ["ai_search_volume,desc"],
    })
  } catch (error) {
    const cost = error instanceof DataForSeoError ? addCosts([metrics.costMicros, error.costMicros]) : null
    throw new DataForSeoError(error instanceof DataForSeoError ? error.message : "DataForSEO did not finish the search.", cost)
  }
  const costMicros = addCosts([metrics.costMicros, mentions.costMicros])
  try {
    return { result: normalizeAiVisibility(domain, metrics.result, mentions.result), costMicros, taskId: mentions.taskId }
  } catch {
    throw new DataForSeoError("DataForSEO returned data Athena could not read. The reported charge has been recorded.", costMicros)
  }
}

export function normalizeAiVisibility(domain: string, metricsValue: unknown, mentionsValue: unknown): ResearchResult {
  const aggregated = record(record(metricsValue).aggregated_metrics)
  const total = record(aggregated.total)
  const breakdown = (key: string) => list(aggregated[key]).flatMap((row) => {
    const name = string(row.key)
    const count = number(row.mentions)
    return name && count !== null ? [{ key: name, mentions: count, aiSearchVolume: number(row.ai_search_volume) }] : []
  })
  const ai: AiVisibilitySummary = {
    mentions: number(total.mentions),
    aiSearchVolume: number(total.ai_search_volume),
    platforms: breakdown("platform"),
    sources: breakdown("sources_domain").filter((row) => !belongsTo(row.key, domain)).slice(0, 12)
      .map(({ key, mentions }) => ({ key, mentions })),
  }
  const data = record(mentionsValue)
  const rows = list(data.items).flatMap<ResearchRow>((item) => {
    const question = text(item.question, 300)
    if (!question) return []
    const sources = list(item.sources)
    const own = sources.find((source) => belongsTo(string(source.url) ?? string(source.domain), domain))
    const others = [...new Set(sources.map((source) => hostOf(string(source.domain) ?? string(source.url)))
      .filter((host): host is string => Boolean(host) && !belongsTo(host, domain)))].slice(0, 5)
    const trend = list(item.monthly_searches)
      .map((m) => ({ at: (number(m.year) ?? 0) * 12 + (number(m.month) ?? 0), volume: number(m.search_volume) }))
      .filter((m) => m.at > 0 && m.volume !== null).sort((a, b) => a.at - b.at).slice(-12).map((m) => m.volume!)
    return [{
      label: question, url: own ? url(own.url) : null, volume: number(item.ai_search_volume),
      description: text(item.answer, 400), observedAt: string(item.last_response_at),
      platform: string(item.platform), cited: Boolean(own), sourceDomains: others,
      trend: trend.length > 1 ? trend : null,
    }]
  })
  return { rows, total: number(data.total_count), ai }
}

const MODEL_PREFERENCE: Record<AiPlatformId, RegExp[]> = {
  chatgpt: [/^gpt-4\.1-mini$/, /^gpt-4o-mini$/, /^gpt-5-mini$/, /mini/, /^gpt-4o$/],
  claude: [/haiku/, /sonnet/],
  gemini: [/flash(?!.*lite)/, /flash/, /pro/],
  perplexity: [/^sonar$/, /^sonar-pro$/, /sonar/],
}
const MODEL_FALLBACK: Record<AiPlatformId, string> = {
  chatgpt: "gpt-4.1-mini", claude: "claude-sonnet-4-0", gemini: "gemini-2.5-flash", perplexity: "sonar",
}

/**
 * The model to ask: a fast, low-cost one that can search the web, since
 * citations only come from answers that searched. Listing models is free.
 */
export async function pickAiModel(credentials: ApiCredentials, platform: AiPlatformId) {
  const api = AI_PLATFORMS.find((p) => p.id === platform)!.api
  try {
    const { results } = await request(credentials, `ai_optimization/${api}/llm_responses/models`)
    const models = results.map(record).filter((m) => string(m.model_name) && m.web_search_supported !== false && m.reasoning !== true)
      .map((m) => string(m.model_name)!)
    for (const pattern of MODEL_PREFERENCE[platform]) {
      const match = models.find((name) => pattern.test(name))
      if (match) return match
    }
    return models[0] ?? MODEL_FALLBACK[platform]
  } catch {
    return MODEL_FALLBACK[platform]
  }
}

/** Asks one assistant a question with web search on and reads its citations. */
export async function askAi(credentials: ApiCredentials, platform: AiPlatformId, question: string, domain: string, model: string, tag: string): Promise<AiAnswer> {
  const api = AI_PLATFORMS.find((p) => p.id === platform)!.api
  const response = await request(credentials, `ai_optimization/${api}/llm_responses/live`, {
    user_prompt: question.slice(0, 500), model_name: model, max_output_tokens: 1024, tag,
    // Perplexity always searches the web; the others only when asked to.
    ...(platform === "perplexity" ? {} : { web_search: true }),
  })
  try {
    return { ...normalizeAiAnswer(platform, response.result, domain), costMicros: response.costMicros }
  } catch {
    throw new DataForSeoError("DataForSEO returned an answer Athena could not read. The reported charge has been recorded.", response.costMicros)
  }
}

export function normalizeAiAnswer(platform: AiPlatformId, value: unknown, domain: string): Omit<AiAnswer, "costMicros"> {
  const data = record(value)
  const items = list(data.items)
  const sections = items.flatMap((item) => list(item.sections))
  const answer = sections.map((section) => string(section.text)).filter(Boolean).join("\n\n") ||
    items.map((item) => string(item.text)).filter(Boolean).join("\n\n")
  const seen = new Set<string>()
  const citations = [
    ...sections.flatMap((section) => list(section.annotations)),
    ...items.flatMap((item) => list(item.annotations)),
    ...list(data.search_results),
  ].flatMap((source) => {
    const link = url(source.url) ?? url(source.direct_url)
    if (!link || seen.has(link)) return []
    seen.add(link)
    return [{ url: link, title: text(source.title, 200) }]
  })
  const index = citations.findIndex((c) => belongsTo(c.url, domain))
  const others = [...new Set(citations.map((c) => hostOf(c.url)).filter((h): h is string => Boolean(h) && !belongsTo(h, domain)))]
  return {
    platform, model: string(data.model_name), text: answer.slice(0, 3000),
    citations: citations.slice(0, 20), cited: index >= 0, position: index >= 0 ? index + 1 : null,
    citedUrl: index >= 0 ? citations[index].url : null, others: others.slice(0, 8),
  }
}

/** Google's results page for one keyword, with its AI Overview loaded in full. */
export async function fetchAiOverview(credentials: ApiCredentials, input: ResearchInput, tag: string) {
  const response = await request(credentials, "serp/google/organic/live/advanced", {
    location_code: input.locationCode, language_code: input.languageCode,
    keyword: input.target.replace(/%/g, "%25").replace(/\+/g, "%2B"),
    device: "desktop", depth: 10, max_crawl_pages: 1, load_async_ai_overview: true, tag,
  })
  try {
    return { result: { rows: [], total: null, overview: normalizeAiOverview(response.result, input.domain ?? "") } as ResearchResult, costMicros: response.costMicros, taskId: response.taskId }
  } catch {
    throw new DataForSeoError("DataForSEO returned data Athena could not read. The reported charge has been recorded.", response.costMicros)
  }
}

export function normalizeAiOverview(value: unknown, domain: string): AiOverviewCheck {
  const items = list(record(value).items)
  const overview = items.find((item) => item.type === "ai_overview")
  const references = overview
    ? [...list(overview.references), ...list(overview.items).flatMap((element) => list(element.references))]
    : []
  const links = references.map((r) => url(r.url) ?? (string(r.domain) ? `https://${string(r.domain)}/` : null)).filter((v): v is string => Boolean(v))
  const own = links.find((link) => belongsTo(link, domain)) ?? null
  const organic = items.find((item) => item.type === "organic" && belongsTo(string(item.url) ?? string(item.domain), domain))
  return {
    present: Boolean(overview),
    cited: Boolean(own),
    citedUrl: own,
    sources: [...new Set(links.map(hostOf).filter((h): h is string => Boolean(h)))].slice(0, 10),
    organicPosition: organic ? number(organic.rank_group) : null,
  }
}
