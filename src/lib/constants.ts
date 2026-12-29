/* ------------------------------------------------------------------ */
/* Channels: the "separate lines"                                      */
/* ------------------------------------------------------------------ */

export const CHANNELS = [
  {
    id: "organic_search",
    name: "Organic Search",
    description: "Google organic results, from Search Console, GA4 and PostHog.",
    color: "blue",
    sortOrder: 0,
  },
  {
    id: "ai_search",
    name: "AI Search",
    description:
      "Referrals from AI assistants: ChatGPT, Perplexity, Claude, Gemini, Copilot.",
    color: "violet",
    sortOrder: 1,
  },
  {
    id: "bing_search",
    name: "Bing Search",
    description: "Bing organic results, from Bing Webmaster Tools.",
    color: "cyan",
    sortOrder: 2,
  },
] as const

export type ChannelId = (typeof CHANNELS)[number]["id"]

/* ------------------------------------------------------------------ */
/* Content and keywords                                               */
/* ------------------------------------------------------------------ */

export const CONTENT_STATUSES = [
  { id: "planned", label: "Planned" },
  { id: "research", label: "Research" },
  { id: "writing", label: "Writing" },
  { id: "review", label: "Review" },
  { id: "published", label: "Published" },
] as const

export type ContentStatus = (typeof CONTENT_STATUSES)[number]["id"]

export const CONTENT_KINDS = [
  { id: "new", label: "New article" },
  { id: "refresh", label: "Refresh" },
] as const

/** Longest notes a blog can hold: room for a full brief. */
export const NOTES_MAX = 10_000

export const KEYWORD_PRIORITIES = [
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
] as const

export const KEYWORD_INTENTS = [
  { id: "informational", label: "Informational" },
  { id: "commercial", label: "Commercial" },
  { id: "transactional", label: "Transactional" },
  { id: "navigational", label: "Navigational" },
] as const

/* ------------------------------------------------------------------ */
/* Metrics                                                             */
/* ------------------------------------------------------------------ */

export type MetricDef = {
  key: string
  label: string
  channel: ChannelId
  /** Average position improves as it falls. */
  lowerIsBetter?: boolean
  /** Ratios can't be summed across days. They get recomputed or averaged. */
  aggregation: "sum" | "avg" | "derived"
  format: "number" | "percent" | "position"
  help?: string
}

export const METRICS: MetricDef[] = [
  {
    key: "clicks",
    label: "Clicks",
    channel: "organic_search",
    aggregation: "sum",
    format: "number",
    help: "Clicks from Google search results (Search Console).",
  },
  {
    key: "impressions",
    label: "Impressions",
    channel: "organic_search",
    aggregation: "sum",
    format: "number",
    help: "Times a result for this site appeared in search.",
  },
  {
    key: "ctr",
    label: "CTR",
    channel: "organic_search",
    aggregation: "derived",
    format: "percent",
    help: "Clicks ÷ impressions. Recomputed from totals, never averaged.",
  },
  {
    key: "position",
    label: "Avg. position",
    channel: "organic_search",
    lowerIsBetter: true,
    aggregation: "avg",
    format: "position",
    help: "Impression-weighted average ranking position.",
  },
  {
    key: "sessions",
    label: "Organic sessions",
    channel: "organic_search",
    aggregation: "sum",
    format: "number",
    help: "Visits that arrived from search results, from Google Analytics or PostHog.",
  },
  {
    key: "conversions",
    label: "Organic conversions",
    channel: "organic_search",
    aggregation: "sum",
    format: "number",
  },
  {
    key: "ai_sessions",
    label: "AI sessions",
    channel: "ai_search",
    aggregation: "sum",
    format: "number",
    help: "Sessions referred by an AI assistant. Undercounts, so see the note on the AI Search page.",
  },
  {
    key: "ai_engaged_sessions",
    label: "AI engaged sessions",
    channel: "ai_search",
    aggregation: "sum",
    format: "number",
  },
  {
    key: "ai_conversions",
    label: "AI conversions",
    channel: "ai_search",
    aggregation: "sum",
    format: "number",
  },
  // Bing lives in its own channel with prefixed keys. Pages that read every
  // channel at once (the Overview) key cells by metric, so reusing "clicks"
  // would let a Bing figure overwrite a Google one on the same day.
  {
    key: "bing_clicks",
    label: "Bing clicks",
    channel: "bing_search",
    aggregation: "sum",
    format: "number",
    help: "Clicks from Bing search results (Bing Webmaster Tools).",
  },
  {
    key: "bing_impressions",
    label: "Bing impressions",
    channel: "bing_search",
    aggregation: "sum",
    format: "number",
    help: "Times a result for this site appeared in Bing.",
  },
  {
    key: "bing_ctr",
    label: "Bing CTR",
    channel: "bing_search",
    aggregation: "derived",
    format: "percent",
    help: "Bing clicks ÷ Bing impressions. Recomputed from totals, never averaged.",
  },
]

