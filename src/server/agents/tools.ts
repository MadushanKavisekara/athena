import "@tanstack/react-start/server-only"
import type { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"
import { getDoneKeys, getAuditRun, listAuditRuns } from "@/db/audits"
import { getCompetitorCards, getKeywordComparison, getOwnSummary } from "@/db/competitors"
import { getIndexPages, getLatestIndexRun, summarizeIndex } from "@/db/indexing"
import { getContentItems } from "@/db/outcomes"
import {
  aggregate, getAiBreakdown, getAiCitations, getAnnotations, getBacklinkSeries, getConnections, getMatrix, missingDays, toSeries,
} from "@/db/queries"
import { getTargetKeywords } from "@/db/targets"
import { SEVERITY_LABEL, scoreReport } from "@/lib/audit/score"
import { auditOverview, stateOf } from "@/lib/audit/view"
import { AI_SOURCES, CONTENT_STATUSES, METRIC_BY_KEY } from "@/lib/constants"
import { fromISO, latestCompleteDate, RANGE_PRESETS, rangeDays, toISO, type DateRange } from "@/lib/dates"
import { describeChange, formatMetric } from "@/lib/format"
import { comparePerformanceRows } from "@/lib/performanceData"
import { askGoogleRows, bingRows } from "@/lib/searchDetail"
import { resolveFilters } from "@/lib/searchParams"
import { bucketSeries } from "@/lib/series"
import { AgentError, agentWebsites, openPages, openWebsite } from "./websites"

/* ------------------------------------------------------------------ */
/* Shared inputs                                                       */
/* ------------------------------------------------------------------ */

const website = z.string().min(1).max(200).describe("Website id from list_websites, or its domain")

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}, "Not a real date").describe("YYYY-MM-DD")

const PRESETS = Object.keys(RANGE_PRESETS) as [keyof typeof RANGE_PRESETS, ...(keyof typeof RANGE_PRESETS)[]]

const dates = {
  range: z.enum(PRESETS).default("28d").describe("Period ending on the latest complete day. Ignored when from and to are given"),
  from: isoDate.optional(),
  to: isoDate.optional(),
  compare: z.enum(["previous", "year"]).default("previous").describe("Compare with the period just before, or the same dates a year earlier"),
}

const limit = (fallback: number, max: number) => z.number().int().min(1).max(max).default(fallback).describe("Most rows to return")

const MAX_DAYS = 500

function periods(input: { range: string; from?: string; to?: string; compare: string }) {
  if (Boolean(input.from) !== Boolean(input.to)) throw new AgentError("Give both from and to, or neither.")
  if (input.from && input.to) {
    if (input.from > input.to) throw new AgentError("from must be before to.")
    if ((fromISO(input.to).getTime() - fromISO(input.from).getTime()) / 86_400_000 > MAX_DAYS) throw new AgentError(`Ask for at most ${MAX_DAYS} days at once.`)
  }
  const { range, compare } = resolveFilters({ ...input, range: input.from ? "custom" : input.range })
  return { range, compare }
}

/* ------------------------------------------------------------------ */
/* Shared answers                                                      */
/* ------------------------------------------------------------------ */

const round = (value: number, digits = 1) => Number(value.toFixed(digits))
const percent = (ratio: number) => round(ratio * 100, 2)
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
const shorten = (text: string | null, max: number) => (text && text.length > max ? `${text.slice(0, max)}...` : text)
/** Rows with a count, so an agent knows when it isn't seeing everything. */
const listed = <T,>(rows: T[], max: number) => ({ total: rows.length, shown: Math.min(rows.length, max), rows: rows.slice(0, max) })

const metricValue = (key: string, value: number) => (key.endsWith("ctr") ? percent(value) : key === "position" ? round(value) : round(value, 0))
const metricName = (key: string) => (key.endsWith("ctr") ? `${key}_percent` : key)

type Tool<S extends z.ZodObject> = {
  title: string
  description: string
  input: S
  run: (input: z.output<S>) => Promise<unknown>
}

