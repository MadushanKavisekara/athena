
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"

import { eq } from "drizzle-orm"
import { revalidatePath } from "@/server/request"
import { redirect } from "@/server/request"
import { db } from "@/db"
import { setConnectionState } from "@/db/connections"
import { workspaces } from "@/db/schema"
import { getWorkspaceById } from "@/db/queries"
import { listGoogleProperties } from "@/lib/google/properties"

export async function saveGoogleProperties(formData: FormData) {
  await requireUser()
  await requireWorkspaceAccess(String(formData.get("workspaceId") ?? ""))
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const gscProperty = String(formData.get("gscProperty") ?? "").trim()
  const ga4PropertyId = String(formData.get("ga4PropertyId") ?? "").trim()
  const workspace = await getWorkspaceById(workspaceId)
  if (!workspace) throw new Error("Workspace not found.")

  const available = await listGoogleProperties(workspaceId)
  if (
    gscProperty &&
    !available.searchConsole.some((property) => property.id === gscProperty)
  ) {
    throw new Error("The selected Search Console property is not available.")
  }
  if (
    ga4PropertyId &&
    !available.analytics.some((property) => property.id === ga4PropertyId)
  ) {
    throw new Error("The selected Analytics property is not available.")
  }

  await db
    .update(workspaces)
    .set({
      gscProperty: gscProperty || null,
      ga4PropertyId: ga4PropertyId || null,
    })
    .where(eq(workspaces.id, workspaceId))

  await Promise.all([
    setConnectionState({
      workspaceId,
      provider: "gsc",
      status: gscProperty ? "connected" : "disconnected",
      config: gscProperty ? { gscProperty } : {},
      lastError: null,
    }),
    setConnectionState({
      workspaceId,
      provider: "ga4",
      status: ga4PropertyId ? "connected" : "disconnected",
      config: ga4PropertyId ? { ga4PropertyId } : {},
      lastError: null,
    }),
  ])

  revalidatePath("/", "layout")
  redirect("/settings/integrations?google=connected")
}
