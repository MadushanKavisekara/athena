import "@tanstack/react-start/server-only"
import { and, eq, gte } from "drizzle-orm"
import { db } from "@/db"
import { indexPages, indexRuns, type Workspace } from "@/db/schema"
import { getAuditConfig } from "@/db/audits"
import { notify } from "@/db/notifications"
import { runIndexCheck } from "@/lib/indexing/run"
import { safeErrorMessage } from "@/lib/security"
import { plural } from "./audit"

/**
 * Records a new index check and returns the work that fills it in. Weekly
 * checks report back in the notification bell, and say so when a page has
 * dropped out of Google since the last check.
 */
export async function prepareIndexCheck(workspace: Workspace, scheduled: boolean, existingRunId?: string) {
  const config = await getAuditConfig(workspace)
  // A check started by hand is recorded at once and finished by the jobs
  // queue, which passes its id back in.
  const runId = existingRunId ?? `index_${crypto.randomUUID()}`
  const startedAt = new Date()
  if (!existingRunId) await db.insert(indexRuns).values({ id: runId, workspaceId: workspace.id, status: "running", startedAt })

  async function execute() {
    let lastWrite = 0
    // Stop after four minutes, so a run started over HTTP finishes and saves
    // within a five-minute request limit. The rest continues next time.
    const deadline = Date.now() + 240_000
    try {
      const result = await runIndexCheck({
        workspace,
        config,
        onStart: async (total, sitemaps) => {
          await db.update(indexRuns).set({ total, sitemaps }).where(eq(indexRuns.id, runId))
        },
        onProgress: async (checked) => {
          if (Date.now() - lastWrite < 1000) return
          lastWrite = Date.now()
          await db.update(indexRuns).set({ checked }).where(eq(indexRuns.id, runId))
        },
        deadline,
      })
      await db
        .update(indexRuns)
        .set({ status: "done", checked: result.checked, finishedAt: new Date() })
        .where(eq(indexRuns.id, runId))
      if (scheduled) {
        const dropped = await db
          .select({ url: indexPages.url })
          .from(indexPages)
          .where(and(eq(indexPages.workspaceId, workspace.id), gte(indexPages.droppedAt, startedAt)))
        await notify({
          workspaceId: workspace.id,
          level: dropped.length ? "warning" : "success",
          title: dropped.length
            ? `${plural(dropped.length, "page")} dropped out of Google`
            : "Weekly index check finished",
          body: dropped.length
            ? `Found in the weekly check of ${plural(result.checked, "page")}. Open Indexing to see which ones and why.`
            : `Checked ${plural(result.checked, "page")}. None dropped out of Google since the last check.${
              result.unfinished ? ` The other ${plural(result.unfinished, "page")} go first next week.` : ""
            }`,
          href: dropped.length ? "/indexing?show=dropped" : "/indexing",
          topic: `index:${workspace.id}`,
        })
      }
    } catch (error) {
      const message = safeErrorMessage(error, "The check failed. Check the connection and server configuration.")
      await db
        .update(indexRuns)
        .set({ status: "error", error: message, finishedAt: new Date() })
        .where(eq(indexRuns.id, runId))
      if (scheduled) {
        await notify({
          workspaceId: workspace.id,
          level: "error",
          title: "The weekly index check didn't finish",
          body: message,
          href: "/indexing",
          topic: `index:${workspace.id}`,
        })
      }
    }
  }

  return { runId, execute }
}
