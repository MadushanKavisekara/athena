import "@tanstack/react-start/server-only"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { auditRuns, type Workspace } from "@/db/schema"
import { getAuditConfig, getAuditSearchData } from "@/db/audits"
import { notify } from "@/db/notifications"
import { runAudit } from "@/lib/audit/run"
import { summarize } from "@/lib/audit/score"
import { safeErrorMessage } from "@/lib/security"

/**
 * Records a new audit run and returns the work that fills it in. The caller
 * decides where that work runs (after the response, or in the weekly job).
 * Weekly runs report back in the notification bell; a run started by hand
 * shows its progress on the Audits page instead.
 */
export async function prepareAudit(workspace: Workspace, origin: "run" | "scheduled", existingRunId?: string) {
  const config = await getAuditConfig(workspace)
  // A run started by hand is recorded at once and finished by the jobs queue,
  // which passes its id back in.
  const runId = existingRunId ?? `audit_${crypto.randomUUID()}`
  if (!existingRunId) await db.insert(auditRuns).values({
    id: runId,
    workspaceId: workspace.id,
    status: "running",
    stage: "Starting",
    progress: 0,
    origin,
    site: config.site,
    startedAt: new Date(),
  })

  async function execute() {
    let lastWrite = 0
    let lastStage = ""
    try {
      const gsc = await getAuditSearchData(workspace.id)
      const { data } = await runAudit({
        config,
        gsc,
        onProgress: async (stage, progress) => {
          // Keep database writes to about one a second.
          const head = stage.replace(/ \(.*/, "")
          if (Date.now() - lastWrite < 1000 && head === lastStage) return
          lastWrite = Date.now()
          lastStage = head
          await db.update(auditRuns).set({ stage, progress }).where(eq(auditRuns.id, runId))
        },
      })
      const summary = summarize(data)
      await db
        .update(auditRuns)
        .set({
          status: "done",
          stage: "Finished",
          progress: 100,
          site: data.audit.site,
          finishedAt: new Date(),
          data,
          ...summary,
        })
        .where(eq(auditRuns.id, runId))
      if (origin === "scheduled") {
        const critical = summary.criticalIssues
        await notify({
          workspaceId: workspace.id,
          level: critical ? "warning" : "success",
          title: "Weekly site audit finished",
          body: `Score ${summary.avgScore} across ${plural(summary.pagesAudited, "page")}. ${
            critical ? `${plural(critical, "critical issue")} to fix.` : "No critical issues."
          }`,
          href: `/audits?run=${runId}`,
          topic: `audit:${workspace.id}`,
        })
      }
    } catch (error) {
      const message = safeErrorMessage(error, "The audit failed. Check the website and server configuration.")
      await db
        .update(auditRuns)
        .set({ status: "error", error: message, finishedAt: new Date() })
        .where(eq(auditRuns.id, runId))
      if (origin === "scheduled") {
        await notify({
          workspaceId: workspace.id,
          level: "error",
          title: "The weekly site audit didn't finish",
          body: message,
          href: "/audits",
          topic: `audit:${workspace.id}`,
        })
      }
    }
  }

  return { runId, execute }
}

export function plural(n: number, word: string) {
  return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`
}
