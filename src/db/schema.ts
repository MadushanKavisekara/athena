import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  serial,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core"
import type { ResearchInput, ResearchPrices, ResearchResult, ResearchView } from "../lib/dataforseo/types"

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

export const betaWaitlist = pgTable("beta_waitlist", {
  email: text("email").primaryKey(),
  name: text("name"),
  website: text("website"),
  status: text("status").notNull().default("waiting"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

export const workspaces = pgTable("workspaces", {
  ownerEmail: text("owner_email").notNull().references(() => appUsers.email),
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  domain: text("domain").notNull(),
  /** e.g. "sc-domain:example.com" or "https://example.com/" */
  gscProperty: text("gsc_property"),
  /** GA4 numeric property id, e.g. "123456789" */
  ga4PropertyId: text("ga4_property_id"),
  /** Which tool the CSV exports come from: ahrefs | semrush | dataforseo | none */
  rankProvider: text("rank_provider"),
  /** The site as verified in Bing Webmaster Tools, e.g. "https://example.com/" */
  bingSiteUrl: text("bing_site_url"),
  /**
   * Sidebar pages turned off for this site, by href. A turned-off page leaves
   * the sidebar, shows a note when opened directly, and pauses its weekly job.
   */
  hiddenPages: jsonb("hidden_pages").$type<string[]>().notNull().default([]),
  icon: text("icon").notNull().default("🌐"),
  color: text("color").notNull().default("blue"),
  isDefault: boolean("is_default")
    .notNull()
    .default(false),
  /**
   * A copy of the fictional demo site, for showing Athena. Its connections are
   * placeholders, so nothing updates, audits or checks it, by schedule or by hand.
   */
  isSample: boolean("is_sample").notNull().default(false),
  /**
   * Set when the workspace was created through the setup dialog. Skipping a
   * source still counts as finishing, so this only records that setup ran.
   */
  onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
  /**
   * The market keyword and search-results research starts in: a DataForSEO
   * location code (2840 is the United States) and a language code.
   */
  marketLocationCode: integer("market_location_code").notNull().default(2840),
  marketLanguageCode: text("market_language_code").notNull().default("en"),
  /**
   * The secret in the share link (/share/<token>). Null when sharing
   * is off; a new token replaces the old link.
   */
  shareToken: text("share_token").unique(),
  /** The IndexNow key, also published at https://<domain>/<key>.txt. */
  indexNowKey: text("index_now_key"),
  /**
   * Set when the site is archived: it leaves the switcher and the morning
   * jobs skip it, but nothing is deleted. Clearing it restores the site.
   */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * Channels are the "separate lines" of the dashboard. Seeded with
 * organic_search and ai_search; adding a new one is an insert, not a migration.
 */
export const channels = pgTable("channels", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").notNull().default("blue"),
  sortOrder: integer("sort_order").notNull().default(0),
})

export const connections = pgTable(
  "connections",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** 'gsc' | 'ga4' | 'rank' | 'ai' */
    provider: text("provider").notNull(),
    /**
     * 'connected'    authorised and syncing
     * 'configured'   details entered, not yet authorised
     * 'skipped'      deliberately passed over during setup
     * 'disconnected' never set up
     * 'error'        last attempt failed
     */
    status: text("status").notNull().default("disconnected"),
    /** JSON blob, provider-specific (property ids, filters, ...) */
    config: jsonb("config").$type<Record<string, unknown>>(),
    /** Legacy credentials. Server code only, excluded from connection summaries. */
    credentials: jsonb("credentials").$type<
      Record<string, unknown>
    >(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("connections_ws_provider").on(t.workspaceId, t.provider)],
)

/**
 * One Google grant can authorise both Search Console and Analytics. Keeping the
 * encrypted token here avoids duplicating it in each source connection.
 */
export const googleCredentials = pgTable("google_credentials", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email"),
  encryptedTokens: text("encrypted_tokens").notNull(),
  scopes: jsonb("scopes").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/* ------------------------------------------------------------------ */
/* Facts: the spine                                                    */
/* ------------------------------------------------------------------ */

/**
 * Every headline number in the app lands here, regardless of where it came
 * from. `source` is what powers the provenance badge in the UI, and the
 * "manual wins" conflict rule in upsertFacts().
 */
export const metricDaily = pgTable(
  "metric_daily",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(),
    /** YYYY-MM-DD */
    date: text("date").notNull(),
    /** clicks | impressions | ctr | position | sessions | conversions | ... */
    metricKey: text("metric_key").notNull(),
    value: doublePrecision("value").notNull(),
    /** 'gsc' | 'ga4' | 'csv' | 'manual' */
    source: text("source").notNull(),
    connectionId: text("connection_id"),
    /** True when a manual entry is deliberately overriding synced data. */
    isOverride: boolean("is_override")
      .notNull()
      .default(false),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("metric_daily_key").on(
      t.workspaceId,
      t.channelId,
      t.date,
      t.metricKey,
    ),
    index("metric_daily_lookup").on(t.workspaceId, t.channelId, t.date),
  ],
)

/** High-cardinality GSC breakdowns, kept out of metricDaily on purpose. */
export const gscQueryDaily = pgTable(
  "gsc_query_daily",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    date: text("date").notNull(),
    query: text("query").notNull(),
    country: text("country").notNull().default("all"),
    device: text("device").notNull().default("all"),
    clicks: doublePrecision("clicks").notNull().default(0),
    impressions: doublePrecision("impressions").notNull().default(0),
    ctr: doublePrecision("ctr").notNull().default(0),
    position: doublePrecision("position").notNull().default(0),
    source: text("source").notNull().default("gsc"),
  },
  (t) => [
    uniqueIndex("gsc_query_key").on(
      t.workspaceId,
      t.date,
      t.query,
      t.country,
      t.device,
    ),
    index("gsc_query_date").on(t.workspaceId, t.date),
  ],
)

export const gscPageDaily = pgTable(
  "gsc_page_daily",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    date: text("date").notNull(),
    page: text("page").notNull(),
    clicks: doublePrecision("clicks").notNull().default(0),
    impressions: doublePrecision("impressions").notNull().default(0),
    ctr: doublePrecision("ctr").notNull().default(0),
    position: doublePrecision("position").notNull().default(0),
    source: text("source").notNull().default("gsc"),
  },
  (t) => [
    uniqueIndex("gsc_page_key").on(t.workspaceId, t.date, t.page),
    index("gsc_page_date").on(t.workspaceId, t.date),
  ],
)

/**
 * Bing search breakdowns. Bing reports queries and pages by week, not by day,
 * so `date` is the week Bing assigned the row to.
 */
export const bingSearchStats = pgTable(
  "bing_search_stats",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    /** query | page */
    dimension: text("dimension").notNull(),
    key: text("key").notNull(),
    date: text("date").notNull(),
    clicks: doublePrecision("clicks").notNull().default(0),
    impressions: doublePrecision("impressions").notNull().default(0),
    /** Bing's average impression position for the week. */
    position: doublePrecision("position").notNull().default(0),
  },
  (t) => [
    uniqueIndex("bing_search_key").on(t.workspaceId, t.dimension, t.date, t.key),
    index("bing_search_date").on(t.workspaceId, t.dimension, t.date),
  ],
)

/**
 * AI / LLM referral traffic, split by assistant. We classify referrer
 * hostnames ourselves using the editable list in Settings.
 */
export const aiReferralDaily = pgTable(
  "ai_referral_daily",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    date: text("date").notNull(),
    /** chatgpt | perplexity | claude | gemini | copilot | grok | other */
    aiSource: text("ai_source").notNull(),
    landingPage: text("landing_page").notNull().default("(all)"),
    sessions: doublePrecision("sessions").notNull().default(0),
    engagedSessions: doublePrecision("engaged_sessions").notNull().default(0),
    conversions: doublePrecision("conversions").notNull().default(0),
    source: text("source").notNull().default("ga4"),
  },
  (t) => [
    uniqueIndex("ai_referral_key").on(
      t.workspaceId,
      t.date,
      t.aiSource,
      t.landingPage,
    ),
    index("ai_referral_date").on(t.workspaceId, t.date),
  ],
)

