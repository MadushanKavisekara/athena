
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { imports, workspaces } from "@/db/schema"
import { z } from "zod"
import { tableImportSchema, workspaceIdSchema } from "@/lib/inputSchemas"
import {
  ensureCustomFields,
  findContentTitles,
  findKeywords,
  getCustomFields,
  importContentRows,
  importKeywordRows,
  rememberColumns,
} from "@/db/tableImport"
import {
  IMPORT_FIELDS,
  MAX_IMPORT_ROWS,
  parseRows,
  targetFromString,
  targetToString,
  type ColumnTarget,
  type ImportEntity,
  type Mapping,
} from "@/lib/tableImport"

const ENTITIES: ImportEntity[] = ["keyword", "content"]

async function workspaceExists(workspaceId: string) {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
  return Boolean(workspace)
}

function plural(n: number, word: string) {
  return `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`
}

export type ImportCheck = {
  /** Lowercased keys from the file that are already in the app. */
  existing: string[]
  /** Blogs only: keywords from the file that aren't on the Keywords page yet. */
  newKeywords: number
}

/** Tells the preview which rows are updates and which are new. */
export async function checkTableImport(input: {
  workspaceId: string
  entity: ImportEntity
  keys: string[]
  keywords?: string[]
}): Promise<ImportCheck> {
  await requireUser()
  const parsed = z.object({
    workspaceId: workspaceIdSchema, entity: z.enum(["keyword", "content"]),
    keys: z.array(z.string().max(200)).max(MAX_IMPORT_ROWS),
    keywords: z.array(z.string().max(200)).max(MAX_IMPORT_ROWS).optional(),
  }).safeParse(input)
  if (!parsed.success) return { existing: [], newKeywords: 0 }
  await requirePageAccess(input.workspaceId, input.entity === "content" ? "/content" : "/keywords", "edit")
  input = parsed.data
  if (!ENTITIES.includes(input.entity)) return { existing: [], newKeywords: 0 }
  const keys = input.keys.slice(0, MAX_IMPORT_ROWS)

  if (input.entity === "keyword") {
    const found = await findKeywords(input.workspaceId, keys)
    return {
      existing: keys.filter((k) => found.get(k.toLowerCase())?.isTarget).map((k) => k.toLowerCase()),
      newKeywords: 0,
    }
  }

  const titles = await findContentTitles(input.workspaceId)
  const kws = [...new Set((input.keywords ?? []).slice(0, MAX_IMPORT_ROWS).map((k) => k.toLowerCase()))]
  const found = await findKeywords(input.workspaceId, kws)
  return {
    existing: keys.filter((k) => titles.has(k.toLowerCase())).map((k) => k.toLowerCase()),
    newKeywords: kws.filter((k) => !found.get(k)?.isTarget).length,
  }
}

export type TableImportResult =
  | { ok: true; message: string }
  | { ok: false; error: string }

