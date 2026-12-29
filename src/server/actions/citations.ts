
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { z } from "zod"
import { db } from "@/db"
import { aiCitations } from "@/db/schema"
import { AI_SOURCES } from "@/lib/constants"
import { httpUrlSchema } from "@/lib/webUrl"
import { isoDateSchema } from "@/lib/outcomes"
import type { ActionResult } from "./metrics"

const schema = z.object({
  workspaceId: z.string().min(1),
  prompt: z.string().min(1, "Prompt is required").max(300),
  platform: z.enum(AI_SOURCES.map((s) => s.id) as [string, ...string[]]),
  wasCited: z.coerce.boolean(),
  position: z.coerce.number().int().min(1).max(50).optional(),
  citedUrl: httpUrlSchema.optional().or(z.literal("")),
  competitorsCited: z.string().max(300).optional(),
  notes: z.string().max(500).optional(),
  checkedAt: isoDateSchema,
})

export async function logCitationCheck(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = schema.safeParse({
    workspaceId: formData.get("workspaceId"),
    prompt: formData.get("prompt"),
    platform: formData.get("platform"),
    wasCited: formData.get("wasCited") === "on",
    position: formData.get("position") || undefined,
    citedUrl: formData.get("citedUrl") || undefined,
    competitorsCited: formData.get("competitorsCited") || undefined,
    notes: formData.get("notes") || undefined,
    checkedAt: formData.get("checkedAt"),
  })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/ai-search", "edit")

  const d = parsed.data
  await db.insert(aiCitations).values({
    id: `cite_${crypto.randomUUID()}`,
    workspaceId: d.workspaceId,
    prompt: d.prompt,
    platform: d.platform,
    wasCited: d.wasCited,
    position: d.position ?? null,
    citedUrl: d.citedUrl || null,
    competitorsCited: d.competitorsCited ?? null,
    notes: d.notes ?? null,
    checkedAt: d.checkedAt,
  })

  revalidatePath("/", "layout")
  return { ok: true, message: `Logged "${d.prompt}" on ${d.platform}.` }
}
