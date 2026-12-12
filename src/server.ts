import handler from "@tanstack/react-start/server-entry"
import { env } from "cloudflare:workers"
import { requestStorage, type RequestState } from "@/server/context"
import { createNonce } from "@/server/gate"
import { runJob, scheduleJobs, type JobMessage } from "@/server/jobs"

type Env = { DB: D1Database; JOBS: Queue<JobMessage> }

/** Request state for work that is not a page visit: the primary database. */
function backgroundState(ctx: ExecutionContext): RequestState {
  return {
    database: (env as unknown as Env).DB,
    waitUntil: (promise) => ctx.waitUntil(promise),
    changed: false,
    memo: new Map(),
    nonce: createNonce(),
  }
}

/**
 * The Worker: pages and server functions (TanStack Start), the morning
 * schedule (cron triggers) and the jobs it queues. See wrangler.jsonc.
 */
export default {
  fetch: handler.fetch,

  async scheduled(controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    await requestStorage.run(backgroundState(ctx), () => scheduleJobs(controller.cron, (env as unknown as Env).JOBS))
  },

  async queue(batch: MessageBatch<JobMessage>, _env: Env, ctx: ExecutionContext) {
    for (const message of batch.messages) {
      try {
        await requestStorage.run(backgroundState(ctx), () => runJob(message.body))
        message.ack()
      } catch {
        console.error(`The ${message.body.job} job stopped unexpectedly.`)
        message.retry()
      }
    }
  },
}
