import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  lte,
  sql,
} from "drizzle-orm"
import { db } from "./index"
import { contentItems, keywords } from "./schema"
import type { DateRange } from "@/lib/dates"
import type { ContentStatus } from "@/lib/constants"

export type ContentSummary = {
  published: number
  pipeline: Record<Exclude<ContentStatus, "published">, number>
}

export type ContentStatusCounts = Record<ContentStatus, number>

export async function getContentStatusCounts(
  workspaceId: string,
): Promise<ContentStatusCounts> {
  const rows = await db
    .select({ status: contentItems.status, count: sql<number>`count(*)::int` })
    .from(contentItems)
    .where(eq(contentItems.workspaceId, workspaceId))
    .groupBy(contentItems.status)

  const counts: ContentStatusCounts = {
    planned: 0,
    research: 0,
    writing: 0,
    review: 0,
    published: 0,
  }
  for (const row of rows) {
    if (row.status in counts) {
      counts[row.status as ContentStatus] = Number(row.count)
    }
  }

  return counts
}

/** Items whose publish date falls inside the range. */
export async function getPublishedCount(
  workspaceId: string,
  range: DateRange,
): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.workspaceId, workspaceId),
        eq(contentItems.status, "published"),
        gte(contentItems.publishedAt, range.from),
        lte(contentItems.publishedAt, range.to),
      ),
    )

  return Number(rows[0]?.count ?? 0)
}

export async function getContentSummary(
  workspaceId: string,
  range: DateRange,
): Promise<ContentSummary> {
  const [publishedRows, pipelineRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(contentItems)
      .where(
        and(
          eq(contentItems.workspaceId, workspaceId),
          eq(contentItems.status, "published"),
          gte(contentItems.publishedAt, range.from),
          lte(contentItems.publishedAt, range.to),
        ),
      ),
    db
      .select({ status: contentItems.status, count: sql<number>`count(*)::int` })
      .from(contentItems)
      .where(
        and(
          eq(contentItems.workspaceId, workspaceId),
          inArray(contentItems.status, ["planned", "research", "writing", "review"]),
        ),
      )
      .groupBy(contentItems.status),
  ])

  const pipeline: ContentSummary["pipeline"] = {
    planned: 0,
    research: 0,
    writing: 0,
    review: 0,
  }
  for (const row of pipelineRows) {
    if (row.status in pipeline) {
      pipeline[row.status as keyof typeof pipeline] = Number(row.count)
    }
  }

  return {
    published: Number(publishedRows[0]?.count ?? 0),
    pipeline,
  }
}

export async function getContentItems(workspaceId: string) {
  return db
    .select({
      ...getTableColumns(contentItems),
      keywordPriority: keywords.priority,
    })
    .from(contentItems)
    .leftJoin(keywords, eq(contentItems.keywordId, keywords.id))
    .where(eq(contentItems.workspaceId, workspaceId))
    .orderBy(
      sql`case ${contentItems.status}
        when 'writing' then 0
        when 'review' then 1
        when 'research' then 2
        when 'planned' then 3
        else 4
      end`,
      asc(contentItems.sortOrder),
      desc(contentItems.updatedAt),
    )
}

export type BoardItem = Awaited<ReturnType<typeof getContentItems>>[number]

/** Next free slot at the bottom of a board column. */
export async function nextSortOrder(workspaceId: string, status: string) {
  const [row] = await db
    .select({ max: sql<number | null>`max(${contentItems.sortOrder})` })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.workspaceId, workspaceId),
        eq(contentItems.status, status),
      ),
    )
  return (row?.max ?? 0) + 1
}
