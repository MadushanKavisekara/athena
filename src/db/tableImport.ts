import { and, asc, eq, sql } from "drizzle-orm"
import { db, slices, inList } from "./index"
import { bulkInsert, runBatch } from "./bulk"
import { fillRankingsFromSearchConsole } from "./keywordPositions"
import { contentItems, customFields, importColumnMemory, keywords } from "./schema"
import { toISO } from "@/lib/dates"
import { resolvePublishedAt } from "@/lib/outcomes"
import type { ContentStatus } from "@/lib/constants"
import { normaliseHeader, type ImportEntity, type ParsedRow } from "@/lib/tableImport"


export async function getCustomFields(workspaceId: string, entity: ImportEntity) {
  return db
    .select({ id: customFields.id, label: customFields.label })
    .from(customFields)
    .where(and(eq(customFields.workspaceId, workspaceId), eq(customFields.entity, entity)))
    .orderBy(asc(customFields.createdAt), asc(customFields.label))
}

/** Normalised column name to the target it went into last time. */
export async function getColumnMemory(workspaceId: string, entity: ImportEntity) {
  const rows = await db
    .select({ header: importColumnMemory.header, target: importColumnMemory.target })
    .from(importColumnMemory)
    .where(and(eq(importColumnMemory.workspaceId, workspaceId), eq(importColumnMemory.entity, entity)))
  return Object.fromEntries(rows.map((r) => [r.header, r.target]))
}

export async function rememberColumns(
  workspaceId: string,
  entity: ImportEntity,
  choices: { header: string; target: string }[],
) {
  const values = choices.map((c) => ({
    workspaceId,
    entity,
    header: normaliseHeader(c.header),
    target: c.target,
    updatedAt: new Date(),
  }))
  await runBatch(bulkInsert(importColumnMemory, values, {
    target: [importColumnMemory.workspaceId, importColumnMemory.entity, importColumnMemory.header],
    update: ["target", "updatedAt"],
  }))
}

/**
 * Creates fields by name, reusing one that already exists with the same name
 * (ignoring case). Returns label (lowercased) to id.
 */
export async function ensureCustomFields(
  workspaceId: string,
  entity: ImportEntity,
  labels: string[],
) {
  const existing = await getCustomFields(workspaceId, entity)
  const byLabel = new Map(existing.map((f) => [f.label.toLowerCase(), f.id]))
  for (const raw of labels) {
    const label = raw.trim().replace(/\s+/g, " ").slice(0, 60)
    if (!label || byLabel.has(label.toLowerCase())) continue
    const id = `cf_${crypto.randomUUID()}`
    await db.insert(customFields).values({ id, workspaceId, entity, label })
    byLabel.set(label.toLowerCase(), id)
  }
  return byLabel
}

/** Which of these keywords (lowercased) are already in the workspace. */
export async function findKeywords(workspaceId: string, texts: string[]) {
  const lowered = [...new Set(texts.map((t) => t.toLowerCase()))]
  const found: (typeof keywords.$inferSelect)[] = []
  for (const part of slices(lowered)) {
    if (part.length === 0) continue
    found.push(
      ...(await db
        .select()
        .from(keywords)
        .where(and(eq(keywords.workspaceId, workspaceId), inList(sql`lower(${keywords.keyword})`, part)))),
    )
  }
  return new Map(found.map((k) => [k.keyword.toLowerCase(), k]))
}

export async function findContentTitles(workspaceId: string) {
  const rows = await db
    .select({ title: sql<string>`lower(${contentItems.title})` })
    .from(contentItems)
    .where(eq(contentItems.workspaceId, workspaceId))
  return new Set(rows.map((r) => r.title))
}

const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null)
const num = (v: unknown) => (typeof v === "number" ? v : null)

/**
 * Adds or updates target keywords. A value from the file replaces what's
 * there; an empty cell leaves the saved value alone.
 */
