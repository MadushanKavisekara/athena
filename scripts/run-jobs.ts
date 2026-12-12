import { createHash } from "node:crypto"
import { and, eq, isNull } from "drizzle-orm"
import { db, dbReady } from "../src/db"
import { syncRuns, workspaces } from "../src/db/schema"
import { findDueJobs, prepareJob, type DueJob } from "../src/lib/jobs/schedule"

/**
 * The morning schedule, run from GitHub Actions (.github/workflows/morning-jobs.yml).
 * Cloudflare's free plan gives background work 10 ms of computing, so the
 * daily update, weekly audit and index check run here, on a normal computer,
 * against the same D1 database (DATABASE=remote, through Wrangler). Each job decides for itself
 * whether it is due, exactly as the in-app schedule does.
 *
 * JOBS_CONCURRENCY sets how many run at once. With JOBS_SHARD_COUNT above 1,
 * several copies of this script split the websites between them (each copy
 * gets JOBS_SHARD_INDEX 0, 1, ...), so the schedule keeps up as sites are added.
 *
 * JOBS_ONLY_NEW=1 runs only the first update of websites that have never had a
 * successful one. The hourly workflow uses it, so someone who just connected
 * Google sees their history within the hour instead of the next morning.
 */
const CONCURRENCY = positive(process.env.JOBS_CONCURRENCY, 6)
const SHARD_COUNT = positive(process.env.JOBS_SHARD_COUNT, 1)
const SHARD_INDEX = Number(process.env.JOBS_SHARD_INDEX ?? 0)
const ONLY_NEW = process.env.JOBS_ONLY_NEW === "1"

/** Daily updates first (every page reads from them), then the weekly jobs. */
const ORDER: Record<DueJob["job"], number> = { sync: 0, index: 1, audit: 2, ai: 3 }

function positive(value: string | undefined, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/** A website always lands in the same shard, so its jobs never run twice. */
function shardOf(workspaceId: string, count: number) {
  return createHash("sha256").update(workspaceId).digest().readUInt32BE(0) % count
}

/** Websites without a single successful update yet. */
async function neverUpdated() {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .leftJoin(syncRuns, and(eq(syncRuns.workspaceId, workspaces.id), eq(syncRuns.status, "success")))
    .where(isNull(syncRuns.id))
  return new Set(rows.map((row) => row.id))
}

async function main() {
  // DATABASE=remote: the live D1 database, reached with CLOUDFLARE_API_TOKEN.
  await dbReady
  if (!Number.isInteger(SHARD_INDEX) || SHARD_INDEX < 0 || SHARD_INDEX >= SHARD_COUNT) {
    throw new Error("JOBS_SHARD_INDEX must be between 0 and JOBS_SHARD_COUNT - 1.")
  }
  const started = Date.now()
  const fresh = ONLY_NEW ? await neverUpdated() : null
  const jobs = (await findDueJobs())
    .filter((job) => shardOf(job.workspaceId, SHARD_COUNT) === SHARD_INDEX)
    .filter((job) => !fresh || (job.job === "sync" && fresh.has(job.workspaceId)))
    .sort((a, b) => ORDER[a.job] - ORDER[b.job])
  if (jobs.length === 0) console.log(ONLY_NEW ? "No new websites are waiting for their first update." : "Nothing is due.")
  const counts = { sync: 0, index: 0, audit: 0, ai: 0 }
  let finished = 0
  let failed = 0
  const queue = [...jobs]
  const worker = async () => {
    while (queue.length) {
      const job = queue.shift()!
      try {
        const execute = await prepareJob(job.workspaceId, job.job)
        if (!execute) continue
        await execute()
        finished++
        counts[job.job]++
      } catch {
        failed++
        console.error(`The ${job.job} job for one website stopped unexpectedly.`)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  const minutes = ((Date.now() - started) / 60000).toFixed(1)
  console.log(
    `Morning schedule (part ${SHARD_INDEX + 1} of ${SHARD_COUNT}): ${finished} finished ` +
    `(${counts.sync} daily updates, ${counts.index} index checks, ${counts.audit} audits, ${counts.ai} AI checks), ${failed} failed, in ${minutes} minutes.`,
  )
  process.exit(failed ? 1 : 0)
}

main().catch(() => {
  console.error("Morning schedule failed. Check the database connection and settings.")
  process.exit(1)
})
