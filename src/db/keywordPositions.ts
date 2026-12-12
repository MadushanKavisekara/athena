import { and, eq, gt, gte, inArray, lte, ne, sql } from "drizzle-orm"
import { db } from "./index"
import { gscQueryDaily, keywordRankings, keywords } from "./schema"

type Ranking = typeof keywordRankings.$inferInsert

export async function upsertManualKeywordPosition(row: Omit<Ranking, "source">) {
  await db.insert(keywordRankings).values({ ...row, source: "manual" })
    .onConflictDoUpdate({
      target: [keywordRankings.keywordId, keywordRankings.date],
      set: { position: row.position, url: row.url ?? null, source: "manual" },
    })
}

export async function importKeywordPositions(rows: Omit<Ranking, "source">[]) {
  if (!rows.length) return { imported: 0, protected: 0 }
  const dates = [...new Set(rows.map((row) => row.date))]
  const ids = [...new Set(rows.map((row) => row.keywordId))]
  const existing = await db.select({ keywordId: keywordRankings.keywordId, date: keywordRankings.date })
    .from(keywordRankings).where(and(
      inArray(keywordRankings.keywordId, ids),
      inArray(keywordRankings.date, dates),
      eq(keywordRankings.source, "manual"),
    ))
  const protectedCells = new Set(existing.map((row) => `${row.keywordId}|${row.date}`))
  // Postgres refuses to update the same row twice in one statement, so a file
  // listing a keyword twice for one date keeps its last row.
  const accepted = [...new Map(rows
    .filter((row) => !protectedCells.has(`${row.keywordId}|${row.date}`))
    .map((row) => [`${row.keywordId}|${row.date}`, row])).values()]

  for (let i = 0; i < accepted.length; i += 400) {
    await db.insert(keywordRankings).values(accepted.slice(i, i + 400).map((row) => ({ ...row, source: "csv" })))
      .onConflictDoUpdate({
        target: [keywordRankings.keywordId, keywordRankings.date],
        setWhere: ne(keywordRankings.source, "manual"),
        set: { position: sql`excluded.position`, url: sql`excluded.url`, source: "csv" },
      })
  }
  return { imported: accepted.length, protected: rows.length - accepted.length }
}

export type RankingRow = {
  keyword: string
  position: number
  date: string
  url: string | null
  volume: number | null
  difficulty: number | null
}

/**
 * Records a file's worth of positions for this workspace's own site, creating
 * keywords it hasn't seen. Existing keyword ids are reused so repeated imports
 * build history rather than duplicate keywords.
 */
export async function importRankingRows(workspaceId: string, parsed: RankingRow[]) {
  if (parsed.length === 0) return { imported: 0, protected: 0 }

  const names = [...new Set(parsed.map((p) => p.keyword))]
  const existing = await db
    .select({ id: keywords.id, keyword: keywords.keyword })
    .from(keywords)
    .where(and(eq(keywords.workspaceId, workspaceId), inArray(keywords.keyword, names)))
  const idByKeyword = new Map(existing.map((k) => [k.keyword, k.id]))

  const seen = new Set<string>()
  const toInsert = parsed
    .filter((p) => !idByKeyword.has(p.keyword))
    .filter((p) => {
      if (seen.has(p.keyword)) return false
      seen.add(p.keyword)
      return true
    })
    .map((p) => {
      const id = `kw_${crypto.randomUUID()}`
      idByKeyword.set(p.keyword, id)
      return {
        id,
        workspaceId,
        keyword: p.keyword,
        targetUrl: p.url,
        volume: p.volume ?? null,
        difficulty: p.difficulty ?? null,
      }
    })

  for (let i = 0; i < toInsert.length; i += 400) {
    await db.insert(keywords).values(toInsert.slice(i, i + 400))
  }

  const result = await importKeywordPositions(
    parsed.map((p) => ({
      keywordId: idByKeyword.get(p.keyword)!,
      date: p.date,
      position: p.position,
      url: p.url,
    })),
  )
  if (toInsert.length) {
    await fillRankingsFromSearchConsole(workspaceId, { keywordIds: toInsert.map((k) => k.id) })
  }
  return result
}

/**
 * Fills keyword positions from synced Search Console data: Google's average
 * position for the search term that exactly matches the keyword, for each day
 * it was shown. These rows rank below CSV and manual positions, which are
 * never replaced. Without `keywordIds` it covers every keyword in the
 * workspace; without dates, all synced history.
 */
export async function fillRankingsFromSearchConsole(
  workspaceId: string,
  options: { keywordIds?: string[]; from?: string; to?: string } = {},
) {
  const { keywordIds, from, to } = options
  if (keywordIds && keywordIds.length === 0) return
  const inWorkspace = and(
    eq(keywords.workspaceId, workspaceId),
    keywordIds ? inArray(keywords.id, keywordIds) : undefined,
  )

  // Google revises recent days, and a renamed keyword matches a different
  // search term, so the covered days are rebuilt rather than patched.
  await db.delete(keywordRankings).where(and(
    eq(keywordRankings.source, "gsc"),
    inArray(keywordRankings.keywordId, db.select({ id: keywords.id }).from(keywords).where(inWorkspace)),
    from ? gte(keywordRankings.date, from) : undefined,
    to ? lte(keywordRankings.date, to) : undefined,
  ))

  await db
    .insert(keywordRankings)
    .select(
      db
        .select({
          // Insert-select lists every column in order, the serial id included.
          id: sql<number>`nextval(pg_get_serial_sequence('keyword_rankings', 'id'))`.as("id"),
          keywordId: keywords.id,
          date: gscQueryDaily.date,
          position: gscQueryDaily.position,
          url: sql<string | null>`null`.as("url"),
          source: sql<string>`'gsc'`.as("source"),
        })
        .from(keywords)
        .innerJoin(gscQueryDaily, and(
          eq(gscQueryDaily.workspaceId, keywords.workspaceId),
          eq(gscQueryDaily.query, sql`lower(trim(${keywords.keyword}))`),
          eq(gscQueryDaily.country, "all"),
          eq(gscQueryDaily.device, "all"),
        ))
        .where(and(
          inWorkspace,
          gt(gscQueryDaily.position, 0),
          from ? gte(gscQueryDaily.date, from) : undefined,
          to ? lte(gscQueryDaily.date, to) : undefined,
        )),
    )
    .onConflictDoNothing()
}