export async function importKeywordRows(workspaceId: string, rows: ParsedRow[]) {
  const existing = await findKeywords(
    workspaceId,
    rows.map((r) => r.values.keyword as string),
  )
  // New keywords and updates to known ones go in one upsert, keyed on the
  // keyword as saved (its case included), in one atomic step.
  const fresh = rows.filter((r) => !existing.has((r.values.keyword as string).toLowerCase()))
  const known = rows.flatMap((r) => {
    const found = existing.get((r.values.keyword as string).toLowerCase())
    return found ? [{ r, found }] : []
  })
  await runBatch(bulkInsert(keywords, [
    ...fresh.map((r) => ({
      id: `kw_${crypto.randomUUID()}`,
      workspaceId,
      keyword: r.values.keyword as string,
      isTarget: true,
      priority: str(r.values.priority) ?? "medium",
      intent: str(r.values.intent),
      cluster: str(r.values.cluster),
      volume: num(r.values.volume),
      difficulty: num(r.values.difficulty),
      targetUrl: str(r.values.targetUrl),
      notes: str(r.values.notes),
      custom: r.custom,
    })),
    ...known.map(({ r, found }) => ({
      id: found.id,
      workspaceId,
      keyword: found.keyword,
      isTarget: true,
      priority: str(r.values.priority) ?? found.priority ?? "medium",
      intent: str(r.values.intent) ?? found.intent,
      cluster: str(r.values.cluster) ?? found.cluster,
      volume: num(r.values.volume) ?? found.volume,
      difficulty: num(r.values.difficulty) ?? found.difficulty,
      targetUrl: str(r.values.targetUrl) ?? found.targetUrl,
      notes: str(r.values.notes) ?? found.notes,
      custom: { ...found.custom, ...r.custom },
    })),
  ], {
    target: [keywords.workspaceId, keywords.keyword],
    update: ["isTarget", "priority", "intent", "cluster", "volume", "difficulty", "targetUrl", "notes", "custom"],
  }))
  const added = fresh.length
  const updated = known.length

  if (added) await fillRankingsFromSearchConsole(workspaceId)
  return { added, updated }
}

/**
 * Puts blogs on the board. A title already on the board is skipped, and a
 * keyword not on the Keywords page yet is added as a target.
 */
export async function importContentRows(workspaceId: string, rows: ParsedRow[]) {
  const titles = await findContentTitles(workspaceId)
  const fresh = rows.filter((r) => !titles.has((r.values.title as string).toLowerCase()))
  const skippedExisting = rows.length - fresh.length

  const keywordTexts = fresh.map((r) => str(r.values.targetKeyword)).filter((k): k is string => k !== null)
  const known = await findKeywords(workspaceId, keywordTexts)
  const today = toISO(new Date())

  const sortRows = await db
    .select({ status: contentItems.status, max: sql<number | null>`max(${contentItems.sortOrder})` })
    .from(contentItems)
    .where(eq(contentItems.workspaceId, workspaceId))
    .groupBy(contentItems.status)
  const nextSort = new Map(sortRows.map((r) => [r.status, Number(r.max ?? 0) + 1]))

  let keywordsAdded = 0
  const keywordIds = new Map<string, string>()
  const keywordRows: (typeof keywords.$inferInsert)[] = []
  for (const text of keywordTexts) {
    const key = text.toLowerCase()
    if (keywordIds.has(key)) continue
    const found = known.get(key)
    if (found) {
      if (!found.isTarget) {
        keywordRows.push({ id: found.id, workspaceId, keyword: found.keyword, isTarget: true, priority: found.priority ?? "medium" })
      }
      keywordIds.set(key, found.id)
      continue
    }
    const id = `kw_${crypto.randomUUID()}`
    keywordRows.push({ id, workspaceId, keyword: text, isTarget: true, priority: "medium" })
    keywordIds.set(key, id)
    keywordsAdded++
  }

  const now = new Date()
  const values = fresh.map((r) => {
    const publishedGiven = str(r.values.publishedAt)
    const status = (str(r.values.status) ?? (publishedGiven ? "published" : "planned")) as ContentStatus
    const sortOrder = nextSort.get(status) ?? 1
    nextSort.set(status, sortOrder + 1)
    const keyword = str(r.values.targetKeyword)
    const blockedReason = str(r.values.blockedReason)
    return {
      id: `content_${crypto.randomUUID()}`,
      workspaceId,
      title: r.values.title as string,
      targetKeyword: keyword,
      keywordId: keyword ? (keywordIds.get(keyword.toLowerCase()) ?? null) : null,
      targetUrl: str(r.values.targetUrl),
      status,
      kind: str(r.values.kind) ?? "new",
      sortOrder,
      blocked: blockedReason !== null && status !== "published",
      blockedReason: status !== "published" ? blockedReason : null,
      plannedPublishDate: str(r.values.plannedPublishDate),
      publishedAt: resolvePublishedAt({ status, provided: publishedGiven ?? undefined, today }),
      notes: str(r.values.notes),
      custom: r.custom,
      createdAt: now,
      updatedAt: now,
    }
  })
  // Keywords first (the cards point at them), then the cards, in one atomic step.
  await runBatch([
    ...bulkInsert(keywords, keywordRows, { target: [keywords.workspaceId, keywords.keyword], update: ["isTarget", "priority"] }),
    ...bulkInsert(contentItems, values),
  ])

  if (keywordsAdded) await fillRankingsFromSearchConsole(workspaceId)
  return { added: fresh.length, skippedExisting, keywordsAdded }
}