/**
 * Bing's AI Performance report (citations in Copilot and Bing AI answers).
 * Bing offers no API for it, so each row here comes from an uploaded export.
 * One upload covers the date range picked in Bing before exporting.
 */
export const bingAiImports = pgTable(
  "bing_ai_imports",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    /** Which Bing view was exported: page | query | daily */
    mode: text("mode").notNull(),
    /** YYYY-MM-DD, the range chosen in Bing before exporting */
    periodFrom: text("period_from").notNull(),
    periodTo: text("period_to").notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("bing_ai_imports_workspace").on(t.workspaceId, t.periodTo)],
)

export const bingAiRows = pgTable(
  "bing_ai_rows",
  {
    id: serial("id").primaryKey(),
    importId: text("import_id")
      .notNull()
      .references(() => bingAiImports.id, { onDelete: "cascade" }),
    /** The cited page, when the export has one. */
    url: text("url"),
    /** The grounding query, when the export has one. */
    query: text("query"),
    /** YYYY-MM-DD, only in the over-time export. */
    date: text("date"),
    citations: doublePrecision("citations").notNull().default(0),
    /** Bing's own total for the page or query, repeated on each of its rows. */
    totalCitations: doublePrecision("total_citations"),
    intent: text("intent"),
    topic: text("topic"),
  },
  (t) => [index("bing_ai_rows_import").on(t.importId)],
)

