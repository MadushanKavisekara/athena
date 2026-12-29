import { and, eq, isNotNull, sql } from "drizzle-orm"
import { db } from "./index"
import { googleRows } from "@/lib/searchDetail"
import { fillRankingsLater } from "./keywordPositions"
import { contentItems, keywords } from "./schema"
import { CONTENT_STATUSES, type ContentStatus } from "@/lib/constants"
import { subDays } from "date-fns"
import { fromISO, toISO } from "@/lib/dates"

const STAGE = Object.fromEntries(
  CONTENT_STATUSES.map((status, index) => [status.id, index]),
) as Record<ContentStatus, number>

export type TargetKeyword = Awaited<ReturnType<typeof getTargetKeywords>>[number]

/**
 * Target keywords with the furthest-along blog written for each, and how the
 * keyword is doing on Google over the last 28 days of synced Search Console
 * data. A keyword already sitting on page two is a refresh, not a new post.
 */
export async function getTargetKeywords(workspaceId: string) {
  // All at once: Google is the slow one, so nothing waits its turn.
  const [rows, content, searches] = await Promise.all([
    db
      .select()
      .from(keywords)
      .where(and(eq(keywords.workspaceId, workspaceId), eq(keywords.isTarget, true)))
      .orderBy(
        sql`case ${keywords.priority} when 'high' then 0 when 'medium' then 1 when 'low' then 2 else 3 end`,
        sql`${keywords.volume} desc nulls last`,
        keywords.keyword,
      ),
    db
      .select({
        id: contentItems.id,
        keywordId: contentItems.keywordId,
        title: contentItems.title,
        status: contentItems.status,
        blocked: contentItems.blocked,
      })
      .from(contentItems)
      .where(and(eq(contentItems.workspaceId, workspaceId), isNotNull(contentItems.keywordId))),
    recentSearches(workspaceId),
  ])
  if (rows.length === 0) return []
  const search = searchSignals(searches, rows.map((r) => r.keyword))

  const bestContent = new Map<string, (typeof content)[number]>()
  const contentCounts = new Map<string, number>()
  for (const item of content) {
    if (!item.keywordId) continue
    contentCounts.set(item.keywordId, (contentCounts.get(item.keywordId) ?? 0) + 1)
    const current = bestContent.get(item.keywordId)
    const rank = STAGE[item.status as ContentStatus] ?? -1
    if (!current || rank > (STAGE[current.status as ContentStatus] ?? -1)) {
      bestContent.set(item.keywordId, item)
    }
  }

  return rows.map((row) => ({
    ...row,
    content: bestContent.get(row.id) ?? null,
    contentCount: contentCounts.get(row.id) ?? 0,
    search: search.get(row.keyword.toLowerCase()) ?? null,
  }))
}

export type SearchSignal = {
  clicks: number
  impressions: number
  position: number
}

/** The last 28 days of Google searches for the website. */
function recentSearches(workspaceId: string) {
  // Search Console's final figures run about three days behind.
  const to = toISO(subDays(new Date(), 3))
  return googleRows(workspaceId, "query", { from: toISO(subDays(fromISO(to), 27)), to }, 25_000)
}

/** Those searches added up for each target, matched ignoring case. */
function searchSignals(searches: Awaited<ReturnType<typeof googleRows>>, terms: string[]) {
  const result = new Map<string, SearchSignal>()
  const wanted = new Set(terms.map((t) => t.toLowerCase()))
  const totals = new Map<string, { clicks: number; impressions: number; weighted: number }>()
  for (const row of searches) {
    const key = row.key.toLowerCase()
    if (!wanted.has(key) || !row.impressions) continue
    const total = totals.get(key) ?? { clicks: 0, impressions: 0, weighted: 0 }
    total.clicks += row.clicks
    total.impressions += row.impressions
    total.weighted += row.position * row.impressions
    totals.set(key, total)
  }
  for (const [key, t] of totals) {
    result.set(key, { clicks: t.clicks, impressions: t.impressions, position: t.weighted / t.impressions })
  }
  return result
}

/** How a keyword is stored: trimmed, with single spaces. */
const tidy = (text: string) => text.trim().replace(/\s+/g, " ")

/** A keyword by its text, ignoring case. */
export async function findKeyword(workspaceId: string, text: string) {
  const [found] = await db
    .select()
    .from(keywords)
    .where(
      and(
        eq(keywords.workspaceId, workspaceId),
        sql`lower(${keywords.keyword}) = ${tidy(text).toLowerCase()}`,
      ),
    )
    .limit(1)
  return found ?? null
}

/**
 * Finds a keyword by text (ignoring case) or creates it as a target.
 * Linking a blog to a keyword makes that keyword a target. A caller that has
 * already looked the keyword up passes what it found.
 */
export async function ensureTargetKeyword(
  workspaceId: string,
  text: string,
  known?: Awaited<ReturnType<typeof findKeyword>> | null,
) {
  const keyword = tidy(text)
  const existing = known === undefined ? await findKeyword(workspaceId, text) : known
  if (existing) {
    if (!existing.isTarget) {
      await db
        .update(keywords)
        .set({ isTarget: true, priority: existing.priority ?? "medium" })
        .where(eq(keywords.id, existing.id))
    }
    return existing.id
  }
  const id = `kw_${crypto.randomUUID()}`
  await db.insert(keywords).values({
    id,
    workspaceId,
    keyword,
    isTarget: true,
    priority: "medium",
  })
  fillRankingsLater(workspaceId, [id])
  return id
}

/** Keyword texts offered as suggestions in the blog form. */
export async function getTargetKeywordNames(workspaceId: string) {
  const rows = await db
    .select({ keyword: keywords.keyword })
    .from(keywords)
    .where(and(eq(keywords.workspaceId, workspaceId), eq(keywords.isTarget, true)))
    .orderBy(keywords.keyword)
  return rows.map((r) => r.keyword)
}
