
import { safeErrorMessage } from "@/lib/security"

import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { redirect } from "@/server/request"
import { invalidatePerformanceCache } from "@/lib/google/performanceCache"
import { providerName, runSourceSync, SYNC_PROVIDERS, type SyncProvider } from "@/lib/sync/runSync"

export async function syncSourceNow(formData: FormData) {
  const user = await requireUser()
  await requireWorkspaceAccess(String(formData.get("workspaceId") ?? ""))
  await consumeRequestLimit("job:sync", user.email, REQUEST_LIMITS.job)
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const provider = String(formData.get("provider") ?? "")
  if (!workspaceId || !SYNC_PROVIDERS.includes(provider as SyncProvider)) {
    redirect("/settings/integrations?syncError=Unknown%20data%20source")
  }

  let message: string
  try {
    const result = await runSourceSync(workspaceId, provider as SyncProvider)
    const name = providerName(provider as SyncProvider)
    if (provider === "gsc" || provider === "bing")
      invalidatePerformanceCache(user.email, workspaceId)
    message = `${name} synced ${result.written} rows.`
  } catch (error) {
    const detail = safeErrorMessage(
      error,
      "Sync failed. Check the connection and try again."
    )
    redirect(`/settings/integrations?syncError=${encodeURIComponent(detail)}`)
  }

  revalidatePath("/", "layout")
  redirect(`/settings/integrations?sync=${encodeURIComponent(message)}`)
}