/* ------------------------------------------------------------------ */
/* Manual / CSV-fed                                                    */
/* ------------------------------------------------------------------ */

export const keywords = pgTable(
  "keywords",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    keyword: text("keyword").notNull(),
    targetUrl: text("target_url"),
    volume: integer("volume"),
    difficulty: integer("difficulty"),
    /** informational | commercial | transactional | navigational */
    intent: text("intent"),
    tags: text("tags"),
    /** True for keywords we plan to write for, not only track. */
    isTarget: boolean("is_target").notNull().default(false),
    /** high | medium | low */
    priority: text("priority"),
    /** Topic group, e.g. "design subscriptions" */
    cluster: text("cluster"),
    notes: text("notes"),
    /** Values for the workspace's own fields, keyed by custom field id. */
    custom: jsonb("custom").$type<Record<string, string>>().notNull().default({}),
    /** Google's AI Overview at the last check: cited | not_cited | none. */
    aiOverview: text("ai_overview"),
    /** The website's page the AI Overview cited, when it did. */
    aiOverviewUrl: text("ai_overview_url"),
    /** Other websites the AI Overview cited, in order. */
    aiOverviewSources: jsonb("ai_overview_sources").$type<string[]>(),
    aiOverviewCheckedAt: timestamp("ai_overview_checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("keywords_key").on(t.workspaceId, t.keyword),
    index("keywords_targets").on(t.workspaceId, t.isTarget),
  ],
)

export const keywordRankings = pgTable(
  "keyword_rankings",
  {
    id: serial("id").primaryKey(),
    keywordId: text("keyword_id")
      .notNull()
      .references(() => keywords.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    position: doublePrecision("position").notNull(),
    url: text("url"),
    source: text("source").notNull().default("manual"),
  },
  (t) => [uniqueIndex("keyword_rankings_key").on(t.keywordId, t.date)],
)

export const backlinkSnapshots = pgTable(
  "backlink_snapshots",
  {
    id: serial("id").primaryKey(),
    workspaceId: text("workspace_id").notNull(),
    date: text("date").notNull(),
    referringDomains: integer("referring_domains").notNull().default(0),
    totalBacklinks: integer("total_backlinks").notNull().default(0),
    domainRating: doublePrecision("domain_rating"),
    lostDomains: integer("lost_domains").notNull().default(0),
    newDomains: integer("new_domains").notNull().default(0),
    source: text("source").notNull().default("manual"),
  },
  (t) => [uniqueIndex("backlink_snapshots_key").on(t.workspaceId, t.date)],
)

/**
 * The citation tracker: did an assistant cite the website for a question?
 * Rows come from Athena asking the assistant through DataForSEO (with the
 * answer and its sources kept), or from a check logged by hand.
 */
export const aiCitations = pgTable("ai_citations", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  prompt: text("prompt").notNull(),
  /** chatgpt | perplexity | claude | gemini | copilot */
  platform: text("platform").notNull(),
  wasCited: boolean("was_cited").notNull().default(false),
  position: integer("position"),
  citedUrl: text("cited_url"),
  competitorsCited: text("competitors_cited"),
  notes: text("notes"),
  checkedAt: text("checked_at").notNull(),
  /** manual | dataforseo */
  source: text("source").notNull().default("manual"),
  /** The model that answered, for automatic checks. */
  model: text("model"),
  /** The answer, shortened, for automatic checks. */
  answer: text("answer"),
  /** Every page the answer cited, in order. */
  sources: jsonb("sources").$type<{ url: string; title: string | null }[]>(),
}, (t) => [index("ai_citations_workspace").on(t.workspaceId, t.checkedAt)])

