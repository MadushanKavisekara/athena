
import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { queueOrRun } from "@/server/jobs"
import { revalidatePath } from "@/server/request"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { auditRuns, workspaces } from "@/db/schema"
import {
  getAuditRunStatus,
  getRunningAudit,
  saveAuditConfig,
  setIssueDone,
} from "@/db/audits"
import { auditConfigSchema } from "@/lib/audit/config"
import { summarize } from "@/lib/audit/score"
import { prepareAudit } from "@/lib/jobs/audit"
import { parseAuditReport } from "@/lib/audit/report"
import { SAMPLE_SITE_MESSAGE } from "@/lib/security"
import type { ActionResult } from "./metrics"

async function findWorkspace(workspaceId: string) {
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
  return workspace ?? null
}

/** Starts an audit in the background. The page follows its progress. */
export async function startAudit(
  workspaceId: string,
): Promise<ActionResult & { runId?: string }> {
  const user = await requireUser()
  await requirePageAccess(workspaceId, "/audits", "edit")
  await consumeRequestLimit("job:audit", user.email, REQUEST_LIMITS.job)
  const workspace = await findWorkspace(workspaceId)
  if (!workspace) return { ok: false, error: "Workspace not found." }
  if (workspace.isSample) return { ok: false, error: SAMPLE_SITE_MESSAGE }
  if (await getRunningAudit(workspaceId)) {
    return { ok: false, error: "An audit is already running for this site." }
  }

  const { runId, execute } = await prepareAudit(workspace, "run")
  // Audits take minutes, so the jobs queue finishes them.
  await queueOrRun({ job: "audit-run", workspaceId, runId }, async () => {
    await execute()
    revalidatePath("/audits", "layout")
  })

  revalidatePath("/audits", "layout")
  return { ok: true, message: "Audit started.", runId }
}

export async function getAuditProgress(runId: string) {
  await requireUser()
  const run = await getAuditRunStatus(runId)
  if (!run) return null
  await requirePageAccess(run.workspaceId, "/audits")
  return {
    status: run.status,
    stage: run.stage,
    progress: run.progress,
    error: run.error,
  }
}

export async function toggleAuditIssue(
  workspaceId: string,
  issueKey: string,
  done: boolean,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, "/audits", "edit")
  if (!issueKey || issueKey.length > 300) return { ok: false, error: "Unknown issue." }
  if (!(await findWorkspace(workspaceId))) return { ok: false, error: "Workspace not found." }
  await setIssueDone(workspaceId, issueKey, done)
  revalidatePath("/audits", "layout")
  return { ok: true, message: done ? "Marked as done." : "Marked as not done." }
}

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

export async function saveAuditSettings(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const workspaceId = String(formData.get("workspaceId") ?? "")
  if (!(await findWorkspace(workspaceId))) return { ok: false, error: "Workspace not found." }
  const parsed = auditConfigSchema.safeParse({
    site: String(formData.get("site") ?? "").replace(/\/+$/, ""),
    sitemap: formData.get("sitemap") ?? "",
    exclude: lines(formData.get("exclude")),
    servicePages: lines(formData.get("servicePages")).map((p) =>
      p.startsWith("/") ? p.replace(/\/+$/, "") : `/${p.replace(/\/+$/, "")}`,
    ),
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the settings." }
  }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/audits", "edit")
  for (const pattern of parsed.data.exclude) {
    if (!pattern.startsWith("/") && !pattern.startsWith("^")) {
      return { ok: false, error: `Pages to skip should start with a slash, like /portfolio.` }
    }
  }
  await saveAuditConfig(workspaceId, parsed.data)
  revalidatePath("/audits", "layout")
  return { ok: true, message: "Audit settings saved." }
}

/** Brings in a report made by the original audit script (audit-data.json). */
export async function importAuditReport(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/audits", "edit")
  const workspaceId = String(formData.get("workspaceId") ?? "")
  if (!(await findWorkspace(workspaceId))) return { ok: false, error: "Workspace not found." }
  const file = formData.get("file")
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Choose a report file." }
  if (file.size > 3 * 1024 * 1024) return { ok: false, error: "Choose a JSON report under 3 MB." }

  let json: unknown
  try {
    json = JSON.parse(await file.text())
  } catch {
    return { ok: false, error: "That file isn't a report (it isn't valid JSON)." }
  }
  const data = parseAuditReport(json)
  if (!data) return { ok: false, error: "That file doesn't look like an audit report." }
  const reportDate = new Date(`${data.audit.date} 12:00`)
  const startedAt = Number.isNaN(reportDate.getTime())
    ? new Date(`${data.audit.monthKey}-01T12:00:00`)
    : reportDate

  const existing = await db
    .select({ id: auditRuns.id })
    .from(auditRuns)
    .where(
      and(
        eq(auditRuns.workspaceId, workspaceId),
        eq(auditRuns.origin, "import"),
        eq(auditRuns.startedAt, startedAt),
      ),
    )
    .limit(1)
  if (existing[0]) return { ok: false, error: "This report is already imported." }

  await db.insert(auditRuns).values({
    id: `audit_${crypto.randomUUID()}`,
    workspaceId,
    status: "done",
    stage: "Imported",
    progress: 100,
    origin: "import",
    site: data.audit.site,
    startedAt,
    finishedAt: startedAt,
    data,
    ...summarize(data),
  })
  revalidatePath("/audits", "layout")
  return { ok: true, message: `Imported the ${data.audit.month} audit.` }
}

export async function deleteAuditRun(workspaceId: string, runId: string): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, "/audits", "edit")
  await db
    .delete(auditRuns)
    .where(and(eq(auditRuns.id, runId), eq(auditRuns.workspaceId, workspaceId)))
  revalidatePath("/audits", "layout")
  return { ok: true, message: "Audit removed." }
}
