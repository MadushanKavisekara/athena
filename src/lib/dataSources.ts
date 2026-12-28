/**
 * One definition per connectable data point, used by both the setup dialog and
 * Settings, Integrations. They render from the same list so the two
 * can never drift: a field added here shows up in both places.
 */
export type SourceField = {
  key: string
  label: string
  placeholder?: string
  help?: string
  type: "text" | "select"
  options?: { value: string; label: string }[]
}

export type SourceCategory = "search" | "analytics" | "research"

/** How Settings, Integrations groups the sources, in this order. */
export const SOURCE_CATEGORIES: { id: SourceCategory; title: string; description: string }[] = [
  { id: "search", title: "Search engines", description: "Clicks, impressions and rankings straight from Google and Bing." },
  { id: "analytics", title: "Website analytics", description: "Visits from search and from AI assistants. Connect one or both." },
  { id: "research", title: "SEO data", description: "Keyword, competitor and backlink data from paid tools." },
]

export type DataSourceDef = {
  id: string
  name: string
  category: SourceCategory
  /** One line, shown as the step subtitle. */
  tagline: string
  /** What connecting it actually gets you. */
  provides: string[]
  /** The honest cost of skipping. No vague "some features may not work". */
  skipConsequence: string
  /** How the data actually arrives. */
  mode: "oauth" | "apikey" | "csv" | "manual"
  modeNote: string
  fields: SourceField[]
  /** Where in the app this source shows up. */
  affects: string
  /** Safe presence marker for credentials stored outside workspace columns. */
  credentialMarker?: string
}

