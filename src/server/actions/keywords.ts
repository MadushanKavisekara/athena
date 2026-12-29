
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, eq, ne, sql } from "drizzle-orm"
import { db, inList } from "@/db"
import { fillRankingsFromSearchConsole, upsertManualKeywordPosition } from "@/db/keywordPositions"
import { nextSortOrder } from "@/db/outcomes"
import {
  contentItems,
  keywordRankings,
  keywords,
  workspaces,
} from "@/db/schema"
import {
  keywordPositionInputSchema,
  targetKeywordUpdateSchema,
  targetKeywordsInputSchema,
} from "@/lib/keywords"
import { getCustomFields } from "@/db/tableImport"
import { mergeCustomFormValues } from "@/lib/tableImport"
import type { ActionResult } from "./metrics"

export async function saveKeywordPosition(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = keywordPositionInputSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    keyword: formData.get("keyword"),
    date: formData.get("date"),
    position: formData.get("position"),
    targetUrl: formData.get("targetUrl") ?? "",
    volume: formData.get("volume") ?? "",
    difficulty: formData.get("difficulty") ?? "",
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid position." }
  }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/keywords", "edit")
  const { workspaceId, keyword, date, position, targetUrl, volume, difficulty } = parsed.data
  const [workspace] = await db.select({ id: workspaces.id }).from(workspaces)
    .where(eq(workspaces.id, workspaceId)).limit(1)
  if (!workspace) return { ok: false, error: "Workspace not found." }

  let [entry] = await db.select().from(keywords).where(and(
    eq(keywords.workspaceId, workspaceId), eq(keywords.keyword, keyword),
  )).limit(1)
  if (!entry) {
    const id = `kw_${crypto.randomUUID()}`
    await db.insert(keywords).values({
      id, workspaceId, keyword,
      targetUrl: targetUrl || null,
      volume: volume === "" ? null : volume,
      difficulty: difficulty === "" ? null : difficulty,
    }).onConflictDoNothing()
    const [created] = await db.select().from(keywords).where(and(
      eq(keywords.workspaceId, workspaceId), eq(keywords.keyword, keyword),
    )).limit(1)
    entry = created
    if (created) await fillRankingsFromSearchConsole(workspaceId, { keywordIds: [created.id] })
  } else if (targetUrl || volume !== "" || difficulty !== "") {
    await db.update(keywords).set({
      targetUrl: targetUrl || entry.targetUrl,
      volume: volume === "" ? entry.volume : volume,
      difficulty: difficulty === "" ? entry.difficulty : difficulty,
    }).where(eq(keywords.id, entry.id))
  }
  if (!entry) return { ok: false, error: "Could not save keyword." }

  await upsertManualKeywordPosition({
    keywordId: entry.id, date, position, url: targetUrl || entry.targetUrl,
  })
  revalidatePath("/keywords", "layout")
  return { ok: true, message: `Saved ${keyword} at position ${position} for ${date}.` }
}

function revalidateTargets() {
  revalidatePath("/keywords", "layout")
  revalidatePath("/content")
}

