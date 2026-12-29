import { and, eq, gte, lte, ne } from "drizzle-orm"
import { db, slices, inList } from "./index"
import { bulkInsert, runBatch } from "./bulk"
import { keywordRankings, keywords } from "./schema"
import { after } from "@/server/request"
import { earliestGscDate, toISO } from "@/lib/dates"
import { searchRequest, siteSearchConsole } from "@/lib/searchDetail"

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
  // D1 takes up to 100 values a statement, so the lookup goes in slices.
  const existing = []
  for (const someIds of slices(ids, 2)) {
    existing.push(...await db.select({ keywordId: keywordRankings.keywordId, date: keywordRankings.date })
      .from(keywordRankings).where(and(
        inList(keywordRankings.keywordId, someIds),
        dates.length <= 40 ? inList(keywordRankings.date, dates) : undefined,
        eq(keywordRankings.source, "manual"),
      )))
  }
  const protectedCells = new Set(existing.map((row) => `${row.keywordId}|${row.date}`))
  // A file listing a keyword twice for one date keeps its last row.
  const accepted = [...new Map(rows
    .filter((row) => !protectedCells.has(`${row.keywordId}|${row.date}`))
    .map((row) => [`${row.keywordId}|${row.date}`, row])).values()]

  await runBatch(bulkInsert(keywordRankings, accepted.map((row) => ({ ...row, source: "csv" })), {
    target: [keywordRankings.keywordId, keywordRankings.date],
    update: ["position", "url", "source"],
    where: ne(keywordRankings.source, "manual"),
  }))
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
  const existing = []
  for (const someNames of slices(names, 1)) {
    existing.push(...await db
      .select({ id: keywords.id, keyword: keywords.keyword })
      .from(keywords)
      .where(and(eq(keywords.workspaceId, workspaceId), inList(keywords.keyword, someNames))))
  }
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

  await runBatch(bulkInsert(keywords, toInsert))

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

/** A keyword as a literal in Search Console's regular expressions (RE2). */
function literal(text: string) {
  return text.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&")
}

/**
 * Fills keyword positions from Search Console: Google's average position for
 * the search term that exactly matches the keyword, for each day it was
 * shown. Only tracked keywords are saved, never every search. These rows rank
 * below CSV and manual positions, which are never replaced. Without
 * `keywordIds` it covers every keyword in the workspace; without dates, all
 * the history Search Console keeps.
 */
export async function fillRankingsFromSearchConsole(
  workspaceId: string,
  options: { keywordIds?: string[]; from?: string; to?: string } = {},
) {
  const { keywordIds } = options
  if (keywordIds && keywordIds.length === 0) return
  const query = await siteSearchConsole(workspaceId)
  if (!query) return
  const tracked = await db.select({ id: keywords.id, keyword: keywords.keyword }).from(keywords).where(and(
    eq(keywords.workspaceId, workspaceId),
    keywordIds ? inList(keywords.id, keywordIds) : undefined,
  ))
  if (!tracked.length) return
  const range = { from: options.from ?? earliestGscDate(), to: options.to ?? toISO(new Date()) }
  const idsByTerm = new Map<string, string[]>()
  for (const k of tracked) {
    const term = k.keyword.trim().toLowerCase()
    idsByTerm.set(term, [...(idsByTerm.get(term) ?? []), k.id])
  }

  // Search Console takes a regular expression of up to about 4,000 characters,
  // so the keywords go in groups, and each group's answer in pages.
  const groups: string[][] = [[]]
  let length = 0
  for (const term of idsByTerm.keys()) {
    const piece = literal(term).length + 1
    if (length + piece > 3500 && groups.at(-1)!.length) { groups.push([]); length = 0 }
    groups.at(-1)!.push(term)
    length += piece
  }
  const rows: Omit<Ranking, "id">[] = []
  for (const group of groups) {
    for (let startRow = 0; ; startRow += 25_000) {
      const response = await query(searchRequest(["date", "query"], range, 25_000, {
        startRow,
        dimensionFilterGroups: [{ groupType: "and", filters: [{ dimension: "query", operator: "includingRegex", expression: `^(?:${group.map(literal).join("|")})$` }] }],
      }))
      for (const row of response.rows ?? []) {
        const [date, term] = row.keys ?? []
        if (!date || !term || !(row.position && row.position > 0)) continue
        for (const keywordId of idsByTerm.get(term.toLowerCase()) ?? []) {
          rows.push({ keywordId, date, position: row.position, url: null, source: "gsc" })
        }
      }
      if ((response.rows?.length ?? 0) < 25_000) break
    }
  }

  // Google revises recent days, and a renamed keyword matches a different
  // search term, so the covered days are rebuilt rather than patched, in one
  // atomic step. Typed-in and CSV positions are kept.
  await runBatch([
    db.delete(keywordRankings).where(and(
      eq(keywordRankings.source, "gsc"),
      inList(keywordRankings.keywordId, tracked.map((k) => k.id)),
      gte(keywordRankings.date, range.from),
      lte(keywordRankings.date, range.to),
    )),
    ...bulkInsert(keywordRankings, rows, { target: [keywordRankings.keywordId, keywordRankings.date], nothing: true }),
  ])
}

/**
 * The same for keywords just added or renamed, after the save has answered:
 * Google can take seconds, and the keyword itself is already saved. If it
 * fails, the morning update fills the positions in.
 */
export function fillRankingsLater(workspaceId: string, keywordIds: string[]) {
  if (keywordIds.length) after(() => fillRankingsFromSearchConsole(workspaceId, { keywordIds }))
}
