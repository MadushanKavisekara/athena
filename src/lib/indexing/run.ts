import { searchconsole } from "@/lib/google/api"
import { and, desc, eq, gte, sql } from "drizzle-orm"
import { subDays } from "date-fns"
import { db } from "@/db"
import { gscPageDaily, indexPages, type IndexSitemap, type Workspace } from "@/db/schema"
import { authorizedGoogleClient, persistClientTokens } from "@/lib/google/oauth"
import { readSitemap } from "@/lib/audit/crawl"
import type { AuditConfig } from "@/lib/audit/config"
import { toISO } from "@/lib/dates"
import { explainCoverage } from "./states"
import { publicFetch } from "../publicFetch"

/**
 * Google allows 2,000 inspections a day per property. Capping a run well below
 * that leaves room to run it again the same day after fixing something.
 */
export const MAX_PAGES = 300
const CONCURRENCY = 8

type Target = { url: string; inSitemap: boolean }

export async function runIndexCheck(input: {
  workspace: Workspace
  config: AuditConfig
  onStart: (total: number, sitemaps: IndexSitemap[]) => Promise<void>
  onProgress: (checked: number) => Promise<void>
  /** Stop starting new pages after this time, so the run ends inside its time limit. */
  deadline?: number
}) {
  const { workspace, config } = input
  const property = workspace.gscProperty
  if (!property) throw new Error("Choose a Search Console property in Settings, Integrations first.")

  const auth = await authorizedGoogleClient(workspace.id)
  const client = searchconsole({ version: "v1", auth })

  const sitemaps = await listSitemaps(client, property)
  const targets = await collectTargets(workspace.id, config, sitemaps)
  await input.onStart(targets.length, sitemaps)
  if (targets.length === 0) {
    throw new Error("No pages to check. Add a sitemap to your site, or sync Search Console first.")
  }

  let checked = 0
  let stopped: string | null = null
  const queue = [...targets]
  const worker = async () => {
    while (queue.length && !stopped) {
      if (input.deadline && Date.now() > input.deadline) return
      const target = queue.shift()!
      try {
        const res = await client.urlInspection.index.inspect({
          requestBody: { inspectionUrl: target.url, siteUrl: property },
        })
        await saveResult(workspace.id, target, res.data.inspectionResult ?? {})
      } catch (error) {
        const message = readableError(error)
        if (message.quota) {
          stopped = message.text
          return
        }
        await saveError(workspace.id, target, message.text)
      }
      checked++
      await input.onProgress(checked)
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  await persistClientTokens(workspace.id, auth)
  if (stopped) throw new Error(stopped)
  return { checked, total: targets.length, unfinished: targets.length - checked }
}

async function listSitemaps(
  client: ReturnType<typeof searchconsole>,
  siteUrl: string,
): Promise<IndexSitemap[]> {
  const res = await client.sitemaps.list({ siteUrl })
  return (res.data.sitemap ?? []).map((s) => ({
    path: s.path ?? "",
    lastSubmitted: s.lastSubmitted ?? null,
    lastDownloaded: s.lastDownloaded ?? null,
    isPending: Boolean(s.isPending),
    errors: Number(s.errors ?? 0),
    warnings: Number(s.warnings ?? 0),
    submitted: s.contents?.reduce((a, c) => a + Number(c.submitted ?? 0), 0) ?? null,
  }))
}

/**
 * Pages worth asking about: everything in the sitemap, then pages that have
 * had search impressions lately, then pages checked before (so a page that
 * leaves the sitemap is still followed). Pages never checked, or checked
 * longest ago, go first, so a run cut short picks up where the last one
 * stopped.
 */
async function collectTargets(
  workspaceId: string,
  config: AuditConfig,
  sitemaps: IndexSitemap[],
): Promise<Target[]> {
  const base = await liveOrigin(config.site.replace(/\/+$/, ""))
  const host = new URL(base).host
  const sources = sitemaps.length
    ? sitemaps.map((s) => s.path).slice(0, 5)
    : [config.sitemap || `${base}/sitemap.xml`]

  const inSitemap = new Set<string>()
  for (const source of sources) {
    const result = await readSitemap(source, base, host, config)
    for (const url of result.urls) inSitemap.add(url)
  }

  const since = toISO(subDays(new Date(), 90))
  const searched = await db
    .select({ page: gscPageDaily.page })
    .from(gscPageDaily)
    .where(and(eq(gscPageDaily.workspaceId, workspaceId), gte(gscPageDaily.date, since)))
    .groupBy(gscPageDaily.page)
    .orderBy(desc(sql`sum(${gscPageDaily.impressions})`))
    .limit(MAX_PAGES)

  const known = await db
    .select({ url: indexPages.url, checkedAt: indexPages.checkedAt })
    .from(indexPages)
    .where(eq(indexPages.workspaceId, workspaceId))
  const lastChecked = new Map(known.map((row) => [row.url, row.checkedAt?.getTime() ?? 0]))

  const seen = new Set<string>()
  const targets: Target[] = []
  const add = (url: string) => {
    const clean = url.split("#")[0]
    if (!clean || seen.has(clean)) return
    seen.add(clean)
    targets.push({ url: clean, inSitemap: inSitemap.has(clean) })
  }
  for (const url of inSitemap) add(url)
  for (const row of searched) add(row.page)
  for (const row of known) add(row.url)
  return targets
    .slice(0, MAX_PAGES)
    .sort((a, b) => (lastChecked.get(a.url) ?? 0) - (lastChecked.get(b.url) ?? 0))
}

/**
 * The address people type often redirects to the www version of the site.
 * Google indexes the address it lands on, so that is the one to ask about.
 */
async function liveOrigin(site: string) {
  try {
    const res = await publicFetch(site, { redirect: "follow", signal: AbortSignal.timeout(15_000) })
    return new URL(res.url).origin
  } catch {
    return site
  }
}

type InspectionResult = {
  inspectionResultLink?: string | null
  indexStatusResult?: {
    verdict?: string | null
    coverageState?: string | null
    robotsTxtState?: string | null
    indexingState?: string | null
    pageFetchState?: string | null
    lastCrawlTime?: string | null
    googleCanonical?: string | null
    userCanonical?: string | null
  } | null
}

async function previousOf(workspaceId: string, url: string) {
  const [row] = await db
    .select()
    .from(indexPages)
    .where(and(eq(indexPages.workspaceId, workspaceId), eq(indexPages.url, url)))
  return row ?? null
}

async function saveResult(workspaceId: string, target: Target, result: InspectionResult) {
  const status = result.indexStatusResult ?? {}
  const prev = await previousOf(workspaceId, target.url)
  const now = new Date()
  const wasIndexed = prev?.checkedAt
    ? explainCoverage(prev.coverageState, prev.verdict).group === "indexed"
    : false
  const isIndexed = explainCoverage(status.coverageState ?? null, status.verdict ?? null).group === "indexed"

  const row = {
    workspaceId,
    url: target.url,
    inSitemap: target.inSitemap,
    verdict: status.verdict ?? null,
    coverageState: status.coverageState ?? null,
    robotsTxtState: status.robotsTxtState ?? null,
    indexingState: status.indexingState ?? null,
    pageFetchState: status.pageFetchState ?? null,
    lastCrawlTime: status.lastCrawlTime ?? null,
    googleCanonical: status.googleCanonical ?? null,
    userCanonical: status.userCanonical ?? null,
    inspectionLink: result.inspectionResultLink ?? null,
    checkedAt: now,
    previousVerdict: prev?.checkedAt ? prev.verdict : null,
    previousCoverageState: prev?.checkedAt ? prev.coverageState : null,
    droppedAt: isIndexed ? null : wasIndexed ? now : (prev?.droppedAt ?? null),
    error: null,
  }
  await db
    .insert(indexPages)
    .values(row)
    .onConflictDoUpdate({ target: [indexPages.workspaceId, indexPages.url], set: row })
}

async function saveError(workspaceId: string, target: Target, message: string) {
  await db
    .insert(indexPages)
    .values({ workspaceId, url: target.url, inSitemap: target.inSitemap, error: message })
    .onConflictDoUpdate({
      target: [indexPages.workspaceId, indexPages.url],
      set: { inSitemap: target.inSitemap, error: message },
    })
}

function readableError(error: unknown): { text: string; quota: boolean } {
  const message = error instanceof Error ? error.message : String(error)
  const status = (error as { code?: number; status?: number })?.code ?? (error as { status?: number })?.status
  if (status === 429 || /quota|rate limit/i.test(message)) {
    return {
      text: "Google's daily limit for page checks was reached. The pages checked so far are saved; run it again tomorrow for the rest.",
      quota: true,
    }
  }
  if (/invalid_grant/i.test(message)) {
    return { text: "Google access expired. Reconnect Google in Settings, Integrations.", quota: true }
  }
  if (/not part of this property|does not belong|not in property/i.test(message)) {
    return { text: "This address isn't part of your Search Console property.", quota: false }
  }
  return { text: message.slice(0, 200), quota: false }
}
