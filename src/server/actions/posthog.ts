import { safeErrorMessage } from "@/lib/security"
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"
import { revalidatePath } from "@/server/request"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { connections } from "@/db/schema"
import { setConnectionState } from "@/db/connections"
import { isPostHogRegion, runHogQL } from "@/lib/posthog/api"
import { deletePostHogCredentials, savePostHogCredentials } from "@/lib/posthog/credentials"
import { runSourceSync } from "@/lib/sync/runSync"
import { forgetVisitors } from "@/lib/visitors/load"
import type { ActionResult } from "./metrics"

/**
 * Checks the key with a tiny query before keeping it, so a typo or a missing
 * permission fails here, not at the next morning's update. Then it pulls the
 * history straight away.
 */
export async function connectPostHog(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const workspace = await requireWorkspaceAccess(workspaceId)
  const region = String(formData.get("region") ?? "")
  const projectId = String(formData.get("projectId") ?? "").trim()
  const apiKey = String(formData.get("apiKey") ?? "").trim()
  if (!isPostHogRegion(region)) return { ok: false, error: "Choose where your PostHog project is hosted." }
  if (!/^\d{1,12}$/.test(projectId)) return { ok: false, error: "The project ID is a number. Find it in PostHog, Settings, Project." }
  if (!apiKey || apiKey.length > 300) return { ok: false, error: "Paste a personal API key from PostHog." }
  if (workspace.isSample) return { ok: false, error: "This is a sample website, so it can't be connected." }

  const credentials = { region, projectId, apiKey } as const
  try {
    await runHogQL(credentials, "SELECT 1", "athena_check")
  } catch (error) {
    return { ok: false, error: safeErrorMessage(error, "PostHog couldn't check the key. Try again.") }
  }

  await savePostHogCredentials(workspaceId, credentials)
  forgetVisitors(workspaceId)
  await setConnectionState({ workspaceId, provider: "posthog", status: "configured", config: { region, projectId }, lastError: null })

  let message = "PostHog connected. Visits update every morning."
  try {
    const result = await runSourceSync(workspaceId, "posthog")
    message = `PostHog connected and ${result.written.toLocaleString()} rows loaded. Visits update every morning.`
  } catch (error) {
    message = `PostHog connected, but the first update didn't finish: ${safeErrorMessage(error, "try Sync now in a minute.")}`
  }
  revalidatePath("/", "layout")
  return { ok: true, message }
}

/** Forgets the key. Visits already loaded stay. */
export async function disconnectPostHog(workspaceId: string): Promise<ActionResult> {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  await deletePostHogCredentials(workspaceId)
  await db.delete(connections).where(and(eq(connections.workspaceId, workspaceId), eq(connections.provider, "posthog")))
  revalidatePath("/", "layout")
  return { ok: true, message: "PostHog disconnected. Visits already loaded are kept." }
}
