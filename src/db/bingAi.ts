import "@tanstack/react-start/server-only"
import { desc, eq } from "drizzle-orm"
import { db } from "./index"
import { bingAiImports, bingAiRows } from "./schema"
import { summarizeBingAi, type BingAiMode, type BingAiRow } from "@/lib/bingAi"

export async function listBingAiImports(workspaceId: string) {
  return db
    .select()
    .from(bingAiImports)
    .where(eq(bingAiImports.workspaceId, workspaceId))
    .orderBy(desc(bingAiImports.periodTo), desc(bingAiImports.importedAt))
}

/** One upload at a time: the one picked, or the newest. */
export async function getBingAiSummary(workspaceId: string, importId?: string) {
  const imports = await listBingAiImports(workspaceId)
  if (imports.length === 0) return null
  const selected = imports.find((i) => i.id === importId) ?? imports[0]
  const summarize = async (id: string, mode: string) => {
    const rows = await db.select().from(bingAiRows).where(eq(bingAiRows.importId, id))
    return summarizeBingAi(mode as BingAiMode, rows as BingAiRow[])
  }

  // The comparison is the latest earlier upload of the same view, so a page
  // export is never measured against a query export.
  const previous = imports.find(
    (i) => i.mode === selected.mode && i.periodTo < selected.periodTo && i.id !== selected.id,
  )

  return {
    selected,
    imports,
    ...(await summarize(selected.id, selected.mode)),
    previous: previous
      ? { period: previous, total: (await summarize(previous.id, previous.mode)).total }
      : null,
  }
}

export type BingAiView = NonNullable<Awaited<ReturnType<typeof getBingAiSummary>>>
