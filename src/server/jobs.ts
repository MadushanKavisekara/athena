import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/db"
import { syncRuns, workspaces } from "@/db/schema"
import { findDueJobs, prepareJob, JOBS, type DueJob } from "@/lib/jobs/schedule"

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

export type JobMessage = DueJob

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

/** One queued job. Throws so the queue tries again (twice) if it fails. */
export async function runJob(message: JobMessage) {
  if (!JOBS.includes(message.job) || typeof message.workspaceId !== "string") return
  const execute = await prepareJob(message.workspaceId, message.job)
  if (!execute) return
  await execute()
}
