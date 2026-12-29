
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { db, inList } from "@/db"
import { contentItems, keywords } from "@/db/schema"
import { nextSortOrder } from "@/db/outcomes"
import { ensureTargetKeyword } from "@/db/targets"
import { SEARCH_INTENTS, safeWebUrl } from "@/lib/dataforseo/types"
import type { ActionResult } from "./metrics"

const keywordText = z.string().trim().min(1).max(250).transform((v) => v.replace(/\s+/g, " "))
const optionalUrl = z.string().max(500).nullish().transform((v) => (v ? safeWebUrl(v) : null))

const researchKeywordsSchema = z.array(z.object({
  keyword: keywordText,
  volume: z.number().int().nonnegative().nullish(),
  difficulty: z.number().int().min(0).max(100).nullish(),
  intent: z.enum(SEARCH_INTENTS).nullish(),
  url: optionalUrl,
})).min(1).max(100)

const ideasSchema = z.array(z.object({
  title: z.string().trim().min(1).max(200),
  keyword: keywordText.nullish(),
  url: optionalUrl,
})).min(1).max(50)

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/**
 * Adds research keywords to the Targets list on the Keywords page. Research
 * figures fill only the fields still empty, so nothing typed by hand is lost.
 */
export async function addResearchKeywords(workspaceId: string, input: unknown): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, ["/research", "/keywords"], "edit")
  const parsed = researchKeywordsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Choose between 1 and 100 keywords." }
  for (const row of parsed.data) {
    const id = await ensureTargetKeyword(workspaceId, row.keyword)
    await db.update(keywords).set({
      volume: sql`coalesce(${keywords.volume}, ${row.volume ?? null})`,
      difficulty: sql`coalesce(${keywords.difficulty}, ${row.difficulty ?? null})`,
      intent: sql`coalesce(${keywords.intent}, ${row.intent ?? null})`,
      targetUrl: sql`coalesce(${keywords.targetUrl}, ${row.url})`,
    }).where(and(eq(keywords.id, id), eq(keywords.workspaceId, workspaceId)))
  }
  revalidatePath("/keywords", "layout")
  revalidatePath("/content")
  return { ok: true, message: `Added ${plural(parsed.data.length, "keyword")} to Keywords.` }
}

/** Puts Planned cards on the content board, skipping titles already there. */
export async function addResearchIdeas(workspaceId: string, input: unknown): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(workspaceId, ["/research", "/content"], "edit")
  const parsed = ideasSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Choose between 1 and 50 ideas." }
  const ideas = parsed.data.map((idea) => ({ ...idea, title: idea.title.charAt(0).toUpperCase() + idea.title.slice(1) }))
  const existing = await db.select({ title: contentItems.title }).from(contentItems).where(and(
    eq(contentItems.workspaceId, workspaceId),
    inList(sql`lower(${contentItems.title})`, ideas.map((i) => i.title.toLowerCase())),
  ))
  const taken = new Set(existing.map((e) => e.title.toLowerCase()))
  const fresh = ideas.filter((idea) => !taken.has(idea.title.toLowerCase()) && (taken.add(idea.title.toLowerCase()), true))
  // Link a card to its keyword only when that keyword is already in the
  // workspace. Adding ideas should not quietly add new targets.
  const names = [...new Set(fresh.flatMap((i) => (i.keyword ? [i.keyword.toLowerCase()] : [])))]
  const known = names.length ? await db.select({ id: keywords.id, keyword: keywords.keyword }).from(keywords)
    .where(and(eq(keywords.workspaceId, workspaceId), inList(sql`lower(${keywords.keyword})`, names))) : []
  const keywordIds = new Map(known.map((k) => [k.keyword.toLowerCase(), k.id]))
  let sortOrder = await nextSortOrder(workspaceId, "planned")
  for (const idea of fresh) {
    await db.insert(contentItems).values({
      id: `content_${crypto.randomUUID()}`, workspaceId, title: idea.title,
      targetKeyword: idea.keyword ?? null, keywordId: idea.keyword ? keywordIds.get(idea.keyword.toLowerCase()) ?? null : null,
      targetUrl: idea.url, status: "planned", kind: idea.url ? "refresh" : "new", sortOrder: sortOrder++,
      createdAt: new Date(), updatedAt: new Date(),
    })
  }
  revalidatePath("/")
  revalidatePath("/content")
  const skipped = ideas.length - fresh.length
  if (!fresh.length) return { ok: true, message: skipped === 1 ? "That idea is already on the content board." : "These ideas are already on the content board." }
  return { ok: true, message: `Added ${plural(fresh.length, "card")} to the content board.${skipped ? ` ${skipped} already there.` : ""}` }
}