export const DATA_SOURCES: DataSourceDef[] = [
  {
    id: "gsc",
    name: "Google Search Console",
    category: "search",
    tagline: "The backbone of the Organic Search line.",
    provides: [
      "Clicks, impressions, CTR and average position",
      "Per-query and per-page breakdowns",
      "Up to 16 months of history on the first sync",
    ],
    skipConsequence:
      "The Organic Search page shows only what you import or type in. You can connect it later without losing anything.",
    mode: "oauth",
    modeNote:
      "Free. Sign in to Google once and pick your site from a list. Athena only reads it.",
    affects: "Overview · Organic Search",
    fields: [
      {
        key: "gscProperty",
        label: "Property",
        placeholder: "sc-domain:example.com",
        help: "Domain properties look like sc-domain:example.com; URL prefixes look like https://example.com/. Copy it from the property picker in Search Console.",
        type: "text",
      },
    ],
  },
  {
    id: "ga4",
    name: "Google Analytics 4",
    category: "analytics",
    tagline: "Sessions, conversions, and the referrers behind AI Search.",
    provides: [
      "Organic sessions and conversions",
      "Referrer data used to classify AI assistant traffic",
      "Landing pages receiving AI referrals",
    ],
    skipConsequence:
      "The AI Search line falls back to manual entry, and organic sessions and conversions stay empty. Search Console still covers clicks and rankings.",
    mode: "oauth",
    modeNote:
      "Free and optional. Connect it from Settings, Integrations once Search Console is set up.",
    affects: "Overview · Organic Search · AI Search",
    fields: [
      {
        key: "ga4PropertyId",
        label: "Property ID",
        placeholder: "312445678",
        help: "The numeric id from GA4 Admin → Property details. Not the measurement ID (G-XXXXXXX).",
        type: "text",
      },
    ],
  },
  {
    id: "posthog",
    name: "PostHog",
    category: "analytics",
    tagline: "Visitors, bookings and recordings, from your PostHog project.",
    provides: [
      "Visitors, where they came from and what they read",
      "Bookings, with the visit behind each one",
      "Recordings of visits, played inside Athena",
      "Daily visits that arrived from search results",
      "Visits referred by ChatGPT, Perplexity, Gemini, Claude and others",
      "The pages AI assistants send people to",
      "Up to 16 months of history on the first sync",
    ],
    skipConsequence:
      "Visitors, Journeys, Bookings and Recordings stay empty. Visits from search and AI assistants come only from Google Analytics, if it's connected.",
    mode: "apikey",
    modeNote:
      "Free with PostHog Cloud. Needs your project ID and a personal API key with the Query Read and Session recording Read permissions. Athena only reads.",
    affects: "Visitors · Journeys · Bookings · Recordings · Overview · Organic Search · AI Search",
    fields: [],
    credentialMarker: "posthogConnection",
  },
  {
    id: "bing",
    name: "Bing Webmaster Tools",
    category: "search",
    tagline: "Clicks, impressions and searches from Bing.",
    provides: [
      "Daily Bing clicks and impressions",
      "Weekly searches and pages, with average position",
      "About six months of history on the first sync",
    ],
    skipConsequence:
      "The Bing view on Organic Search stays empty. Google figures are not affected.",
    mode: "apikey",
    modeNote:
      "Free. Needs one API key from Bing Webmaster Tools, which works for every site on your Bing account.",
    affects: "Overview · Organic Search",
    fields: [
      {
        key: "bingSiteUrl",
        label: "Site",
        placeholder: "https://example.com/",
        help: "The site exactly as it appears in Bing Webmaster Tools. Once your API key is saved, pick it from the list below instead of typing.",
        type: "text",
      },
    ],
  },
  {
    id: "dataforseo",
    name: "DataForSEO",
    category: "research",
    tagline: "Research, plus checks of what AI assistants say about you.",
    provides: ["Ranked keywords, competing domains, backlinks and Google results", "AI citation checks in ChatGPT, Claude, Gemini and Perplexity", "AI Visibility and Google AI Overview tracking", "The most each request can cost, shown before it runs"],
    skipConsequence: "Saved Research remains available, but the Explorers and AI checks cannot collect new data. You can still log AI citations by hand.",
    mode: "apikey",
    modeNote: "Connect your API login and API password after creating the workspace. Collection uses your prepaid DataForSEO balance and starts only after you review an estimate.",
    fields: [],
    credentialMarker: "dataforseoConnection",
    affects: "Research · AI Search · Keywords",
  },
  {
    id: "rank",
    name: "Rank tracking & backlinks",
    category: "research",
    tagline: "Keyword positions and referring domains.",
    provides: [
      "Tracked keyword positions over time",
      "Referring domains and total backlinks",
      "Column mapping tuned to your provider's export format",
    ],
    skipConsequence:
      "The Keywords and Backlinks pages stay empty until you import a CSV. Nothing else is affected.",
    mode: "csv",
    modeNote:
      "Track rankings in another tool? Pick it here, and Athena will read its exports correctly when you upload them.",
    affects: "Keywords · Backlinks",
    fields: [
      {
        key: "rankProvider",
        label: "Where do your exports come from?",
        type: "select",
        options: [
          { value: "", label: "Not sure yet" },
          { value: "ahrefs", label: "Ahrefs" },
          { value: "semrush", label: "Semrush" },
          { value: "dataforseo", label: "DataForSEO" },
          { value: "other", label: "Something else" },
          { value: "none", label: "I don't track rankings" },
        ],
      },
    ],
  },
]

export const SOURCE_BY_ID = Object.fromEntries(
  DATA_SOURCES.map((s) => [s.id, s]),
) as Record<string, DataSourceDef>

/* ------------------------------------------------------------------ */
/* Status resolution                                                   */
/* ------------------------------------------------------------------ */

export type SourceStatus =
  | "connected"
  | "configured"
  | "skipped"
  | "disconnected"
  | "error"

/**
 * The stored field values are the truth about whether a source is set up; the
 * connection row only adds what a value can't express: deliberately skipped
 * versus never touched, and authorised versus merely configured.
 *
 * Keeping these separate meant they could disagree: save a property, then hit
 * Skip, and the summary would claim "Skipped" while the sync would happily use
 * the property. Deriving it in one place removes that whole class of drift.
 */
export function resolveSourceStatus(
  source: DataSourceDef,
  values: Record<string, unknown>,
  connectionStatus?: string,
): SourceStatus {
  const hasValues = (source.credentialMarker && values[source.credentialMarker] === true) || source.fields.some((f) => {
    const v = values[f.key]
    return typeof v === "string" && v.trim() !== ""
  })
  if (!hasValues) {
    return connectionStatus === "skipped" ? "skipped" : "disconnected"
  }

  if (connectionStatus === "connected") return "connected"
  if (connectionStatus === "error") return "error"
  if (hasValues) return "configured"

  return "disconnected"
}