async function workspaceExists(workspaceId: string) {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1)
  return Boolean(workspace)
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`
}

/** Adds one or many keywords (one per line) to the target list. */
export async function addTargetKeywords(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = targetKeywordsInputSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    keywords: formData.get("keywords") ?? "",
    priority: formData.get("priority") || undefined,
    cluster: formData.get("cluster") ?? undefined,
    intent: formData.get("intent") ?? undefined,
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid keywords." }
  }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/keywords", "edit")
  const { workspaceId, keywords: list, priority, cluster, intent } = parsed.data
  if (!(await workspaceExists(workspaceId))) {
    return { ok: false, error: "Workspace not found." }
  }

  const existing = await db
    .select()
    .from(keywords)
    .where(
      and(
        eq(keywords.workspaceId, workspaceId),
        inList(
          sql`lower(${keywords.keyword})`,
          list.map((k) => k.toLowerCase()),
        ),
      ),
    )
  const byText = new Map(existing.map((k) => [k.keyword.toLowerCase(), k]))

  let added = 0
  let alreadyTargets = 0
  const created: string[] = []
  for (const keyword of list) {
    const found = byText.get(keyword.toLowerCase())
    if (found) {
      if (found.isTarget) alreadyTargets++
      else added++
      await db
        .update(keywords)
        .set({
          isTarget: true,
          priority: found.isTarget ? found.priority : priority,
          cluster: found.cluster ?? cluster ?? null,
          intent: found.intent ?? (intent || null),
        })
        .where(eq(keywords.id, found.id))
      continue
    }
    const id = `kw_${crypto.randomUUID()}`
    await db.insert(keywords).values({
      id,
      workspaceId,
      keyword,
      isTarget: true,
      priority,
      cluster: cluster ?? null,
      intent: intent || null,
    })
    created.push(id)
    added++
  }
  await fillRankingsFromSearchConsole(workspaceId, { keywordIds: created })

  revalidateTargets()
  const parts = [`Added ${plural(added, "keyword")}.`]
  if (alreadyTargets) {
    parts.push(
      alreadyTargets === 1
        ? "1 was already on the list."
        : `${alreadyTargets} were already on the list.`,
    )
  }
  return { ok: true, message: parts.join(" ") }
}

export async function updateTargetKeyword(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = targetKeywordUpdateSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    id: formData.get("id"),
    keyword: formData.get("keyword"),
    priority: formData.get("priority"),
    cluster: formData.get("cluster") ?? undefined,
    intent: formData.get("intent") ?? undefined,
    volume: formData.get("volume") ?? undefined,
    difficulty: formData.get("difficulty") ?? undefined,
    targetUrl: formData.get("targetUrl") ?? undefined,
    notes: formData.get("notes") ?? undefined,
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid keyword." }
  }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/keywords", "edit")
  const data = parsed.data

  const [entry] = await db
    .select()
    .from(keywords)
    .where(and(eq(keywords.id, data.id), eq(keywords.workspaceId, data.workspaceId)))
    .limit(1)
  if (!entry) return { ok: false, error: "Keyword not found in this workspace." }

  const keyword = data.keyword.replace(/\s+/g, " ")
  if (keyword.toLowerCase() !== entry.keyword.toLowerCase()) {
    const [clash] = await db
      .select({ id: keywords.id })
      .from(keywords)
      .where(
        and(
          eq(keywords.workspaceId, data.workspaceId),
          sql`lower(${keywords.keyword}) = ${keyword.toLowerCase()}`,
        ),
      )
      .limit(1)
    if (clash) return { ok: false, error: `"${keyword}" is already on your list.` }
  }

  const fields = await getCustomFields(data.workspaceId, "keyword")
  const custom = mergeCustomFormValues(formData, entry.custom, new Set(fields.map((f) => f.id)))

  await db
    .update(keywords)
    .set({
      keyword,
      priority: data.priority,
      cluster: data.cluster ?? null,
      intent: data.intent || null,
      volume: data.volume === "" || data.volume == null ? null : data.volume,
      difficulty:
        data.difficulty === "" || data.difficulty == null ? null : data.difficulty,
      targetUrl: data.targetUrl || null,
      notes: data.notes ?? null,
      custom,
    })
    .where(eq(keywords.id, entry.id))

  // Cards show the keyword text, so keep them in step with a rename.
  await db
    .update(contentItems)
    .set({ targetKeyword: keyword })
    .where(eq(contentItems.keywordId, entry.id))
  if (keyword.toLowerCase() !== entry.keyword.toLowerCase()) {
    await fillRankingsFromSearchConsole(data.workspaceId, { keywordIds: [entry.id] })
  }

  revalidateTargets()
  return { ok: true, message: `Saved "${keyword}".` }
}

/**
 * Takes a keyword off the target list. Keywords with ranking history stay on
 * the Rankings tab; the rest are deleted. Blogs keep the keyword text.
 */
export async function removeTargetKeyword(
  workspaceId: string,
  id: string,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, "/keywords", "edit")
  const [entry] = await db
    .select()
    .from(keywords)
    .where(and(eq(keywords.id, id), eq(keywords.workspaceId, workspaceId)))
    .limit(1)
  if (!entry) return { ok: false, error: "Keyword not found in this workspace." }

  // Positions filled in from Search Console come back on their own, so only
  // ones that were entered or imported keep the keyword on the Rankings tab.
  const [ranked] = await db
    .select({ id: keywordRankings.id })
    .from(keywordRankings)
    .where(and(eq(keywordRankings.keywordId, id), ne(keywordRankings.source, "gsc")))
    .limit(1)

  await db
    .update(contentItems)
    .set({ keywordId: null })
    .where(eq(contentItems.keywordId, id))

  if (ranked) {
    await db.update(keywords).set({ isTarget: false }).where(eq(keywords.id, id))
  } else {
    await db.delete(keywords).where(eq(keywords.id, id))
  }

  revalidateTargets()
  return { ok: true, message: `Removed "${entry.keyword}".` }
}

/** Puts a Planned card on the writing board for this keyword. */
export async function createBriefFromKeyword(
  workspaceId: string,
  id: string,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, ["/keywords", "/content"], "edit")
  const [entry] = await db
    .select()
    .from(keywords)
    .where(and(eq(keywords.id, id), eq(keywords.workspaceId, workspaceId)))
    .limit(1)
  if (!entry) return { ok: false, error: "Keyword not found in this workspace." }

  const title = entry.keyword.charAt(0).toUpperCase() + entry.keyword.slice(1)
  await db.insert(contentItems).values({
    id: `content_${crypto.randomUUID()}`,
    workspaceId,
    title,
    targetKeyword: entry.keyword,
    keywordId: entry.id,
    targetUrl: entry.targetUrl,
    status: "planned",
    kind: entry.targetUrl ? "refresh" : "new",
    sortOrder: await nextSortOrder(workspaceId, "planned"),
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  revalidateTargets()
  revalidatePath("/")
  return { ok: true, message: `Added "${title}" to the board.` }
}