export async function runTableImport(input: {
  workspaceId: string
  entity: ImportEntity
  filename: string
  /** Column name to target, as written by targetToString. */
  mapping: Record<string, string>
  rows: Record<string, string>[]
}): Promise<TableImportResult> {
  await requireUser()
  await requirePageAccess(input.workspaceId, input.entity === "content" ? "/content" : "/keywords", "edit")
  const valid = tableImportSchema.safeParse(input)
  if (!valid.success) return { ok: false, error: "Check the import format and row limits. Use at most 5,000 rows and 100 columns." }
  input = valid.data
  const { workspaceId, entity } = input
  if (!ENTITIES.includes(entity)) return { ok: false, error: "Unknown import type." }
  if (!(await workspaceExists(workspaceId))) return { ok: false, error: "Workspace not found." }
  if (input.rows.length === 0) return { ok: false, error: "The file has no rows to import." }
  if (input.rows.length > MAX_IMPORT_ROWS) {
    return { ok: false, error: `Import up to ${MAX_IMPORT_ROWS.toLocaleString("en")} rows at a time.` }
  }

  const fields = IMPORT_FIELDS[entity]
  const existingFields = await getCustomFields(workspaceId, entity)
  const customIds = new Set(existingFields.map((f) => f.id))

  const mapping: Mapping = {}
  const taken = new Set<string>()
  for (const [header, raw] of Object.entries(input.mapping)) {
    const target = targetFromString(raw)
    if (!target) return { ok: false, error: `Choose where "${header}" goes.` }
    if (target.type === "field" && !fields.some((f) => f.key === target.key)) {
      return { ok: false, error: `"${header}" points at a field that doesn't exist.` }
    }
    if (target.type === "custom" && !customIds.has(target.id)) {
      return { ok: false, error: `The field for "${header}" was removed. Choose again.` }
    }
    if (target.type === "new" && !target.label.trim()) {
      return { ok: false, error: `Give the new field for "${header}" a name.` }
    }
    const key = target.type === "new" ? `new:${target.label.trim().toLowerCase()}` : targetToString(target)
    if (target.type !== "skip") {
      if (taken.has(key)) return { ok: false, error: "Two columns point at the same field. Pick a different one for one of them." }
      taken.add(key)
    }
    mapping[header] = target
  }
  const keyField = fields.find((f) => f.required)!
  if (!Object.values(mapping).some((t) => t.type === "field" && t.key === keyField.key)) {
    return { ok: false, error: `Choose which column holds the ${keyField.label.toLowerCase()}.` }
  }

  const newLabels = Object.values(mapping)
    .filter((t): t is Extract<ColumnTarget, { type: "new" }> => t.type === "new")
    .map((t) => t.label)
  const labelIds = newLabels.length ? await ensureCustomFields(workspaceId, entity, newLabels) : new Map<string, string>()

  const resolve = (target: ColumnTarget): ColumnTarget => {
    if (target.type !== "new") return target
    const id = labelIds.get(target.label.trim().replace(/\s+/g, " ").slice(0, 60).toLowerCase())
    return id ? { type: "custom", id } : { type: "skip" }
  }
  const resolved: Mapping = Object.fromEntries(
    Object.entries(mapping).map(([header, target]) => [header, resolve(target)]),
  )

  const parsed = parseRows(entity, input.rows, resolved, (_header, target) =>
    target.type === "custom" ? target.id : null,
  )
  if (parsed.rows.length === 0) {
    return { ok: false, error: `No rows had a ${keyField.label.toLowerCase()}, so nothing was imported.` }
  }

  const parts: string[] = []
  let written = 0
  if (entity === "keyword") {
    const result = await importKeywordRows(workspaceId, parsed.rows)
    written = result.added + result.updated
    parts.push(`Added ${plural(result.added, "keyword")}`)
    if (result.updated) parts.push(`updated ${result.updated.toLocaleString("en")}`)
  } else {
    const result = await importContentRows(workspaceId, parsed.rows)
    written = result.added
    parts.push(`Added ${plural(result.added, "blog")} to the board`)
    if (result.keywordsAdded) parts.push(`added ${plural(result.keywordsAdded, "new keyword")}`)
    if (result.skippedExisting) parts.push(`skipped ${result.skippedExisting.toLocaleString("en")} already on the board`)
  }
  const skipped = parsed.skippedEmpty + parsed.skippedRepeat
  if (skipped) parts.push(`skipped ${plural(skipped, "row")} with no ${keyField.label.toLowerCase()} or repeated`)

  await rememberColumns(
    workspaceId,
    entity,
    Object.entries(resolved).map(([header, target]) => ({ header, target: targetToString(target) })),
  )
  await db.insert(imports).values({
    id: `imp_${crypto.randomUUID()}`,
    workspaceId,
    filename: input.filename.slice(0, 200),
    target: entity === "keyword" ? "target_keywords" : "content",
    mapping: Object.fromEntries(Object.entries(resolved).map(([h, t]) => [h, targetToString(t)])),
    rowsImported: written,
    rowsSkipped: input.rows.length - written,
  })

  revalidatePath("/keywords", "layout")
  revalidatePath("/content")
  revalidatePath("/")
  return { ok: true, message: `${parts.join(", ")}.` }
}
