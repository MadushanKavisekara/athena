import { z } from "zod"

export const RESEARCH_KINDS = {
  keywords: "Ranked keywords",
  competitors: "Competing domains",
  serp: "Search results",
  backlinks: "Backlinks",
  ai_visibility: "AI visibility",
  ai_answers: "AI answers",
  ai_overviews: "Google AI Overviews",
} as const
export type ResearchKind = keyof typeof RESEARCH_KINDS
/** Collections opened in an Explorer. The others feed the tracker and Keywords. */
export const EXPLORER_KINDS = ["keywords", "competitors", "serp", "backlinks", "ai_visibility"] as const
export type ExplorerKind = (typeof EXPLORER_KINDS)[number]

/** The assistants Athena can ask through DataForSEO, keyed by the tracker's ids. */
export const AI_PLATFORMS = [
  { id: "chatgpt", name: "ChatGPT", api: "chat_gpt" },
  { id: "claude", name: "Claude", api: "claude" },
  { id: "gemini", name: "Gemini", api: "gemini" },
  { id: "perplexity", name: "Perplexity", api: "perplexity" },
] as const
export type AiPlatformId = (typeof AI_PLATFORMS)[number]["id"]

/**
 * DataForSEO's published rates, used when the account's own price list does
 * not include these tools. An AI answer costs a small fee plus whatever the AI
 * company charges for it, so each answer reserves a ceiling and the real
 * charge from the response is what gets recorded.
 */
export const AI_ANSWER_CEILING = 0.025
export const DEFAULT_AI_PRICES: ResearchPrices = {
  // Two calls (totals and questions) at $0.10 each, plus $0.001 a question.
  ai_visibility: [{ cost_type: "per_request", cost: 0.2 }, { cost_type: "per_result", cost: 0.001 }],
  ai_answers: [{ cost_type: "per_result", cost: AI_ANSWER_CEILING }],
  // One results page with Google's AI Overview loaded in full.
  ai_overviews: [{ cost_type: "per_result", cost: 0.004 }],
}

export const MARKETS = [
  { code: 2840, name: "United States" },
  { code: 2826, name: "United Kingdom" },
  { code: 2124, name: "Canada" },
  { code: 2036, name: "Australia" },
  { code: 2356, name: "India" },
  { code: 2144, name: "Sri Lanka" },
  { code: 2276, name: "Germany" },
  { code: 2250, name: "France" },
  { code: 2724, name: "Spain" },
] as const
export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "de", name: "German" },
  { code: "fr", name: "French" },
  { code: "es", name: "Spanish" },
] as const

export function safeWebUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
      ? url.href : null
  } catch { return null }
}

function normalizeTarget(value: string) {
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
  if (!safeWebUrl(url.href) || !url.hostname.includes(".") || url.port || /[\s:]/.test(url.hostname)) {
    throw new Error("Enter a public domain or page URL.")
  }
  url.hash = ""
  return url.pathname === "/" && !url.search ? url.hostname.toLowerCase() : url.href
}

export const researchInputSchema = z.object({
  kind: z.enum(EXPLORER_KINDS),
  target: z.string().trim().min(1, "Enter a domain, page or keyword.").max(700),
  locationCode: z.coerce.number().refine((v) => MARKETS.some((m) => m.code === v), "Choose a supported market."),
  languageCode: z.enum(["en", "de", "fr", "es"]),
  device: z.enum(["desktop", "mobile"]),
  limit: z.coerce.number().int().min(10).max(500),
  /** Backlinks only. Older collections have no mode and list every link. */
  mode: z.enum(["one_per_domain", "as_is"]).optional(),
}).transform((input, ctx): ResearchInput => {
  try {
    if (input.kind === "serp") {
      // Advanced search operators can multiply the provider's charge.
      if (input.target.includes(":")) throw new Error("Use a plain keyword without search operators.")
      return { ...input, limit: 10, mode: undefined }
    }
    const target = normalizeTarget(input.target)
    if ((input.kind === "competitors" || input.kind === "ai_visibility") && target.includes("/")) {
      throw new Error("This research needs a domain, not a page URL.")
    }
    const mode = input.kind === "backlinks" ? input.mode ?? "one_per_domain" : undefined
    return { ...input, target, device: "desktop", mode }
  } catch (error) {
    ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : "Invalid target." })
    return z.NEVER
  }
})
export type ResearchInput = {
  kind: ResearchKind
  target: string
  locationCode: number
  languageCode: (typeof LANGUAGES)[number]["code"]
  device: "desktop" | "mobile"
  limit: number
  mode?: "one_per_domain" | "as_is"
  /** AI answers only: the assistants asked. */
  platforms?: AiPlatformId[]
  /** AI answers and AI Overviews: the website looked for in the answer. */
  domain?: string
}
export const SEARCH_INTENTS = ["informational", "commercial", "transactional", "navigational"] as const
export type SearchIntent = (typeof SEARCH_INTENTS)[number]

/**
 * One saved result row. Fields after `observedAt` were added in October 2026,
 * so collections saved before then lack them and show a dash.
 */