/** Blog production records. Summary counts are derived from these rows. */
export const contentItems = pgTable(
  "content_items",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** Display copy of the keyword. keywordId is the link that counts. */
    targetKeyword: text("target_keyword"),
    keywordId: text("keyword_id").references(() => keywords.id, {
      onDelete: "set null",
    }),
    targetUrl: text("target_url"),
    /** planned | research | writing | review | published */
    status: text("status").notNull().default("planned"),
    /** new | refresh */
    kind: text("kind").notNull().default("new"),
    /** Position within its board column. Lower sits higher. */
    sortOrder: doublePrecision("sort_order").notNull().default(0),
    /** Stuck cards keep their column and show a label instead. */
    blocked: boolean("blocked").notNull().default(false),
    blockedReason: text("blocked_reason"),
    /** YYYY-MM-DD */
    plannedPublishDate: text("planned_publish_date"),
    /** YYYY-MM-DD. Null until the item is published. */
    publishedAt: text("published_at"),
    notes: text("notes"),
    /** Values for the workspace's own fields, keyed by custom field id. */
    custom: jsonb("custom").$type<Record<string, string>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("content_items_workspace_status").on(t.workspaceId, t.status),
    index("content_items_published").on(t.workspaceId, t.publishedAt),
    index("content_items_keyword").on(t.keywordId),
  ],
)

/**
 * Fields the user adds on top of the built-in ones, usually from a spreadsheet
 * column during an import. Values live in the `custom` column of the table
 * named by `entity`.
 */
export const customFields = pgTable(
  "custom_fields",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** keyword | content */
    entity: text("entity").notNull(),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("custom_fields_workspace").on(t.workspaceId, t.entity)],
)

/**
 * The field a spreadsheet column went into last time, so the next file from
 * the same tool matches itself. `header` is stored normalised.
 */
export const importColumnMemory = pgTable(
  "import_column_memory",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    header: text("header").notNull(),
    /** A built-in field key, "custom:<id>", or "skip". */
    target: text("target").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("import_column_memory_key").on(t.workspaceId, t.entity, t.header)],
)

/**
 * One site audit. The crawl result is stored whole as `data` (the same shape
 * the original audit script produced), so old reports can be imported as-is.
 */
export const auditRuns = pgTable(
  "audit_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** running | done | error */
    status: text("status").notNull().default("running"),
    /** Plain-language step shown while running, e.g. "Checking pages" */
    stage: text("stage"),
    /** 0 to 100 */
    progress: integer("progress").notNull().default(0),
    /** run (started by hand) | scheduled (the weekly run) | import */
    origin: text("origin").notNull().default("run"),
    site: text("site"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    error: text("error"),
    pagesAudited: integer("pages_audited"),
    avgScore: integer("avg_score"),
    openIssues: integer("open_issues"),
    criticalIssues: integer("critical_issues"),
    data: jsonb("data").$type<unknown>(),
  },
  (t) => [index("audit_runs_workspace").on(t.workspaceId, t.startedAt)],
)

/** Issues ticked off as fixed. Kept per workspace so it carries across runs. */
export const auditDone = pgTable(
  "audit_done",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** "sw:utm" for a site-wide fix, "{pageId}:{issueId}" for one page */
    issueKey: text("issue_key").notNull(),
    doneAt: timestamp("done_at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("audit_done_key").on(t.workspaceId, t.issueKey)],
)

/** One "Check pages" run on the Indexing page. */
export const indexRuns = pgTable(
  "index_runs",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** running | done | error */
    status: text("status").notNull().default("running"),
    total: integer("total").notNull().default(0),
    checked: integer("checked").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    error: text("error"),
    /** Sitemaps Google has on file for the property, as of this run. */
    sitemaps: jsonb("sitemaps").$type<IndexSitemap[]>(),
  },
  (t) => [index("index_runs_workspace").on(t.workspaceId, t.startedAt)],
)

export type IndexSitemap = {
  path: string
  lastSubmitted: string | null
  lastDownloaded: string | null
  isPending: boolean
  errors: number
  warnings: number
  submitted: number | null
}

/**
 * Google's latest answer for each page, plus the answer before it, so a page
 * that drops out of the index shows up as a change rather than a new row.
 */