function add<S extends z.ZodObject>(server: McpServer, name: string, tool: Tool<S>) {
  server.registerTool(name, {
    title: tool.title,
    description: tool.description,
    inputSchema: tool.input,
    annotations: { title: tool.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (async (input: z.output<S>) => {
    try {
      return { content: [{ type: "text", text: JSON.stringify(await tool.run(input)) }] }
    } catch (error) {
      // Only messages written for the agent leave the server.
      if (!(error instanceof AgentError)) console.error(`The ${name} tool stopped unexpectedly.`)
      const text = error instanceof AgentError ? error.message : "Athena couldn't load that just now. Try again in a moment."
      return { isError: true, content: [{ type: "text", text }] }
    }
  }) as never)
}

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

const TOOL_PAGES: Record<string, string> = {
  "/": "get_performance",
  "/organic": "get_search_terms",
  "/ai-search": "get_ai_search",
  "/keywords": "list_keywords",
  "/content": "list_content",
  "/audits": "get_audit",
  "/indexing": "get_indexing",
  "/competitors": "get_competitors",
  "/backlinks": "get_backlinks",
  "/annotations": "list_notes",
}

const SEARCH_METRICS = ["clicks", "impressions", "ctr", "position", "sessions", "conversions", "bing_clicks", "bing_impressions", "bing_ctr"]
const AI_METRICS = ["ai_sessions", "ai_engaged_sessions", "ai_conversions"]

export function registerTools(server: McpServer) {
  add(server, "list_websites", {
    title: "List websites",
    description: "The websites this person tracks in Athena, with what you can open for each and when its sources last updated. Call this first.",
    input: z.object({}),
    run: async () => ({
      latest_complete_day: toISO(latestCompleteDate()),
      websites: await Promise.all((await agentWebsites()).map(async (site) => ({
        id: site.workspace.id,
        name: site.workspace.name,
        domain: site.workspace.domain,
        ...(site.workspace.isSample ? { sample: true } : {}),
        tools: openPages(site, Object.keys(TOOL_PAGES)).map((href) => TOOL_PAGES[href]),
        // Connection details belong to the owner, as in the app.
        ...(site.access.role === "owner" ? {
          sources: (await getConnections(site.workspace.id)).filter((source) => source.lastSyncedAt)
            .map((source) => ({ source: source.provider, last_updated: source.lastSyncedAt!.toISOString(), failing: source.status === "error" })),
        } : {}),
      }))),
    }),
  })

  add(server, "get_performance", {
    title: "Get performance",
    description: "Totals for a period against an earlier one: Google clicks, impressions, CTR and average position, Bing clicks, visits from search, and visits from AI assistants. Set interval for the trend over time.",
    input: z.object({
      website, ...dates,
      interval: z.enum(["none", "day", "week", "month"]).default("none").describe("Also return the figures per day, week or month. Part weeks and months at the edges are left out"),
    }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/")
      const { range, compare } = periods(input)
      const [now, before, notes] = await Promise.all([
        getMatrix(site.workspace.id, range), getMatrix(site.workspace.id, compare),
        openPages(site, ["/annotations"]).length ? getAnnotations(site.workspace.id, range) : [],
      ])
      // As on the Overview, a figure shows only to someone who can open its page.
      const wanted = [
        ...(openPages(site, ["/organic"]).length ? SEARCH_METRICS : []),
        ...(openPages(site, ["/ai-search"]).length ? AI_METRICS : []),
      ]
      const keys = wanted.filter((key) => missingDays(now, key, range).length < rangeDays(range).length)
      const totals = Object.fromEntries(keys.map((key) => {
        const current = aggregate(now, key), previous = aggregate(before, key)
        const missing = missingDays(now, key, range).length, missingBefore = missingDays(before, key, compare).length
        const compared = missingBefore < rangeDays(compare).length
        const lowerIsBetter = METRIC_BY_KEY[key]?.lowerIsBetter
        const change = describeChange(current, previous, {
          lowerIsBetter, mode: key === "position" ? "absolute" : "percent", format: (value) => formatMetric(key, value),
        })
        return [metricName(key), {
          current: metricValue(key, current),
          previous: compared ? metricValue(key, previous) : null,
          // A gap on one side only would read as a rise or a fall.
          ...(!compared ? {} : missing === missingBefore ? { change: change.text, better: change.isGood } : { change: "Not a fair comparison: different days are missing" }),
          ...(missing ? { missing_days: missing } : {}),
          ...(compared && missingBefore ? { missing_days_previous: missingBefore } : {}),
        }]
      }))
      const trend = input.interval === "none" ? undefined
        // Position needs its impressions to combine days correctly.
        : bucketSeries(toSeries(now, keys, range), keys, input.interval).map((point) => ({
            date: point.date,
            ...Object.fromEntries(keys.map((key) => [metricName(key), typeof point[key] === "number" ? metricValue(key, point[key]) : null])),
          }))
      return {
        website: site.workspace.domain, period: range, compared_with: compare, totals,
        ...(keys.length ? {} : { note: "No figures for this period." }),
        ...(trend ? { trend } : {}),
        ...(notes.length ? { notes: notes.map((note) => ({ date: note.date, title: note.title })) } : {}),
      }
    },
  })

  add(server, "get_search_terms", {
    title: "Get search terms or pages",
    description: "What people searched to find the website, or the pages they found, with clicks, impressions, CTR and position against an earlier period. Use sort for the biggest gains and losses, position limits for near-misses (8 to 20), and page to see the searches one page appears for.",
    input: z.object({
      website, ...dates,
      by: z.enum(["query", "page"]).default("query"),
      engine: z.enum(["google", "bing"]).default("google"),
      contains: z.string().trim().min(1).max(200).optional().describe("Only rows whose text contains this"),
      page: z.string().url().max(2000).optional().describe("Google only: searches this exact page address appears for"),
      query: z.string().trim().min(1).max(500).optional().describe("Google only: pages that appear for this exact search"),
      min_position: z.number().min(1).max(100).optional(),
      max_position: z.number().min(1).max(100).optional(),
      sort: z.enum(["clicks", "impressions", "position", "gained", "lost"]).default("clicks").describe("gained and lost sort by the change in clicks"),
      limit: limit(50, 250),
    }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/organic")
      const { range, compare } = periods(input)
      const id = site.workspace.id
      const filters = [
        ...(input.page ? [{ dimension: "page" as const, operator: "equals" as const, expression: input.page }] : []),
        ...(input.query ? [{ dimension: "query" as const, operator: "equals" as const, expression: input.query }] : []),
      ]
      if (input.engine === "bing" && filters.length) throw new AgentError("Bing doesn't link searches to pages. Use engine google with page or query.")
      const ask = async (period: DateRange) => {
        if (input.engine === "bing") return bingRows(id, input.by, period, 25_000)
        try {
          return await askGoogleRows(id, input.by, period, 25_000, filters)
        } catch {
          throw new AgentError("Google Search Console didn't answer. Try again in a moment.")
        }
      }
      const [now, before] = await Promise.all([ask(range), ask(compare)])
      if (!now || !before) throw new AgentError("Google Search Console isn't connected for this website.")
      const needle = input.contains?.toLowerCase()
      const change = (row: { clicks: number; previous?: { clicks: number } }) => row.clicks - (row.previous?.clicks ?? 0)
      const orders = {
        clicks: (a: Row, b: Row) => b.clicks - a.clicks || b.impressions - a.impressions,
        impressions: (a: Row, b: Row) => b.impressions - a.impressions,
        position: (a: Row, b: Row) => a.position - b.position || b.impressions - a.impressions,
        gained: (a: Row, b: Row) => change(b) - change(a),
        lost: (a: Row, b: Row) => change(a) - change(b),
      }
      const rows = comparePerformanceRows(now, before, true)
        // A search that vanished matters only when looking for losses.
        .filter((row) => row.currentReturned || input.sort === "lost")
        .filter((row) => input.sort !== "gained" || change(row) > 0)
        .filter((row) => input.sort !== "lost" || change(row) < 0)
        .filter((row) => !needle || row.key.toLowerCase().includes(needle))
        .filter((row) => (!input.min_position || (row.currentReturned && row.position >= input.min_position)) && (!input.max_position || (row.currentReturned && row.position <= input.max_position)))
        .sort(orders[input.sort])
      return {
        website: site.workspace.domain, engine: input.engine, period: range, compared_with: compare,
        ...listed(rows, input.limit),
        rows: rows.slice(0, input.limit).map((row) => ({
          [input.by]: row.key, clicks: row.clicks, impressions: row.impressions, ctr_percent: percent(row.ctr),
          position: row.currentReturned ? round(row.position) : null,
          previous: row.previous ? { clicks: row.previous.clicks, impressions: row.previous.impressions, position: round(row.previous.position) } : null,
        })),
        note: input.engine === "google"
          ? "Google leaves out rare searches for privacy, so these don't add up to the totals in get_performance."
          : "Bing reports by week. An empty list can also mean Bing isn't connected or didn't answer.",
      }
    },
  })

  add(server, "get_ai_search", {
    title: "Get AI search",
    description: "How AI assistants treat the website: visits each one sent, and the tracked questions with whether each assistant cited the website the last time it was asked.",
    input: z.object({ website, ...dates, answers: z.boolean().default(false).describe("Include the start of each assistant's answer and the pages it cited") }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/ai-search")
      const { range, compare } = periods(input)
      const id = site.workspace.id
      const [now, before, checks] = await Promise.all([getAiBreakdown(id, range), getAiBreakdown(id, compare), getAiCitations(id)])
      const earlier = new Map(before.map((row) => [row.aiSource, row.sessions]))
      const names = new Map<string, string>(AI_SOURCES.map((source) => [source.id, source.name]))
      // Newest first, so the first check of a question by an assistant is its latest.
      const latest = [...new Map([...checks].reverse().map((check) => [`${check.platform}\0${check.prompt.toLowerCase()}`, check])).values()]
      const max = input.answers ? 20 : 100
      return {
        website: site.workspace.domain, period: range, compared_with: compare,
        visits: now.map((row) => ({ assistant: names.get(row.aiSource) ?? row.aiSource, visits: row.sessions, previous: earlier.get(row.aiSource) ?? 0, conversions: row.conversions })),
        questions: {
          cited: latest.filter((check) => check.wasCited).length,
          ...listed(latest, max),
          rows: latest.slice(0, max).map((check) => ({
            question: check.prompt, assistant: names.get(check.platform) ?? check.platform, cited: check.wasCited, cited_page: check.citedUrl, checked: check.checkedAt,
            ...(input.answers ? { answer: shorten(check.answer, 1200), sources: check.sources?.slice(0, 10).map((source) => source.url) ?? [] } : {}),
          })),
        },
        note: "Many visits from AI assistants arrive unlabelled, so the real number is higher.",
      }
    },
  })

  add(server, "list_keywords", {
    title: "List target keywords",
    description: "The keywords the website wants to rank for: priority, topic, search volume, difficulty, position on Google over the last 28 days, whether Google's AI Overview cites the website, and the blog planned for each.",
    input: z.object({
      website,
      priority: z.enum(["high", "medium", "low"]).optional(),
      topic: z.string().trim().max(120).optional().describe("Only this topic group"),
      without_blog: z.boolean().default(false).describe("Only keywords with no blog planned or published"),
      limit: limit(100, 500),
    }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/keywords")
      const rows = (await getTargetKeywords(site.workspace.id))
        .filter((row) => (!input.priority || row.priority === input.priority) && (!input.topic || row.cluster?.toLowerCase() === input.topic.toLowerCase()) && (!input.without_blog || !row.content))
      return {
        website: site.workspace.domain,
        ...listed(rows, input.limit),
        rows: rows.slice(0, input.limit).map((row) => ({
          keyword: row.keyword, priority: row.priority, topic: row.cluster, intent: row.intent, volume: row.volume, difficulty: row.difficulty,
          page: row.targetUrl, notes: row.notes,
          google_28_days: row.search ? { clicks: row.search.clicks, impressions: row.search.impressions, position: round(row.search.position) } : null,
          ai_overview: row.aiOverview, blog: row.content ? { title: row.content.title, status: row.content.status } : null,
        })),
      }
    },
  })

  add(server, "list_content", {
    title: "List content",
    description: "The writing board: every blog and refresh with its stage (planned, research, writing, review, published), target keyword, dates and what is holding it up.",
    input: z.object({ website, status: z.enum(CONTENT_STATUSES.map((status) => status.id)).optional(), limit: limit(100, 500) }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/content")
      const rows = (await getContentItems(site.workspace.id)).filter((item) => !input.status || item.status === input.status)
      return {
        website: site.workspace.domain,
        ...listed(rows, input.limit),
        rows: rows.slice(0, input.limit).map((item) => ({
          title: item.title, status: item.status, type: item.kind, keyword: item.targetKeyword, page: item.targetUrl,
          planned_for: item.plannedPublishDate, published: item.publishedAt, blocked: item.blocked ? item.blockedReason ?? true : false, notes: item.notes,
        })),
      }
    },
  })

  add(server, "get_audit", {
    title: "Get site audit",
    description: "The latest site audit: overall score, the problems still open with how to fix each and the pages affected, and the weakest pages. Give page for everything about one page.",
    input: z.object({ website, page: z.string().max(2000).optional().describe("A page path such as /pricing, or its full address"), limit: limit(30, 100) }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/audits")
      const id = site.workspace.id
      const latest = (await listAuditRuns(id)).find((run) => run.status === "done")
      const run = latest ? await getAuditRun(id, latest.id) : null
      if (!run?.data) return { website: site.workspace.domain, note: "No finished audit yet. Someone needs to run one on the Audits page." }
      const done = await getDoneKeys(id)
      const pages = scoreReport(run.data).map((page) => ({ ...page, issues: page.issues.filter((issue) => stateOf(issue, done, run.startedAt) !== "done") }))
      const audited = run.startedAt.toISOString().slice(0, 10)
      const describe = (issue: (typeof pages)[number]["issues"][number]) => ({
        problem: plain(issue.title), severity: SEVERITY_LABEL[issue.sev], area: issue.cat, why: shorten(plain(issue.note ?? issue.ev), 600), fix: issue.steps.map(plain), where: plain(issue.where),
      })
      if (input.page) {
        const path = URL.canParse(input.page) ? new URL(input.page).pathname : input.page
        const tidy = (value: string) => `/${value.replace(/^\/+|\/+$/g, "")}`
        const found = pages.find(({ page }) => tidy(page.path) === tidy(path))
        if (!found) throw new AgentError("That page isn't in the latest audit.")
        return { website: site.workspace.domain, audited, page: found.page.path, title: found.page.title, score: found.scores.all, problems: found.issues.map(describe) }
      }
      const problems = new Map<string, ReturnType<typeof describe> & { pages: string[] }>()
      for (const { page, issues } of pages) for (const issue of issues) {
        // The same problem on several pages is one entry with all of them.
        const key = `${issue.id}|${issue.title}`
        const entry = problems.get(key) ?? { ...describe(issue), pages: [] }
        entry.pages.push(page.path)
        problems.set(key, entry)
      }
      const order = Object.values(SEVERITY_LABEL)
      const ranked = [...problems.values()].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || b.pages.length - a.pages.length)
      const overview = auditOverview(run.data, done, run.startedAt)
      return {
        website: site.workspace.domain, audited, score: overview.avg, pages_checked: overview.pages, critical_open: overview.criticalOpen,
        problems: { ...listed(ranked, input.limit), rows: ranked.slice(0, input.limit).map((entry) => ({ ...entry, page_count: entry.pages.length, pages: entry.pages.slice(0, 10) })) },
        weakest_pages: [...pages].sort((a, b) => a.scores.all - b.scores.all).slice(0, 10).map(({ page, scores, issues }) => ({ page: page.path, score: scores.all, open_problems: issues.length })),
      }
    },
  })

  add(server, "get_indexing", {
    title: "Get indexing",
    description: "Whether Google has each page in its index, from the latest check: a summary, then the pages that aren't on Google with the reason and what to do.",
    input: z.object({ website, show: z.enum(["problems", "all"]).default("problems"), limit: limit(50, 250) }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/indexing")
      const [pages, run] = await Promise.all([getIndexPages(site.workspace.id), getLatestIndexRun(site.workspace.id)])
      if (!pages.length) return { website: site.workspace.domain, note: "No pages checked yet. Someone needs to press Check pages on the Indexing page." }
      const rows = input.show === "all" ? pages : pages.filter((page) => page.droppedAt || !["indexed", "expected"].includes(page.group))
      return {
        website: site.workspace.domain, last_check: run?.startedAt.toISOString().slice(0, 10) ?? null, summary: summarizeIndex(pages),
        ...listed(rows, input.limit),
        rows: rows.slice(0, input.limit).map((page) => ({
          page: page.url, state: page.label, advice: page.advice, last_crawled: page.lastCrawlTime, dropped_from_google: page.droppedAt?.toISOString().slice(0, 10) ?? null,
        })),
      }
    },
  })

  add(server, "get_competitors", {
    title: "Get competitors",
    description: "The tracked competitors with their latest figures, and keywords compared: gap (they rank, this website doesn't), behind (they rank higher) or ahead.",
    input: z.object({ website, show: z.enum(["gap", "behind", "ahead"]).default("gap"), limit: limit(50, 250) }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/competitors")
      const cards = await getCompetitorCards(site.workspace.id)
      if (!cards.length) return { website: site.workspace.domain, note: "No competitors added yet." }
      const [comparison, own] = await Promise.all([getKeywordComparison(site.workspace.id, cards), getOwnSummary(site.workspace.id)])
      const rows = comparison.filter((row) => row.status === input.show)
      const domains = new Map(cards.map((card) => [card.id, card.domain]))
      return {
        website: site.workspace.domain, this_website: own ? { date: own.date, keywords: own.keywordsCount, top_ten: own.topTen } : null,
        competitors: cards.map((card) => ({
          name: card.name, domain: card.domain, date: card.latest?.date ?? null, keywords: card.latest?.keywordsCount ?? null, top_ten: card.topTen,
          estimated_monthly_visits: card.latest?.traffic ?? null, authority: card.authority?.authorityScore ?? null,
        })),
        keywords: {
          show: input.show, ...listed(rows, input.limit),
          rows: rows.slice(0, input.limit).map((row) => ({
            keyword: row.keyword, volume: row.volume, difficulty: row.difficulty, intent: row.intent, position: row.you ? round(row.you.position) : null,
            competitor_positions: Object.fromEntries(Object.entries(row.rivals).map(([id, position]) => [domains.get(id) ?? id, position])), already_a_target: row.isTarget,
          })),
        },
      }
    },
  })

  add(server, "get_backlinks", {
    title: "Get backlinks",
    description: "Links from other websites over time: linking websites, total links, authority, and how many were gained and lost.",
    input: z.object({ website, ...dates, range: dates.range.default("180d") }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/backlinks")
      const { range } = periods(input)
      const snapshots = await getBacklinkSeries(site.workspace.id, range)
      return {
        website: site.workspace.domain, period: range,
        ...(snapshots.length ? {} : { note: "No backlink figures for this period." }),
        // The most recent hundred, oldest first.
        history: snapshots.slice(-100).map((row) => ({
          date: row.date, linking_websites: row.referringDomains, links: row.totalBacklinks, authority: row.domainRating, gained: row.newDomains, lost: row.lostDomains,
        })),
      }
    },
  })

  add(server, "list_notes", {
    title: "List notes",
    description: "Dated notes that explain changes on the charts, such as Google updates, launches and campaigns. Check these before explaining a rise or fall.",
    input: z.object({ website, ...dates, range: dates.range.default("365d") }),
    run: async (input) => {
      const site = await openWebsite(input.website, "/annotations")
      const { range } = periods(input)
      // Notes can be newer than the latest search figures.
      const until = input.to ? range.to : toISO(new Date())
      const notes = await getAnnotations(site.workspace.id, { from: range.from, to: until })
      return {
        website: site.workspace.domain, period: { from: range.from, to: until },
        notes: notes.slice(0, 200).map((note) => ({ date: note.date, until: note.endDate, title: note.title, details: note.description, type: note.type })),
      }
    },
  })
}

type Row = ReturnType<typeof comparePerformanceRows>[number]
