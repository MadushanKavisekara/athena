
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { z } from "zod"
import { db } from "@/db"
import { annotations } from "@/db/schema"
import { ANNOTATION_TYPES } from "@/lib/constants"
import { isoDateSchema } from "@/lib/outcomes"
import type { ActionResult } from "./metrics"

const schema = z.object({
  workspaceId: z.string().min(1),
  /** "all" marks the event on every workspace, algorithm updates mostly. */
  scope: z.enum(["workspace", "all"]).default("workspace"),
  date: isoDateSchema,
  title: z.string().min(1, "Title is required").max(120),
  description: z.string().max(500).optional(),
  type: z.enum(
    Object.keys(ANNOTATION_TYPES) as [string, ...string[]],
  ),
})

export async function createAnnotation(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const user = await requireUser()
  const parsed = schema.safeParse({
    workspaceId: formData.get("workspaceId"),
    scope: formData.get("scope") ?? "workspace",
    date: formData.get("date"),
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    type: formData.get("type"),
  })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }
  const workspace = await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/annotations", "edit")

  const { scope, workspaceId, ...rest } = parsed.data
  // Only the owner can mark an event on all of their websites at once.
  const everywhere = scope === "all" && workspace.ownerEmail === user.email
  await db.insert(annotations).values({
    id: `ann_${crypto.randomUUID()}`,
    ownerEmail: workspace.ownerEmail,
    workspaceId: everywhere ? null : workspaceId,
    ...rest,
    description: rest.description ?? null,
  })

  revalidatePath("/", "layout")
  return { ok: true, message: `Marked "${rest.title}" on ${rest.date}.` }
}
