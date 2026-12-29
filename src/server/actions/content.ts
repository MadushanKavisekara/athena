
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { contentItems } from "@/db/schema"
import { nextSortOrder } from "@/db/outcomes"
import { ensureTargetKeyword, findKeyword } from "@/db/targets"
import { runBatch, type BatchStatement } from "@/db/bulk"
import { toISO } from "@/lib/dates"
import {
  contentChangesSchema,
  contentInputSchema,
  contentMoveSchema,
  resolvePublishedAt,
  type ContentChanges,
} from "@/lib/outcomes"
import { getCustomFields } from "@/db/tableImport"
import { mergeCustomFormValues } from "@/lib/tableImport"
import type { ContentStatus } from "@/lib/constants"
import type { ActionResult } from "./metrics"

function revalidateContent() {
  revalidatePath("/")
  revalidatePath("/content")
  revalidatePath("/keywords", "layout")
}

export async function saveContentItem(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = contentInputSchema.safeParse({
    id: formData.get("id") || undefined,
    workspaceId: formData.get("workspaceId"),
    title: formData.get("title"),
    targetKeyword: formData.get("targetKeyword") || undefined,
    targetUrl: formData.get("targetUrl") || undefined,
    status: formData.get("status"),
    kind: formData.get("kind") || undefined,
    plannedPublishDate: formData.get("plannedPublishDate") || undefined,
    publishedAt: formData.get("publishedAt") || undefined,
    notes: formData.get("notes") || undefined,
    blocked: formData.get("blocked") === "on",
    blockedReason: formData.get("blockedReason") || undefined,
  })

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/content", "edit")

  const data = parsed.data
  // Everything the save needs to know, in one go.
  const [existing, keyword, bottom, fields] = await Promise.all([
    data.id
      ? db
          .select()
          .from(contentItems)
          .where(
            and(
              eq(contentItems.id, data.id),
              eq(contentItems.workspaceId, data.workspaceId),
            ),
          )
          .limit(1)
      : [],
    data.targetKeyword ? findKeyword(data.workspaceId, data.targetKeyword) : null,
    nextSortOrder(data.workspaceId, data.status),
    getCustomFields(data.workspaceId, "content"),
  ])

  if (data.id && !existing[0]) {
    return { ok: false, error: "Blog record not found in this workspace." }
  }

  const publishedAt = resolvePublishedAt({
    status: data.status,
    provided: data.publishedAt,
    existing: existing[0]?.publishedAt,
    today: toISO(new Date()),
  })

  const keywordId = data.targetKeyword
    ? await ensureTargetKeyword(data.workspaceId, data.targetKeyword, keyword)
    : null

  // A card that changes column lands at the bottom of its new column.
  const sortOrder =
    existing[0] && existing[0].status === data.status ? existing[0].sortOrder : bottom

  const custom = mergeCustomFormValues(formData, existing[0]?.custom, new Set(fields.map((f) => f.id)))

  const values = {
    title: data.title,
    targetKeyword: data.targetKeyword ?? null,
    keywordId,
    targetUrl: data.targetUrl ?? null,
    status: data.status,
    kind: data.kind,
    sortOrder,
    plannedPublishDate: data.plannedPublishDate ?? null,
    publishedAt,
    notes: data.notes ?? null,
    blocked: data.blocked,
    blockedReason: data.blocked ? (data.blockedReason ?? null) : null,
    custom,
    updatedAt: new Date(),
  }

  if (data.id) {
    await db
      .update(contentItems)
      .set(values)
      .where(
        and(
          eq(contentItems.id, data.id),
          eq(contentItems.workspaceId, data.workspaceId),
        ),
      )
  } else {
    await db.insert(contentItems).values({
      id: `content_${crypto.randomUUID()}`,
      workspaceId: data.workspaceId,
      ...values,
      createdAt: new Date(),
    })
  }

  revalidateContent()
  return {
    ok: true,
    message: data.id ? `Updated "${data.title}".` : `Added "${data.title}".`,
  }
}

/**
 * Saves only the details that changed in a blog's panel, so two people with
 * the same blog open don't undo each other's work.
 */