export const indexPages = pgTable(
  "index_pages",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    inSitemap: boolean("in_sitemap").notNull().default(false),
    /** PASS | NEUTRAL | FAIL, from Google */
    verdict: text("verdict"),
    coverageState: text("coverage_state"),
    robotsTxtState: text("robots_txt_state"),
    indexingState: text("indexing_state"),
    pageFetchState: text("page_fetch_state"),
    lastCrawlTime: text("last_crawl_time"),
    googleCanonical: text("google_canonical"),
    userCanonical: text("user_canonical"),
    inspectionLink: text("inspection_link"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    previousVerdict: text("previous_verdict"),
    previousCoverageState: text("previous_coverage_state"),
    /** Set when a page that was on Google stops being on Google. */
    droppedAt: timestamp("dropped_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [uniqueIndex("index_pages_key").on(t.workspaceId, t.url)],
)

/** A rival site. Its numbers arrive as Semrush exports, one upload at a time. */
export const competitors = pgTable(
  "competitors",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Bare host, e.g. "rival.com" */
    domain: text("domain").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("competitors_domain").on(t.workspaceId, t.domain)],
)

/** One uploaded Semrush file for a competitor, dated by the file itself. */
export const competitorSnapshots = pgTable(
  "competitor_snapshots",
  {
    id: text("id").primaryKey(),
    competitorId: text("competitor_id")
      .notNull()
      .references(() => competitors.id, { onDelete: "cascade" }),
    /** YYYY-MM-DD */
    date: text("date").notNull(),
    filename: text("filename").notNull(),
    keywordsCount: integer("keywords_count").notNull().default(0),
    /** Semrush's estimated monthly visits, summed over the file. */
    traffic: doublePrecision("traffic"),
    /** Typed in from Semrush Domain Overview; optional. */
    authorityScore: doublePrecision("authority_score"),
    referringDomains: integer("referring_domains"),
    importedAt: timestamp("imported_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("competitor_snapshots_date").on(t.competitorId, t.date)],
)

export const competitorKeywords = pgTable(
  "competitor_keywords",
  {
    id: serial("id").primaryKey(),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    position: doublePrecision("position").notNull(),
    previousPosition: doublePrecision("previous_position"),
    volume: integer("volume"),
    difficulty: integer("difficulty"),
    url: text("url"),
    traffic: doublePrecision("traffic"),
    intent: text("intent"),
  },
  (t) => [
    index("competitor_keywords_snapshot").on(t.snapshotId),
    index("competitor_keywords_keyword").on(t.keyword),
  ],
)

/* ------------------------------------------------------------------ */
/* Meta                                                                */
/* ------------------------------------------------------------------ */

/** Rendered as markers on every time-series chart. Turns a line into a story. */
export const annotations = pgTable("annotations", {
  ownerEmail: text("owner_email").notNull().references(() => appUsers.email),
  id: text("id").primaryKey(),
  /** null = applies to every workspace (e.g. a Google algorithm update) */
  workspaceId: text("workspace_id"),
  date: text("date").notNull(),
  endDate: text("end_date"),
  title: text("title").notNull(),
  description: text("description"),
  /** algo_update | content_publish | migration | campaign | technical | other */
  type: text("type").notNull().default("other"),
})

/**
 * Messages for the bell in the header: a failed daily update, a finished
 * weekly audit or index check. A notice with a `topic` replaces the unread one
 * on the same topic, so a source failing every morning stays one message.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    ownerEmail: text("owner_email")
      .notNull()
      .references(() => appUsers.email, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    /** error | warning | success */
    level: text("level").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    /** A page in the app, e.g. "/audits?run=audit_123" */
    href: text("href"),
    /** e.g. "sync:{workspaceId}:gsc". Unread notices on one topic are merged. */
    topic: text("topic"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    index("notifications_owner").on(t.ownerEmail, t.createdAt),
    index("notifications_topic").on(t.ownerEmail, t.topic),
  ],
).enableRLS()

export const syncRuns = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  connectionId: text("connection_id"),
  provider: text("provider").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  /** running | success | error */
  status: text("status").notNull().default("running"),
  rowsWritten: integer("rows_written").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  dateFrom: text("date_from"),
  dateTo: text("date_to"),
  error: text("error"),
})