export type ResearchRow = {
  label: string
  url: string | null
  sourceUrl?: string | null
  position?: number | null
  volume?: number | null
  cpc?: number | null
  difficulty?: number | null
  intersections?: number | null
  estimatedTraffic?: number | null
  anchor?: string | null
  dofollow?: boolean | null
  description?: string | null
  observedAt?: string | null
  /** Keywords: main search intent. */
  intent?: SearchIntent | null
  /** Keywords: places moved since the provider's previous check. Positive is up. */
  positionChange?: number | null
  /** Keywords: first seen ranking in the provider's latest check. */
  isNew?: boolean | null
  /** Keywords: monthly search volume, oldest first, up to 12 months. */
  trend?: number[] | null
  /** Competitors: the competitor's average position on shared keywords. */
  avgPosition?: number | null
  /** Competitors: every keyword the competitor ranks for. */
  keywords?: number | null
  /** Competitors: the competitor's keywords in positions 1 to 10. */
  top10?: number | null
  /** Backlinks: title of the linking page. */
  title?: string | null
  /** Backlinks: the provider's 0 to 1000 rank of the linking site. */
  domainRank?: number | null
  firstSeen?: string | null
  /** Backlinks: anchor, image, redirect, canonical and so on. */
  linkType?: string | null
  textBefore?: string | null
  textAfter?: string | null
  /** AI visibility: chat_gpt or google (AI Overviews). */
  platform?: string | null
  /** AI visibility: the website is one of the answer's sources, not only named. */
  cited?: boolean | null
  /** AI visibility: other websites the answer drew on, most prominent first. */
  sourceDomains?: string[] | null
}

/** One assistant's answer to a tracked question. */
export type AiAnswer = {
  platform: AiPlatformId
  model: string | null
  /** The answer, shortened for display. */
  text: string
  /** Web pages the answer cited, in order. */
  citations: { url: string; title: string | null }[]
  cited: boolean
  /** 1-based place of the website among the cited pages. */
  position: number | null
  citedUrl: string | null
  /** Other websites cited, most prominent first. */
  others: string[]
  costMicros: number | null
  error?: string
}

export type AiVisibilitySummary = {
  mentions: number | null
  aiSearchVolume: number | null
  platforms: { key: string; mentions: number; aiSearchVolume: number | null }[]
  /** Websites the answers drew on most. */
  sources: { key: string; mentions: number }[]
}

export type AiOverviewCheck = {
  present: boolean
  cited: boolean
  citedUrl: string | null
  /** Websites the overview cited, in order. */
  sources: string[]
  /** The website's place among ordinary results, if it ranks on page one. */
  organicPosition: number | null
}

/** Keywords in each position range, from the provider's domain totals. */
export type PositionBuckets = { p1: number; p2_3: number; p4_10: number; p11_20: number; p21_100: number }
export type KeywordSummary = {
  keywords: number | null
  traffic: number | null
  buckets: PositionBuckets | null
  up: number | null
  down: number | null
  new: number | null
  lost: number | null
}

export const SERP_BLOCKS = {
  ai_overview: "AI Overview",
  featured_snippet: "Featured snippet",
  answer_box: "Answer box",
  local_pack: "Local pack",
  people_also_ask: "People also ask",
  organic: "Organic",
  paid: "Ad",
  video: "Videos",
  images: "Images",
  top_stories: "Top stories",
  shopping: "Shopping",
  knowledge_graph: "Knowledge panel",
  related_searches: "Related searches",
  people_also_search: "People also search",
  other: "Other",
} as const
export type SerpBlockType = keyof typeof SERP_BLOCKS
export type SerpBlockItem = { title: string; url?: string | null; domain?: string | null; rating?: number | null; votes?: number | null }
/** One block of the results page, in the order Google showed it. */
export type SerpBlock = {
  type: SerpBlockType
  /** The provider's original type name, kept for blocks shown as "Other". */
  rawType?: string
  /** Order on the whole page, counting every block. */
  rank: number | null
  /** Organic only: position among organic results. */
  position?: number | null
  title?: string | null
  url?: string | null
  domain?: string | null
  description?: string | null
  items?: SerpBlockItem[]
}
export type SerpSummary = { resultsCount: number | null; checkUrl: string | null; blocks: SerpBlock[] }

export type ResearchResult = {
  rows: ResearchRow[]
  total: number | null
  keywords?: KeywordSummary
  serp?: SerpSummary
  ai?: AiVisibilitySummary
  answers?: AiAnswer[]
  overview?: AiOverviewCheck
}
export type PriceRule = { cost_type: string; cost: number }
export type ResearchPrices = Partial<Record<ResearchKind, PriceRule[]>>
export type ResearchView = {
  search: string; sort: string; direction: "asc" | "desc"; pageUrl: string
  /** Each report's own filters, such as a position range or link type. */
  filters?: Record<string, string>
}
export type ConnectionSummary = {
  connected: boolean
  login: string | null
  balance: number | null
  dailyLimitMicros: number
  usedMicros: number
  checkedAt: string | null
  available: ResearchKind[]
  /** Last checked rates, so a page can show a price before a search. */
  prices: ResearchPrices
}

/**
 * The most a collection can cost under these rates: the per-request fee plus
 * every requested row, even if fewer come back. Null when rates are missing
 * or in a form Athena does not understand.
 */
export function estimateCost(rules: PriceRule[] | undefined, limit: number): number | null {
  if (!rules?.length || rules.some((r) => !["per_request", "per_result"].includes(r.cost_type) || !Number.isFinite(r.cost) || r.cost < 0)) return null
  return Math.ceil(rules.reduce((total, rule) => total + rule.cost * (rule.cost_type === "per_result" ? limit : 1), 0) * 1_000_000)
}
/** "$1.00", or "$0.0125" when a cost is a fraction of a cent. */
export const money = (micros: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(micros / 1_000_000)

/** The host of a URL or domain, without www., for matching a website. */
export function hostOf(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, "")
  } catch { return null }
}

/** Whether a URL or domain belongs to the website (its subdomains count). */
export function belongsTo(value: string | null | undefined, domain: string) {
  const host = hostOf(value), site = hostOf(domain)
  return Boolean(host && site && (host === site || host.endsWith(`.${site}`)))
}
