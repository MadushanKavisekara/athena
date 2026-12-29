import { sql } from "drizzle-orm"
import { sqliteTable, text, integer, real, uniqueIndex, index, primaryKey } from "drizzle-orm/sqlite-core"
import type { ResearchInput, ResearchPrices, ResearchResult, ResearchView } from "../lib/dataforseo/types"

/** Now, in milliseconds, as SQLite computes it. Timestamps are stored this way. */
const NOW = sql`(cast(unixepoch('subsec') * 1000 as integer))`

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

export const betaWaitlist = sqliteTable("beta_waitlist", {
  email: text("email").primaryKey(),
  name: text("name"),
  website: text("website"),
  status: text("status").notNull().default("waiting"),
  joinedAt: integer("joined_at", { mode: "timestamp_ms" }).notNull().default(NOW),
})

export const workspaces = sqliteTable("workspaces", {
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
  hiddenPages: text("hidden_pages", { mode: "json" }).$type<string[]>().notNull().default([]),
  icon: text("icon").notNull().default("🌐"),
  color: text("color").notNull().default("blue"),
  isDefault: integer("is_default", { mode: "boolean" })
    .notNull()
    .default(false),
  /**
   * A copy of the fictional demo site, for showing Athena. Its connections are
   * placeholders, so nothing updates, audits or checks it, by schedule or by hand.
   */
  isSample: integer("is_sample", { mode: "boolean" }).notNull().default(false),
  /**
   * Set when the workspace was created through the setup dialog. Skipping a
   * source still counts as finishing, so this only records that setup ran.
   */
  onboardingCompletedAt: integer("onboarding_completed_at", { mode: "timestamp_ms" }),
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
  archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(NOW),
})

/**
 * Channels are the "separate lines" of the dashboard. Seeded with
 * organic_search and ai_search; adding a new one is an insert, not a migration.
 */
export const channels = sqliteTable("channels", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").notNull().default("blue"),
  sortOrder: integer("sort_order").notNull().default(0),
})

export const connections = sqliteTable(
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
    config: text("config", { mode: "json" }).$type<Record<string, unknown>>(),
    /** Legacy credentials. Server code only, excluded from connection summaries. */
    credentials: text("credentials", { mode: "json" }).$type<
      Record<string, unknown>
    >(),
    lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }),
    lastError: text("last_error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [uniqueIndex("connections_ws_provider").on(t.workspaceId, t.provider)],
)

/**
 * One Google grant can authorise both Search Console and Analytics. Keeping the
 * encrypted token here avoids duplicating it in each source connection.
 */
