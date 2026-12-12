import "@tanstack/react-start/server-only"
import { and, eq, isNull, ne, sql } from "drizzle-orm"
import { db, inList } from "@/db"
import { appUsers, auditRuns, connections, googleCredentials, indexRuns, seoDataConnections, workspaces } from "@/db/schema"
import { weeklyAiCheckSites } from "@/db/aiTracker"
import { runWeeklyAiCheck } from "@/lib/ai/weekly"
import { dueSources, syncSources } from "@/lib/sync/syncAll"
import { prepareAudit } from "./audit"
import { prepareIndexCheck } from "./indexCheck"
import { resolveHiddenPages } from "@/lib/sidebarOrder"

export const JOBS = ["sync", "audit", "index", "ai"] as const
export type JobName = (typeof JOBS)[number]
export type DueJob = { workspaceId: string; job: JobName }

/**
 * Weekly jobs are due six and a half days after the last one finished, so the
 * daily schedule (which may start late in its hour) never
 * slides a week into eight days.
 */
const WEEK_MS = 6.5 * 24 * 60 * 60 * 1000
/** A failed weekly job is tried again the next morning, not the same day. */
const RETRY_MS = 20 * 60 * 60 * 1000
/**
 * Sign-ins last 30 days, so an owner who hasn't signed in for 45 has stopped
 * using Athena. Their weekly audit and index check (the slow, costly jobs)
 * pause until they come back. The daily update keeps going, so the Search
 * Console archive has no gaps.
 */
const DORMANT_MS = 45 * 24 * 60 * 60 * 1000

/**
 * What the morning schedule should start: the daily update for every site
 * with a source to update, and the weekly audit and index check where the
 * last one is a week old and the page is not turned off. Pass a workspace to
 * ask about that one only.
 */
export async function findDueJobs(now = new Date(), workspaceId?: string): Promise<DueJob[]> {
  const sites = await db
    .select({
      id: workspaces.id,
      ownerEmail: workspaces.ownerEmail,
      gscProperty: workspaces.gscProperty,
      hiddenPages: workspaces.hiddenPages,
      hasGoogle: googleCredentials.workspaceId,
      lastSignInAt: appUsers.lastSignInAt,
    })
    .from(workspaces)
    .innerJoin(appUsers, and(eq(appUsers.email, workspaces.ownerEmail), eq(appUsers.active, true)))
    .leftJoin(googleCredentials, eq(googleCredentials.workspaceId, workspaces.id))
    .where(and(eq(workspaces.isSample, false), isNull(workspaces.archivedAt), workspaceId ? eq(workspaces.id, workspaceId) : undefined))
  if (sites.length === 0) return []
  const ids = sites.map((s) => s.id)

  const [sources, audits, checks, skippedGsc, aiSites, research] = await Promise.all([
    dueSources(workspaceId),
    lastRuns(auditRuns, ids, ne(auditRuns.origin, "import")),
    lastRuns(indexRuns, ids),
    db
      .select({ workspaceId: connections.workspaceId })
      .from(connections)
      .where(and(
        inList(connections.workspaceId, ids),
        eq(connections.provider, "gsc"),
        eq(connections.status, "skipped"),
      )),
    weeklyAiCheckSites(ids),
    db.select({ workspaceId: seoDataConnections.workspaceId, ownerEmail: seoDataConnections.ownerEmail, key: seoDataConnections.encryptedCredentials })
      .from(seoDataConnections).where(inList(seoDataConnections.workspaceId, ids)),
  ])
  const canResearch = new Set(research.filter((r) => r.key).map((r) => `${r.workspaceId}|${r.ownerEmail}`))
  const syncing = new Set(sources.map((s) => s.workspaceId))
  const gscSkipped = new Set(skippedGsc.map((s) => s.workspaceId))

  const jobs: DueJob[] = []
  for (const site of sites) {
    // A page turned off in the sidebar pauses its weekly job too. The daily
    // update still runs, since every other page reads from it.
    const hidden = resolveHiddenPages(site.hiddenPages)
    const dormant = Boolean(site.lastSignInAt && now.getTime() - new Date(site.lastSignInAt).getTime() > DORMANT_MS)
    if (syncing.has(site.id)) jobs.push({ workspaceId: site.id, job: "sync" })
    if (dormant) continue
    if (!hidden.includes("/audits") && weeklyDue(audits.get(site.id), now)) jobs.push({ workspaceId: site.id, job: "audit" })
    const canCheck = Boolean(site.gscProperty && site.hasGoogle) && !gscSkipped.has(site.id) && !hidden.includes("/indexing")
    if (canCheck && weeklyDue(checks.get(site.id), now)) jobs.push({ workspaceId: site.id, job: "index" })
    // The weekly AI check spends DataForSEO credit, so it runs only when the
    // owner switched it on and their account is still connected.
    const ai = aiSites.get(site.id)
    const lastAi = ai?.lastRunAt ? new Date(ai.lastRunAt) : null
    if (ai && !hidden.includes("/ai-search") && canResearch.has(`${site.id}|${site.ownerEmail}`) &&
        (!lastAi || now.getTime() - lastAi.getTime() >= WEEK_MS)) jobs.push({ workspaceId: site.id, job: "ai" })
  }
  return jobs
}

type RunTimes = { lastDone: Date | null; lastStarted: Date | null; running: boolean }

function weeklyDue(runs: RunTimes | undefined, now: Date) {
  if (!runs) return true
  if (runs.running) return false
  if (runs.lastStarted && now.getTime() - runs.lastStarted.getTime() < RETRY_MS) return false
  return !runs.lastDone || now.getTime() - runs.lastDone.getTime() >= WEEK_MS
}

async function lastRuns(
  table: typeof auditRuns | typeof indexRuns,
  ids: string[],
  filter?: ReturnType<typeof ne>,
) {
  // Matches the pages' own rule: a run still "running" after this long died.
  const rows = await db
    .select({
      workspaceId: table.workspaceId,
      lastDone: sql<number | null>`max(case when ${table.status} = 'done' then ${table.startedAt} end)`,
      lastStarted: sql<number | null>`max(${table.startedAt})`,
      running: sql<number>`max(${table.status} = 'running' and ${table.startedAt} > ${Date.now() - 2 * 60 * 60 * 1000})`,
    })
    .from(table)
    .where(and(inList(table.workspaceId, ids), filter))
    .groupBy(table.workspaceId)
  return new Map(rows.map((r) => [r.workspaceId, {
    lastDone: r.lastDone ? new Date(r.lastDone) : null,
    lastStarted: r.lastStarted ? new Date(r.lastStarted) : null,
    running: Boolean(r.running),
  }]))
}

/**
 * Starts one job and returns the work to finish in the background, or null
 * when it is no longer due (another request already started it).
 */
export async function prepareJob(workspaceId: string, job: JobName) {
  const due = await findDueJobs(new Date(), workspaceId)
  if (!due.some((d) => d.job === job)) return null
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId))
  if (!workspace) return null

  if (job === "sync") {
    const sources = await dueSources(workspaceId)
    return async () => { await syncSources(sources) }
  }
  if (job === "ai") return async () => { await runWeeklyAiCheck(workspace) }
  if (job === "audit") return (await prepareAudit(workspace, "scheduled")).execute
  return (await prepareIndexCheck(workspace, true)).execute
}