/** Ratios recomputed from summed parts: [numerator, denominator]. */
export const DERIVED_RATIOS: Record<string, [string, string]> = {
  ctr: ["clicks", "impressions"],
  bing_ctr: ["bing_clicks", "bing_impressions"],
}

export const METRIC_BY_KEY = Object.fromEntries(
  METRICS.map((m) => [m.key, m]),
) as Record<string, MetricDef>

/* ------------------------------------------------------------------ */
/* AI assistants                                                       */
/* ------------------------------------------------------------------ */

export const AI_SOURCES = [
  { id: "chatgpt", name: "ChatGPT", color: "#10a37f" },
  { id: "perplexity", name: "Perplexity", color: "#20808d" },
  { id: "gemini", name: "Gemini", color: "#4285f4" },
  { id: "claude", name: "Claude", color: "#d97757" },
  { id: "copilot", name: "Copilot", color: "#7b83eb" },
  { id: "grok", name: "Grok", color: "#111827" },
  { id: "other", name: "Other AI", color: "#9a988f" },
] as const

export type AiSourceId = (typeof AI_SOURCES)[number]["id"]

/**
 * Referrer hostname -> assistant. Editable in Settings.
 *
 * We classify these ourselves using editable rules. The list of recognized
 * referrers in GA4's default channel is maintained separately by Google.
 */
export const DEFAULT_AI_REFERRER_PATTERNS: Record<AiSourceId, string[]> = {
  chatgpt: ["chatgpt.com", "chat.openai.com"],
  perplexity: ["perplexity.ai", "www.perplexity.ai"],
  gemini: ["gemini.google.com", "bard.google.com"],
  claude: ["claude.ai"],
  copilot: ["copilot.microsoft.com", "bing.com/chat"],
  grok: ["grok.com", "x.ai"],
  other: ["deepseek.com", "you.com", "meta.ai", "poe.com", "phind.com"],
}

/* ------------------------------------------------------------------ */
/* Sources & provenance                                                */
/* ------------------------------------------------------------------ */

export const SOURCES = {
  gsc: { label: "Search Console", short: "GSC", color: "blue" },
  ga4: { label: "Google Analytics", short: "GA4", color: "amber" },
  bing: { label: "Bing Webmaster Tools", short: "Bing", color: "cyan" },
  posthog: { label: "PostHog", short: "PostHog", color: "amber" },
  csv: { label: "CSV import", short: "CSV", color: "emerald" },
  manual: { label: "Entered manually", short: "Manual", color: "gray" },
} as const

export type SourceId = keyof typeof SOURCES

/** Higher wins when two sources supply the same cell. Manual always wins. */
export const SOURCE_PRIORITY: Record<SourceId, number> = {
  manual: 100,
  csv: 50,
  gsc: 10,
  ga4: 10,
  bing: 10,
  // Below GA4, so a site with both keeps Google Analytics' numbers.
  posthog: 9,
}

export const ANNOTATION_TYPES = {
  algo_update: { label: "Algorithm update", color: "red" },
  content_publish: { label: "Content published", color: "emerald" },
  migration: { label: "Migration / release", color: "amber" },
  campaign: { label: "Campaign", color: "blue" },
  technical: { label: "Technical change", color: "violet" },
  other: { label: "Other", color: "gray" },
} as const

export type AnnotationType = keyof typeof ANNOTATION_TYPES

/** Search Console finalises data ~3 days back; don't present today as zero. */
export const GSC_DATA_LAG_DAYS = 3

/** Search Console permanently deletes anything older. Our DB is the archive. */
export const GSC_RETENTION_MONTHS = 16
