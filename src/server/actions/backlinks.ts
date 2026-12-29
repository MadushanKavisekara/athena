
import { requirePageAccess, requireUser } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { backlinkSnapshots, workspaces } from "@/db/schema"
import { upsertManualBacklinkSnapshot } from "@/db/backlinks"
import { backlinkInputSchema } from "@/lib/backlinks"
import type { ActionResult } from "./metrics"

function revalidateBacklinks() {
  revalidatePath("/backlinks")
  revalidatePath("/")
}

export async function saveBacklinkSnapshot(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = backlinkInputSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    date: formData.get("date"),
    referringDomains: formData.get("referringDomains"),
    totalBacklinks: formData.get("totalBacklinks"),
    domainRating: formData.get("domainRating") ?? "",
    newDomains: formData.get("newDomains"),
    lostDomains: formData.get("lostDomains"),
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid snapshot." }
  }

  const { workspaceId, date, domainRating, ...values } = parsed.data
  await requirePageAccess(workspaceId, "/backlinks", "edit")
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
  if (!workspace) return { ok: false, error: "Workspace not found." }

  await upsertManualBacklinkSnapshot({
      workspaceId,
      date,
      ...values,
      domainRating: domainRating === "" ? null : domainRating,
    })

  revalidateBacklinks()
  return { ok: true, message: `Saved backlink snapshot for ${date}.` }
}

export async function deleteBacklinkSnapshot(
  workspaceId: string,
  date: string,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, "/backlinks", "edit")
  const [snapshot] = await db
    .select({ source: backlinkSnapshots.source })
    .from(backlinkSnapshots)
    .where(and(eq(backlinkSnapshots.workspaceId, workspaceId), eq(backlinkSnapshots.date, date)))
    .limit(1)
  if (snapshot?.source !== "manual") {
    return { ok: false, error: "Only manually entered snapshots can be removed here." }
  }

  await db.delete(backlinkSnapshots).where(
    and(
      eq(backlinkSnapshots.workspaceId, workspaceId),
      eq(backlinkSnapshots.date, date),
      eq(backlinkSnapshots.source, "manual"),
    ),
  )
  revalidateBacklinks()
  return { ok: true, message: "Snapshot removed. Import again to restore CSV data for this date." }
}
