import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"
import { JOBS, prepareJob } from "@/lib/jobs/schedule"
import { verifyCronSecret } from "@/lib/security"
import { consumeRequestLimit, requestLimitResponse } from "@/lib/requestLimits"
import { after } from "@/server/request"

const jobSchema = z.object({
  workspaceId: z.string().min(1).max(200),
  job: z.enum(JOBS),
})

/**
 * Runs one job handed over by the morning schedule. It answers straight away
 * and finishes the work in the background. Like the schedule, it only
 * answers to CRON_SECRET. Background work after a response gets about 30
 * seconds, so the daily run normally goes through the cron triggers and the
 * jobs queue instead (src/server/jobs.ts).
 */
export const Route = createFileRoute("/api/cron/job")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!verifyCronSecret(request)) return Response.json({ error: "Not allowed." }, { status: 401 })
        const parsed = jobSchema.safeParse(await request.json().catch(() => null))
        if (!parsed.success) return Response.json({ error: "Unknown job." }, { status: 400 })
        const { workspaceId, job } = parsed.data
        try {
          await consumeRequestLimit("cron-job", `${job}:${workspaceId}`, { count: 2, seconds: 3600 })
        } catch (error) {
          return requestLimitResponse(error)
        }
        try {
          const execute = await prepareJob(workspaceId, job)
          if (!execute) return Response.json({ started: false }, { status: 200 })
          after(async () => {
            try {
              await execute()
            } catch {
              console.error(`The ${job} job stopped unexpectedly.`)
            }
          })
          return Response.json({ started: true }, { status: 202 })
        } catch {
          console.error(`The ${job} job could not start.`)
          return Response.json({ error: "The job could not start." }, { status: 500 })
        }
      },
    },
  },
})