export const imports = pgTable("imports", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  filename: text("filename").notNull(),
  /** keywords | rankings | backlinks | metrics */
  target: text("target").notNull(),
  mapping: jsonb("mapping").$type<Record<string, string>>(),
  rowsImported: integer("rows_imported").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/** A native Search Console ZIP represents one export period, not daily dimensions. */
export const gscExportBatches = pgTable(
  "gsc_export_batches",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    sha256: text("sha256").notNull(),
    filename: text("filename").notNull(),
    dateFrom: text("date_from").notNull(),
    dateTo: text("date_to").notNull(),
    searchType: text("search_type").notNull(),
    dateFilter: text("date_filter"),
    importedAt: timestamp("imported_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("gsc_export_workspace_hash").on(t.workspaceId, t.sha256),
    index("gsc_export_workspace_date").on(t.workspaceId, t.dateTo),
  ],
)

/** Query, page, country, device, and appearance rows scoped to an export batch. */
export const gscExportRows = pgTable(
  "gsc_export_rows",
  {
    id: serial("id").primaryKey(),
    batchId: text("batch_id")
      .notNull()
      .references(() => gscExportBatches.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    key: text("key").notNull(),
    clicks: doublePrecision("clicks").notNull(),
    impressions: doublePrecision("impressions").notNull(),
    position: doublePrecision("position").notNull(),
  },
  (t) => [index("gsc_export_rows_batch_dimension").on(t.batchId, t.dimension)],
)

/**
 * People allowed to sign in, by Google email (stored lowercase). The owner
 * can add and remove members in Settings > People.
 */
export const appUsers = pgTable("app_users", {
  active: boolean("active").notNull().default(true),
  email: text("email").primaryKey(),
  /** owner | member */
  role: text("role").notNull().default("member"),
  name: text("name"),
  /** Google profile photo, refreshed on each sign-in. */
  picture: text("picture"),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  /** The uploaded photo in user_avatars, when there is one. It wins over the Google photo. */
  avatarId: text("avatar_id"),
})

/**
 * Uploaded profile photos. Each upload gets a new id, so the image address
 * changes with it and browsers can cache an address forever. Images are
 * resized to a small square in the browser before upload, so base64 text is
 * small enough to keep here.
 */
export const userAvatars = pgTable("user_avatars", {
  id: text("id").primaryKey(),
  email: text("email")
    .notNull()
    .references(() => appUsers.email, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: text("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})

/** Simple key/value store: AI referrer patterns, presentation prefs, etc. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>(),
})

/** Private provider account per person and workspace, separate from shared Google grants. */
export const seoDataConnections = pgTable("seo_data_connections", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  ownerEmail: text("owner_email").notNull().references(() => appUsers.email, { onDelete: "cascade" }),
  encryptedCredentials: text("encrypted_credentials"),
  login: text("login"),
  balance: doublePrecision("balance"),
  prices: jsonb("prices").$type<ResearchPrices>().notNull().default({}),
  dailyLimitMicros: integer("daily_limit_micros").notNull().default(1000000),
  revision: integer("revision").notNull().default(1),
  checkedAt: timestamp("checked_at", { withTimezone: true }),
}, (t) => [uniqueIndex("seo_connections_owner_workspace").on(t.ownerEmail, t.workspaceId)])

/** Saved research and its charge share an id, so retrying a form cannot buy the same request twice. */
export const seoResearchRuns = pgTable("seo_research_runs", {
  id: text("id").primaryKey(),
  connectionId: text("connection_id").notNull().references(() => seoDataConnections.id, { onDelete: "cascade" }),
  input: jsonb("input").$type<ResearchInput>().notNull(),
  connectionRevision: integer("connection_revision").notNull(),
  status: text("status").notNull().default("quoted"),
  reservedMicros: integer("reserved_micros").notNull(),
  costMicros: integer("cost_micros"),
  providerTaskId: text("provider_task_id"),
  result: jsonb("result").$type<ResearchResult>(),
  error: text("error"),
  savedName: text("saved_name"),
  savedView: jsonb("saved_view").$type<ResearchView>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [index("seo_research_connection_date").on(t.connectionId, t.createdAt)])

/** Shared request budgets across serverless workers. No raw emails or IPs. */
export const serverRequestLimits = pgTable("server_request_limits", {
  key: text("key").primaryKey(),
  requestCount: integer("request_count").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("server_request_limits_expiry").on(t.expiresAt)]).enableRLS()

export type Workspace = typeof workspaces.$inferSelect
export type Connection = typeof connections.$inferSelect
export type MetricRow = typeof metricDaily.$inferSelect
export type Annotation = typeof annotations.$inferSelect
export type AiCitation = typeof aiCitations.$inferSelect
export type BacklinkSnapshot = typeof backlinkSnapshots.$inferSelect
export type CustomField = typeof customFields.$inferSelect
