import { and, eq, inArray, lte, gte, sql } from "drizzle-orm"
import { db } from "./index"
import { fillRankingsFromSearchConsole } from "./keywordPositions"
import { contentItems, gscQueryDaily, keywords } from "./schema"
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
  const rows = await db
    .select()
    .from(keywords)
    .where(and(eq(keywords.workspaceId, workspaceId), eq(keywords.isTarget, true)))
    .orderBy(
      sql`case ${keywords.priority} when 'high' then 0 when 'medium' then 1 when 'low' then 2 else 3 end`,
      sql`${keywords.volume} desc nulls last`,
      keywords.keyword,
    )
  if (rows.length === 0) return []

  const [content, search] = await Promise.all([
    db
      .select({
        id: contentItems.id,
        keywordId: contentItems.keywordId,
        title: contentItems.title,
        status: contentItems.status,
        blocked: contentItems.blocked,
      })
      .from(contentItems)
      .where(
        and(
          eq(contentItems.workspaceId, workspaceId),
          inArray(
            contentItems.keywordId,
            rows.map((r) => r.id),
          ),
        ),
      ),
    getSearchSignal(
      workspaceId,
      rows.map((r) => r.keyword),
    ),
  ])

  const bestContent = new Map<string, (typeof content)[number]>()
  for (const item of content) {
    if (!item.keywordId) continue
    const current = bestContent.get(item.keywordId)
    const rank = STAGE[item.status as ContentStatus] ?? -1
    if (!current || rank > (STAGE[current.status as ContentStatus] ?? -1)) {
      bestContent.set(item.keywordId, item)
    }
  }

  return rows.map((row) => ({
    ...row,
    content: bestContent.get(row.id) ?? null,
    contentCount: content.filter((c) => c.keywordId === row.id).length,
    search: search.get(row.keyword.toLowerCase()) ?? null,
  }))
}

export type SearchSignal = {
  clicks: number
  impressions: number
  position: number
}

async function getSearchSignal(workspaceId: string, terms: string[]) {
  const result = new Map<string, SearchSignal>()
  const [latest] = await db
    .select({ date: sql<string | null>`max(${gscQueryDaily.date})` })
    .from(gscQueryDaily)
    .where(eq(gscQueryDaily.workspaceId, workspaceId))
  if (!latest?.date) return result

  const to = latest.date
  const from = toISO(subDays(fromISO(to), 27))
  const lowered = terms.map((t) => t.toLowerCase())

  const rows = await db
    .select({
      query: sql<string>`lower(${gscQueryDaily.query})`,
      clicks: sql<number>`sum(${gscQueryDaily.clicks})::float8`,
      impressions: sql<number>`sum(${gscQueryDaily.impressions})::float8`,
      weighted: sql<number>`sum(${gscQueryDaily.position} * ${gscQueryDaily.impressions})::float8`,
    })
    .from(gscQueryDaily)
    .where(
      and(
        eq(gscQueryDaily.workspaceId, workspaceId),
        eq(gscQueryDaily.country, "all"),
        eq(gscQueryDaily.device, "all"),
        gte(gscQueryDaily.date, from),
        lte(gscQueryDaily.date, to),
        inArray(sql`lower(${gscQueryDaily.query})`, lowered),
      ),
    )
    .groupBy(sql`lower(${gscQueryDaily.query})`)

  for (const row of rows) {
    const impressions = Number(row.impressions)
    if (!impressions) continue
    result.set(row.query, {
      clicks: Number(row.clicks),
      impressions,
      position: Number(row.weighted) / impressions,
    })
  }
  return result
}

/**
 * Finds a keyword by text (ignoring case) or creates it as a target.
 * Linking a blog to a keyword makes that keyword a target.
 */
export async function ensureTargetKeyword(workspaceId: string, text: string) {
  const keyword = text.trim().replace(/\s+/g, " ")
  const [existing] = await db
    .select()
    .from(keywords)
    .where(
      and(
        eq(keywords.workspaceId, workspaceId),
        sql`lower(${keywords.keyword}) = ${keyword.toLowerCase()}`,
      ),
    )
    .limit(1)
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
  await fillRankingsFromSearchConsole(workspaceId, { keywordIds: [id] })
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
