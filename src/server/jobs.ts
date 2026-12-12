import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/db"
import { syncRuns, workspaces } from "@/db/schema"
import { findDueJobs, prepareJob, JOBS, type DueJob } from "@/lib/jobs/schedule"
import { prepareAudit } from "@/lib/jobs/audit"
import { prepareIndexCheck } from "@/lib/jobs/indexCheck"
import { after } from "@/server/request"

/**
 * The morning schedule, run by Cloudflare itself (the cron triggers in
 * wrangler.jsonc). It works out what is due and puts each job on the jobs
 * queue, so every website's update runs in its own invocation with its own
 * time and query limits, and one slow site can't hold up the others.
 *
 * 00:45 UTC: everything due (daily updates, weekly audits, index checks, AI
 * checks). Every hour: only the first update of websites that never had a
 * successful one, so a new site sees its history within the hour.
 */
export const DAILY_CRON = "45 0 * * *"

/** A due job, or an audit or index check someone started by hand. */
export type JobMessage = DueJob | { job: "audit-run" | "index-run"; workspaceId: string; runId: string }

/** Websites without a single successful update yet. */
async function neverUpdated() {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .leftJoin(syncRuns, and(eq(syncRuns.workspaceId, workspaces.id), eq(syncRuns.status, "success")))
    .where(isNull(syncRuns.id))
  return new Set(rows.map((row) => row.id))
}

/** Daily updates first (every page reads from them), then the weekly jobs. */
const ORDER: Record<DueJob["job"], number> = { sync: 0, index: 1, audit: 2, ai: 3 }

export async function scheduleJobs(cron: string, queue: Queue<JobMessage>) {
  const onlyNew = cron !== DAILY_CRON
  const fresh = onlyNew ? await neverUpdated() : null
  const jobs = (await findDueJobs())
    .filter((job) => !fresh || (job.job === "sync" && fresh.has(job.workspaceId)))
    .sort((a, b) => ORDER[a.job] - ORDER[b.job])
  // sendBatch takes up to 100 messages at a time.
  for (let i = 0; i < jobs.length; i += 100) {
    await queue.sendBatch(jobs.slice(i, i + 100).map((body) => ({ body })))
  }
  console.log(onlyNew
    ? `First updates: ${jobs.length} queued.`
    : `Morning schedule: ${jobs.length} jobs queued.`)
}

/**
 * Puts work on the jobs queue, where it gets minutes instead of the 30
 * seconds left after a response. Without the queue (scripts, tests) it runs
 * after the response, as before.
 */
export async function queueOrRun(message: JobMessage, fallback: () => Promise<unknown>) {
  try {
    const { env } = await import("cloudflare:workers")
    const queue = (env as { JOBS?: Queue<JobMessage> }).JOBS
    if (queue) return void (await queue.send(message))
  } catch {
    // Not on Cloudflare.
  }
  after(fallback)
}

/** One queued job. Throws so the queue tries again (twice) if it fails. */
export async function runJob(message: JobMessage) {
  if (typeof message.workspaceId !== "string") return
  if (message.job === "audit-run" || message.job === "index-run") {
    const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, message.workspaceId))
    if (!workspace) return
    const { execute } = message.job === "audit-run"
      ? await prepareAudit(workspace, "run", message.runId)
      : await prepareIndexCheck(workspace, false, message.runId)
    await execute()
    return
  }
  if (!JOBS.includes(message.job)) return
  const execute = await prepareJob(message.workspaceId, message.job)
  if (!execute) return
  await execute()
}
