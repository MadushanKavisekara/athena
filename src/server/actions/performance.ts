
import { requireUser, requirePageAccess } from "@/lib/auth/access"
import { revalidatePath } from "@/server/request"
import { invalidatePerformanceCache } from "@/lib/google/performanceCache"
import { loadPerformanceAppearances } from "@/lib/google/performance"
import { resolvePerformanceFilters } from "@/lib/performanceFilters"
import { consumeRequestLimit, REQUEST_LIMITS } from "@/lib/requestLimits"

export async function refreshPerformance(workspaceId: string) {
  const user = await requireUser()
  const workspace = await requirePageAccess(workspaceId, "/organic")
  await consumeRequestLimit(
    "performance-refresh",
    user.email,
    REQUEST_LIMITS.actions
  )
  invalidatePerformanceCache(workspace.ownerEmail, workspaceId)
  revalidatePath("/organic")
}
export async function performanceAppearances(
  workspaceId: string,
  params: Record<string, string>
) {
  await requireUser()
  await requirePageAccess(workspaceId, "/organic")
  try {
    return await loadPerformanceAppearances(
      workspaceId,
      resolvePerformanceFilters(params)
    )
  } catch {
    return []
  }
}