export async function updateContentItem(
  workspaceId: string,
  id: string,
  changes: ContentChanges,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, "/content", "edit")
  const parsed = contentChangesSchema.safeParse(changes)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }
  const { custom, status, publishedAt, targetKeyword, blocked, blockedReason, ...plain } = parsed.data

  const [[existing], keyword, bottom, fields] = await Promise.all([
    db
      .select()
      .from(contentItems)
      .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, workspaceId)))
      .limit(1),
    targetKeyword ? findKeyword(workspaceId, targetKeyword) : null,
    status ? nextSortOrder(workspaceId, status) : 0,
    custom ? getCustomFields(workspaceId, "content") : [],
  ])
  if (!existing) return { ok: false, error: "This blog is no longer on the board." }

  const values: Partial<typeof contentItems.$inferInsert> = { updatedAt: new Date() }
  if (plain.title !== undefined) values.title = plain.title
  if (plain.kind !== undefined) values.kind = plain.kind
  if (plain.targetUrl !== undefined) values.targetUrl = plain.targetUrl || null
  if (plain.notes !== undefined) values.notes = plain.notes || null
  if (plain.plannedPublishDate !== undefined) values.plannedPublishDate = plain.plannedPublishDate || null

  if (targetKeyword !== undefined) {
    values.targetKeyword = targetKeyword || null
    values.keywordId = targetKeyword ? await ensureTargetKeyword(workspaceId, targetKeyword, keyword) : null
  }

  const nextStatus = status ?? (existing.status as ContentStatus)
  if (status !== undefined || publishedAt !== undefined) {
    values.publishedAt = resolvePublishedAt({
      status: nextStatus,
      provided: publishedAt,
      existing: existing.publishedAt,
      today: toISO(new Date()),
    })
  }
  if (nextStatus !== existing.status) {
    values.status = nextStatus
    // A card that changes column lands at the bottom of its new column.
    values.sortOrder = bottom
  }

  if (blocked !== undefined || blockedReason !== undefined) {
    const isBlocked = blocked ?? existing.blocked
    values.blocked = isBlocked
    values.blockedReason = isBlocked ? (blockedReason ?? existing.blockedReason) || null : null
  }

  if (custom) {
    const form = new FormData()
    for (const [fieldId, value] of Object.entries(custom)) form.set(`custom:${fieldId}`, value)
    values.custom = mergeCustomFormValues(form, existing.custom, new Set(fields.map((field) => field.id)))
  }

  await db
    .update(contentItems)
    .set(values)
    .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, workspaceId)))

  revalidateContent()
  return { ok: true, message: "Saved" }
}

export async function deleteContentItem(
  workspaceId: string,
  id: string,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, "/content", "edit")
  const existing = await db
    .select({ id: contentItems.id })
    .from(contentItems)
    .where(
      and(eq(contentItems.id, id), eq(contentItems.workspaceId, workspaceId)),
    )
    .limit(1)

  if (!existing[0]) {
    return { ok: false, error: "Blog record not found in this workspace." }
  }

  await db
    .delete(contentItems)
    .where(
      and(eq(contentItems.id, id), eq(contentItems.workspaceId, workspaceId)),
    )
  revalidateContent()
  return { ok: true, message: "Blog record removed." }
}

/** Drag and drop on the board: new column, and the column's new order. */
export async function moveContentItem(input: {
  workspaceId: string
  id: string
  status: string
  orderedIds: string[]
}): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(input.workspaceId, "/content", "edit")
  const parsed = contentMoveSchema.safeParse(input)
  if (!parsed.success || !parsed.data.orderedIds.includes(parsed.data.id)) {
    return { ok: false, error: "Could not move that card." }
  }
  const { workspaceId, id, status, orderedIds } = parsed.data

  const [existing] = await db
    .select()
    .from(contentItems)
    .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, workspaceId)))
    .limit(1)
  if (!existing) return { ok: false, error: "Blog record not found in this workspace." }

  const changes: BatchStatement[] = []
  if (existing.status !== status) {
    changes.push(db
      .update(contentItems)
      .set({
        status,
        publishedAt: resolvePublishedAt({
          status,
          existing: existing.publishedAt,
          today: toISO(new Date()),
        }),
        updatedAt: new Date(),
      })
      .where(and(eq(contentItems.id, id), eq(contentItems.workspaceId, workspaceId))))
  }

  // Renumber the whole column so equal sort values can never tie.
  for (const [index, cardId] of orderedIds.entries()) {
    changes.push(db
      .update(contentItems)
      .set({ sortOrder: index + 1 })
      .where(
        and(
          eq(contentItems.id, cardId),
          eq(contentItems.workspaceId, workspaceId),
          eq(contentItems.status, status),
        ),
      ))
  }
  await runBatch(changes)

  revalidateContent()
  return { ok: true, message: `Moved "${existing.title}".` }
}
