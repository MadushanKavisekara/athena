
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { bingAiImports, bingAiRows, workspaces } from "@/db/schema"
import { parseBingAiCsv } from "@/lib/bingAi"
import type { ActionResult } from "./metrics"

import { isoDateSchema } from "@/lib/outcomes"

export async function importBingAiReport(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  await requireWorkspaceAccess(String(formData.get("workspaceId") ?? ""))
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const periodFrom = String(formData.get("periodFrom") ?? "")
  const periodTo = String(formData.get("periodTo") ?? "")
  const file = formData.get("file")

  const [workspace] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId))
  if (!workspace) return { ok: false, error: "Workspace not found." }
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Choose the file you exported from Bing." }
  if (file.size > 3 * 1024 * 1024) return { ok: false, error: "Choose a CSV under 3 MB." }
  if (/\.xlsx?$/i.test(file.name)) {
    return { ok: false, error: "That's an Excel file. In Bing, choose Export, then CSV." }
  }
  if (!isoDateSchema.safeParse(periodFrom).success || !isoDateSchema.safeParse(periodTo).success || periodFrom > periodTo) {
    return { ok: false, error: "Pick the dates the file covers." }
  }

  const parsed = parseBingAiCsv(await file.text())
  if (!parsed.ok) return parsed

  const id = `bingai_${crypto.randomUUID()}`
  await db.transaction(async (tx) => {
    await tx.insert(bingAiImports).values({
      id,
      workspaceId,
      filename: file.name,
      mode: parsed.mode,
      periodFrom,
      periodTo,
    })
    const values = parsed.rows.map((r) => ({ importId: id, ...r }))
    for (let i = 0; i < values.length; i += 200) {
      await tx.insert(bingAiRows).values(values.slice(i, i + 200))
    }
  })

  revalidatePath("/ai-search")
  return { ok: true, message: `Imported ${parsed.rows.length} rows.` }
}

export async function deleteBingAiImport(workspaceId: string, importId: string) {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  await db
    .delete(bingAiImports)
    .where(and(eq(bingAiImports.id, importId), eq(bingAiImports.workspaceId, workspaceId)))
  revalidatePath("/ai-search")
}