export const googleCredentials = sqliteTable("google_credentials", {
  workspaceId: text("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  email: text("email"),
  encryptedTokens: text("encrypted_tokens").notNull(),
  scopes: text("scopes", { mode: "json" }).$type<string[]>().notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(NOW),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(NOW),
})

/* ------------------------------------------------------------------ */
/* Facts: the spine                                                    */
/* ------------------------------------------------------------------ */

/**
 * Every headline number in the app lands here, regardless of where it came
 * from. `source` is what powers the provenance badge in the UI, and the
 * "manual wins" conflict rule in upsertFacts().
 */
export const metricDaily = sqliteTable(
  "metric_daily",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(),
    /** YYYY-MM-DD */
    date: text("date").notNull(),
    /** clicks | impressions | ctr | position | sessions | conversions | ... */
    metricKey: text("metric_key").notNull(),
    value: real("value").notNull(),
    /** 'gsc' | 'ga4' | 'csv' | 'manual' */
    source: text("source").notNull(),
    connectionId: text("connection_id"),
    /** True when a manual entry is deliberately overriding synced data. */
    isOverride: integer("is_override", { mode: "boolean" })
      .notNull()
      .default(false),
    note: text("note"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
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

/**
 * Bing search breakdowns. Bing reports queries and pages by week, not by day,
 * so `date` is the week Bing assigned the row to.
 */
/**
 * AI / LLM referral traffic, split by assistant. We classify referrer
 * hostnames ourselves using the editable list in Settings.
 */
export const aiReferralDaily = sqliteTable(
  "ai_referral_daily",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workspaceId: text("workspace_id").notNull(),
    date: text("date").notNull(),
    /** chatgpt | perplexity | claude | gemini | copilot | grok | other */
    aiSource: text("ai_source").notNull(),
    landingPage: text("landing_page").notNull().default("(all)"),
    sessions: real("sessions").notNull().default(0),
    engagedSessions: real("engaged_sessions").notNull().default(0),
    conversions: real("conversions").notNull().default(0),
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
export const bingAiImports = sqliteTable(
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
    importedAt: integer("imported_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [index("bing_ai_imports_workspace").on(t.workspaceId, t.periodTo)],
)

export const bingAiRows = sqliteTable(
  "bing_ai_rows",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    importId: text("import_id")
      .notNull()
      .references(() => bingAiImports.id, { onDelete: "cascade" }),
    /** The cited page, when the export has one. */
    url: text("url"),
    /** The grounding query, when the export has one. */
    query: text("query"),
    /** YYYY-MM-DD, only in the over-time export. */
    date: text("date"),
    citations: real("citations").notNull().default(0),
    /** Bing's own total for the page or query, repeated on each of its rows. */
    totalCitations: real("total_citations"),
    intent: text("intent"),
    topic: text("topic"),
  },
  (t) => [index("bing_ai_rows_import").on(t.importId)],
)

/* ------------------------------------------------------------------ */
/* Manual / CSV-fed                                                    */
/* ------------------------------------------------------------------ */

export const keywords = sqliteTable(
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
    isTarget: integer("is_target", { mode: "boolean" }).notNull().default(false),
    /** high | medium | low */
    priority: text("priority"),
    /** Topic group, e.g. "design subscriptions" */
    cluster: text("cluster"),
    notes: text("notes"),
    /** Values for the workspace's own fields, keyed by custom field id. */
    custom: text("custom", { mode: "json" }).$type<Record<string, string>>().notNull().default({}),
    /** Google's AI Overview at the last check: cited | not_cited | none. */
    aiOverview: text("ai_overview"),
    /** The website's page the AI Overview cited, when it did. */
    aiOverviewUrl: text("ai_overview_url"),
    /** Other websites the AI Overview cited, in order. */
    aiOverviewSources: text("ai_overview_sources", { mode: "json" }).$type<string[]>(),
    aiOverviewCheckedAt: integer("ai_overview_checked_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [
    uniqueIndex("keywords_key").on(t.workspaceId, t.keyword),
    index("keywords_targets").on(t.workspaceId, t.isTarget),
  ],
)

export const keywordRankings = sqliteTable(
  "keyword_rankings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    keywordId: text("keyword_id")
      .notNull()
      .references(() => keywords.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    position: real("position").notNull(),
    url: text("url"),
    source: text("source").notNull().default("manual"),
  },
  (t) => [uniqueIndex("keyword_rankings_key").on(t.keywordId, t.date)],
)

export const backlinkSnapshots = sqliteTable(
  "backlink_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workspaceId: text("workspace_id").notNull(),
    date: text("date").notNull(),
    referringDomains: integer("referring_domains").notNull().default(0),
    totalBacklinks: integer("total_backlinks").notNull().default(0),
    domainRating: real("domain_rating"),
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
export const aiCitations = sqliteTable("ai_citations", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  prompt: text("prompt").notNull(),
  /** chatgpt | perplexity | claude | gemini | copilot */
  platform: text("platform").notNull(),
  wasCited: integer("was_cited", { mode: "boolean" }).notNull().default(false),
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
  sources: text("sources", { mode: "json" }).$type<{ url: string; title: string | null }[]>(),
}, (t) => [index("ai_citations_workspace").on(t.workspaceId, t.checkedAt)])

/** Blog production records. Summary counts are derived from these rows. */
export const contentItems = sqliteTable(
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
    sortOrder: real("sort_order").notNull().default(0),
    /** Stuck cards keep their column and show a label instead. */
    blocked: integer("blocked", { mode: "boolean" }).notNull().default(false),
    blockedReason: text("blocked_reason"),
    /** YYYY-MM-DD */
    plannedPublishDate: text("planned_publish_date"),
    /** YYYY-MM-DD. Null until the item is published. */
    publishedAt: text("published_at"),
    notes: text("notes"),
    /** Values for the workspace's own fields, keyed by custom field id. */
    custom: text("custom", { mode: "json" }).$type<Record<string, string>>().notNull().default({}),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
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
export const customFields = sqliteTable(
  "custom_fields",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** keyword | content */
    entity: text("entity").notNull(),
    label: text("label").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [index("custom_fields_workspace").on(t.workspaceId, t.entity)],
)

/**
 * The field a spreadsheet column went into last time, so the next file from
 * the same tool matches itself. `header` is stored normalised.
 */
export const importColumnMemory = sqliteTable(
  "import_column_memory",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(),
    header: text("header").notNull(),
    /** A built-in field key, "custom:<id>", or "skip". */
    target: text("target").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [uniqueIndex("import_column_memory_key").on(t.workspaceId, t.entity, t.header)],
)

/**
 * One site audit. The crawl result is stored whole as `data` (the same shape
 * the original audit script produced), so old reports can be imported as-is.
 */
export const auditRuns = sqliteTable(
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
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    error: text("error"),
    pagesAudited: integer("pages_audited"),
    avgScore: integer("avg_score"),
    openIssues: integer("open_issues"),
    criticalIssues: integer("critical_issues"),
    data: text("data", { mode: "json" }).$type<unknown>(),
  },
  (t) => [index("audit_runs_workspace").on(t.workspaceId, t.startedAt)],
)

/** Issues ticked off as fixed. Kept per workspace so it carries across runs. */
export const auditDone = sqliteTable(
  "audit_done",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** "sw:utm" for a site-wide fix, "{pageId}:{issueId}" for one page */
    issueKey: text("issue_key").notNull(),
    doneAt: integer("done_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [uniqueIndex("audit_done_key").on(t.workspaceId, t.issueKey)],
)

/** One "Check pages" run on the Indexing page. */
export const indexRuns = sqliteTable(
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
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    error: text("error"),
    /** Sitemaps Google has on file for the property, as of this run. */
    sitemaps: text("sitemaps", { mode: "json" }).$type<IndexSitemap[]>(),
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
export const indexPages = sqliteTable(
  "index_pages",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    inSitemap: integer("in_sitemap", { mode: "boolean" }).notNull().default(false),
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
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
    previousVerdict: text("previous_verdict"),
    previousCoverageState: text("previous_coverage_state"),
    /** Set when a page that was on Google stops being on Google. */
    droppedAt: integer("dropped_at", { mode: "timestamp_ms" }),
    error: text("error"),
  },
  (t) => [uniqueIndex("index_pages_key").on(t.workspaceId, t.url)],
)

/** A rival site. Its numbers arrive as Semrush exports, one upload at a time. */
export const competitors = sqliteTable(
  "competitors",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Bare host, e.g. "rival.com" */
    domain: text("domain").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [uniqueIndex("competitors_domain").on(t.workspaceId, t.domain)],
)

/** One uploaded Semrush file for a competitor, dated by the file itself. */
export const competitorSnapshots = sqliteTable(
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
    traffic: real("traffic"),
    /** Typed in from Semrush Domain Overview; optional. */
    authorityScore: real("authority_score"),
    referringDomains: integer("referring_domains"),
    importedAt: integer("imported_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [uniqueIndex("competitor_snapshots_date").on(t.competitorId, t.date)],
)

export const competitorKeywords = sqliteTable(
  "competitor_keywords",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    snapshotId: text("snapshot_id")
      .notNull()
      .references(() => competitorSnapshots.id, { onDelete: "cascade" }),
    keyword: text("keyword").notNull(),
    position: real("position").notNull(),
    previousPosition: real("previous_position"),
    volume: integer("volume"),
    difficulty: integer("difficulty"),
    url: text("url"),
    traffic: real("traffic"),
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
export const annotations = sqliteTable("annotations", {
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
export const notifications = sqliteTable(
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
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(NOW),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("notifications_owner").on(t.ownerEmail, t.createdAt),
    index("notifications_topic").on(t.ownerEmail, t.topic),
  ],
)

export const syncRuns = sqliteTable("sync_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  workspaceId: text("workspace_id").notNull(),
  connectionId: text("connection_id"),
  provider: text("provider").notNull(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  /** running | success | error */
  status: text("status").notNull().default("running"),
  rowsWritten: integer("rows_written").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  dateFrom: text("date_from"),
  dateTo: text("date_to"),
  error: text("error"),
})

export const imports = sqliteTable("imports", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  filename: text("filename").notNull(),
  /** keywords | rankings | backlinks | metrics */
  target: text("target").notNull(),
  mapping: text("mapping", { mode: "json" }).$type<Record<string, string>>(),
  rowsImported: integer("rows_imported").notNull().default(0),
  rowsSkipped: integer("rows_skipped").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(NOW),
})

/** A native Search Console ZIP represents one export period, not daily dimensions. */
export const gscExportBatches = sqliteTable(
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
    importedAt: integer("imported_at", { mode: "timestamp_ms" })
      .notNull()
      .default(NOW),
  },
  (t) => [
    uniqueIndex("gsc_export_workspace_hash").on(t.workspaceId, t.sha256),
    index("gsc_export_workspace_date").on(t.workspaceId, t.dateTo),
  ],
)

/** Query, page, country, device, and appearance rows scoped to an export batch. */
export const gscExportRows = sqliteTable(
  "gsc_export_rows",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    batchId: text("batch_id")
      .notNull()
      .references(() => gscExportBatches.id, { onDelete: "cascade" }),
    dimension: text("dimension").notNull(),
    key: text("key").notNull(),
    clicks: real("clicks").notNull(),
    impressions: real("impressions").notNull(),
    position: real("position").notNull(),
  },
  (t) => [index("gsc_export_rows_batch_dimension").on(t.batchId, t.dimension)],
)

/**
 * People allowed to sign in, by Google email (stored lowercase). The owner
 * can add and remove members in Settings > People.
 */
export const appUsers = sqliteTable("app_users", {
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  email: text("email").primaryKey(),
  /** owner | member */
  role: text("role").notNull().default("member"),
  name: text("name"),
  /** Google profile photo, refreshed on each sign-in. */
  picture: text("picture"),
  addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull().default(NOW),
  lastSignInAt: integer("last_sign_in_at", { mode: "timestamp_ms" }),
  /** The uploaded photo in user_avatars, when there is one. It wins over the Google photo. */
  avatarId: text("avatar_id"),
})

/**
 * People a workspace's owner has shared it with. The email needs no account
 * yet: signing in with it creates one. The owner themself is never listed.
 */
export const workspaceMembers = sqliteTable("workspace_members", {
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  /** Google email, lowercase. */
  email: text("email").notNull(),
  /** view | edit */
  level: text("level").notNull().default("view"),
  /** Pages they can open, by href ("/research" covers every research tool). Null means every page. */
  pages: text("pages", { mode: "json" }).$type<string[]>(),
  invitedAt: integer("invited_at", { mode: "timestamp_ms" }).notNull().default(NOW),
  /** The last day they opened this workspace. Null until the first time. */
  lastOpenedAt: integer("last_opened_at", { mode: "timestamp_ms" }),
}, (t) => [primaryKey({ columns: [t.workspaceId, t.email] }), index("workspace_members_email").on(t.email)])

/**
 * Uploaded profile photos. Each upload gets a new id, so the image address
 * changes with it and browsers can cache an address forever. Images are
 * resized to a small square in the browser before upload, so base64 text is
 * small enough to keep here.
 */
export const userAvatars = sqliteTable("user_avatars", {
  id: text("id").primaryKey(),
  email: text("email")
    .notNull()
    .references(() => appUsers.email, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  data: text("data").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(NOW),
})

/** Simple key/value store: AI referrer patterns, presentation prefs, etc. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).$type<unknown>(),
})

/** Private provider account per person and workspace, separate from shared Google grants. */
export const seoDataConnections = sqliteTable("seo_data_connections", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  ownerEmail: text("owner_email").notNull().references(() => appUsers.email, { onDelete: "cascade" }),
  encryptedCredentials: text("encrypted_credentials"),
  login: text("login"),
  balance: real("balance"),
  prices: text("prices", { mode: "json" }).$type<ResearchPrices>().notNull().default({}),
  dailyLimitMicros: integer("daily_limit_micros").notNull().default(1000000),
  revision: integer("revision").notNull().default(1),
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
}, (t) => [uniqueIndex("seo_connections_owner_workspace").on(t.ownerEmail, t.workspaceId)])

/** Saved research and its charge share an id, so retrying a form cannot buy the same request twice. */
export const seoResearchRuns = sqliteTable("seo_research_runs", {
  id: text("id").primaryKey(),
  connectionId: text("connection_id").notNull().references(() => seoDataConnections.id, { onDelete: "cascade" }),
  input: text("input", { mode: "json" }).$type<ResearchInput>().notNull(),
  connectionRevision: integer("connection_revision").notNull(),
  status: text("status").notNull().default("quoted"),
  reservedMicros: integer("reserved_micros").notNull(),
  costMicros: integer("cost_micros"),
  providerTaskId: text("provider_task_id"),
  result: text("result", { mode: "json" }).$type<ResearchResult>(),
  error: text("error"),
  savedName: text("saved_name"),
  savedView: text("saved_view", { mode: "json" }).$type<ResearchView>(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(NOW),
  startedAt: integer("started_at", { mode: "timestamp_ms" }),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
}, (t) => [index("seo_research_connection_date").on(t.connectionId, t.createdAt)])

/** Shared request budgets across serverless workers. No raw emails or IPs. */
export const serverRequestLimits = sqliteTable("server_request_limits", {
  key: text("key").primaryKey(),
  requestCount: integer("request_count").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
}, (t) => [index("server_request_limits_expiry").on(t.expiresAt)])

export type Workspace = typeof workspaces.$inferSelect
export type Connection = typeof connections.$inferSelect
export type MetricRow = typeof metricDaily.$inferSelect
export type Annotation = typeof annotations.$inferSelect
export type AiCitation = typeof aiCitations.$inferSelect
export type BacklinkSnapshot = typeof backlinkSnapshots.$inferSelect
export type CustomField = typeof customFields.$inferSelect

/* ------------------------------------------------------------------ */
/* AI agents                                                           */
/* ------------------------------------------------------------------ */

/**
 * An AI agent (Claude, ChatGPT, Cursor) someone let into Athena. It acts as
 * that person, so it never reaches more than they can, and `level` and
 * `workspaceIds` can only narrow that. The agent's keys are in agent_tokens.
 */
export const agentConnections = sqliteTable(
  "agent_connections",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().references(() => appUsers.email, { onDelete: "cascade" }),
    /** The app's own id: an https address it publishes, or one Athena signed. */
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull(),
    /** Where the approval was sent, and the proof only that app can complete. */
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    /** view | edit */
    level: text("level").notNull().default("view"),
    /** Websites it may open. Null means every one the person can. */
    workspaceIds: text("workspace_ids", { mode: "json" }).$type<string[]>(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(NOW),
    /** Null until the app picks up its keys. */
    connectedAt: integer("connected_at", { mode: "timestamp_ms" }),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("agent_connections_email").on(t.email, t.createdAt)],
)

/** Keys for agent connections, stored only as hashes. */
export const agentTokens = sqliteTable(
  "agent_tokens",
  {
    hash: text("hash").primaryKey(),
    connectionId: text("connection_id").notNull().references(() => agentConnections.id, { onDelete: "cascade" }),
    /** code | access | refresh */
    kind: text("kind").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    /** When a code or refresh key was swapped. Using it again later means it leaked. */
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("agent_tokens_connection").on(t.connectionId)],
)
