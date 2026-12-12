import { createFileRoute } from "@tanstack/react-router"
import { findDueJobs, type DueJob } from "@/lib/jobs/schedule"
import { appOrigin } from "@/lib/appOrigin"
import { verifyCronSecret } from "@/lib/security"
import { consumeRequestLimit, REQUEST_LIMITS, requestLimitResponse } from "@/lib/requestLimits"

/** Jobs handed over at once. Each runs in its own request with its own time limit. */
const CONCURRENCY = 5

/**
 * The morning schedule. It works out what is due (the daily update, the
 * weekly audit and index check) and hands each job to /api/cron/job, so one
 * slow site can't use up the time the others need. Only answers to
 * CRON_SECRET as a bearer token, since it sits outside the sign-in.
 */
export const Route = createFileRoute("/api/cron/sync")({
  server: {
    handlers: {
      GET: async ({ request }) => {
      if (!verifyCronSecret(request)) {
        return Response.json({ error: "Not allowed." }, { status: 401 })
      }
      try { await consumeRequestLimit("cron", "installation", REQUEST_LIMITS.cron) } catch (error) {
        return requestLimitResponse(error)
      }
      try {
        const jobs = await findDueJobs()
        const queue = [...jobs]
        let started = 0
        let failed = 0
        const worker = async () => {
          while (queue.length) {
            const job = queue.shift()!
            if (await handOver(job)) started++
            else failed++
          }
        }
        await Promise.all(Array.from({ length: CONCURRENCY }, worker))
        console.log(`Morning schedule: ${started} jobs started, ${failed} could not start.`)
        return Response.json({ started, failed }, { status: failed ? 207 : 200, headers: { "Cache-Control": "private, no-store" } })
      } catch {
        console.error("Morning schedule failed. Check the server configuration.")
        return Response.json({ error: "Morning schedule failed. Check the server configuration." }, { status: 500 })
      }
      },
    },
  },
})

async function handOver(job: DueJob) {
  try {
    const response = await fetch(`${appOrigin()}/api/cron/job`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.CRON_SECRET}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(job),
      signal: AbortSignal.timeout(20_000),
    })
    if (!response.ok) console.error(`Morning schedule: ${job.job} job returned ${response.status}.`)
    return response.ok
  } catch {
    console.error(`Morning schedule: the ${job.job} job could not be reached.`)
    return false
  }
}
