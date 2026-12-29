
import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { queueOrRun } from "@/server/jobs"
import { revalidatePath } from "@/server/request"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { workspaces } from "@/db/schema"
import { getIndexRunStatus, getRunningIndexRun } from "@/db/indexing"
import { hasStoredGoogleCredential } from "@/lib/google/credentials"
import { SAMPLE_SITE_MESSAGE } from "@/lib/security"
import { prepareIndexCheck } from "@/lib/jobs/indexCheck"
import type { ActionResult } from "./metrics"

/** Starts a check in the background. The page follows its progress. */
export async function startIndexCheck(workspaceId: string): Promise<ActionResult> {
  const user = await requireUser()
  await requirePageAccess(workspaceId, "/indexing", "edit")
  await consumeRequestLimit("job:index", user.email, REQUEST_LIMITS.job)
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId))
  if (!workspace) return { ok: false, error: "Workspace not found." }
  if (workspace.isSample) return { ok: false, error: SAMPLE_SITE_MESSAGE }
  if (!workspace.gscProperty || !(await hasStoredGoogleCredential(workspaceId))) {
    return { ok: false, error: "Connect Google and choose a Search Console property first." }
  }
  if (await getRunningIndexRun(workspaceId)) {
    return { ok: false, error: "A check is already running for this site." }
  }

  const { runId, execute } = await prepareIndexCheck(workspace, false)
  // A check takes minutes, so the jobs queue finishes it.
  await queueOrRun({ job: "index-run", workspaceId, runId }, async () => {
    await execute()
    revalidatePath("/indexing")
  })

  revalidatePath("/indexing")
  return { ok: true, message: "Check started." }
}

export async function getIndexProgress(runId: string) {
  await requireUser()
  const run = await getIndexRunStatus(runId)
  if (!run) return null
  await requirePageAccess(run.workspaceId, "/indexing")
  return { status: run.status, checked: run.checked, total: run.total }
}
