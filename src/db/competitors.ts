import "@tanstack/react-start/server-only"
import { and, desc, eq, sql } from "drizzle-orm"
import { subDays } from "date-fns"
import { db, inList } from "./index"
import {
  aiCitations,
  competitorKeywords,
  competitorSnapshots,
  competitors,
  keywordRankings,
  keywords,
} from "./schema"
import { fromISO, toISO } from "@/lib/dates"
import { googleRows } from "@/lib/searchDetail"

/** Positions past this are "not ranking" for comparison purposes. */
const RANKING_LIMIT = 100

export type CompetitorCard = Awaited<ReturnType<typeof getCompetitorCards>>[number]

export async function getCompetitorCards(workspaceId: string) {
  const list = await db
    .select()
    .from(competitors)
    .where(eq(competitors.workspaceId, workspaceId))
    .orderBy(competitors.createdAt)
  if (list.length === 0) return []

  const snapshots = await db
    .select()
    .from(competitorSnapshots)
    .where(inList(competitorSnapshots.competitorId, list.map((c) => c.id)))
    .orderBy(desc(competitorSnapshots.date))

  const latestIds = list
    .map((c) => snapshots.find((s) => s.competitorId === c.id)?.id)
    .filter((id): id is string => Boolean(id))
  const topTen = latestIds.length
    ? await db
        .select({ snapshotId: competitorKeywords.snapshotId, n: sql<number>`count(*)` })
        .from(competitorKeywords)
        .where(and(inList(competitorKeywords.snapshotId, latestIds), sql`${competitorKeywords.position} <= 10`))
        .groupBy(competitorKeywords.snapshotId)
    : []

  const citations = await db
    .select({ competitorsCited: aiCitations.competitorsCited })
    .from(aiCitations)
    .where(eq(aiCitations.workspaceId, workspaceId))

  return list.map((c) => {
    const own = snapshots.filter((s) => s.competitorId === c.id)
    const [latest, previous] = own
    const mentions = citations.filter((row) => {
      const text = row.competitorsCited?.toLowerCase() ?? ""
      return text.includes(c.domain) || (c.name !== c.domain && text.includes(c.name.toLowerCase()))
    }).length
    return {
      ...c,
      latest: latest ?? null,
      previous: previous ?? null,
      topTen: Number(topTen.find((t) => t.snapshotId === latest?.id)?.n ?? 0),
      aiMentions: mentions,
      // Authority and links are typed in occasionally; show the newest one given.
      authority: own.find((s) => s.authorityScore != null) ?? null,
    }
  })
}

export type YourPosition = { position: number; source: "semrush" | "manual" | "gsc"; date: string }

/** Your site's summary for the card beside the competitors. */
export async function getOwnSummary(workspaceId: string) {
  const [latest] = await db
    .select({ date: sql<string>`max(${keywordRankings.date})` })
    .from(keywordRankings)
    .innerJoin(keywords, eq(keywords.id, keywordRankings.keywordId))
    .where(and(eq(keywords.workspaceId, workspaceId), eq(keywordRankings.source, "csv")))
  if (!latest?.date) return null
  const [row] = await db
    .select({
      n: sql<number>`count(*)`,
      top: sql<number>`sum(case when ${keywordRankings.position} <= 10 then 1 else 0 end)`,
    })
    .from(keywordRankings)
    .innerJoin(keywords, eq(keywords.id, keywordRankings.keywordId))
    .where(and(
      eq(keywords.workspaceId, workspaceId),
      eq(keywordRankings.source, "csv"),
      eq(keywordRankings.date, latest.date),
    ))
  return { date: latest.date, keywordsCount: Number(row?.n ?? 0), topTen: Number(row?.top ?? 0) }
}

export type ComparisonRow = {
  keyword: string
  volume: number | null
  difficulty: number | null
  intent: string | null
  you: YourPosition | null
  rivals: Record<string, number | null>
  status: "gap" | "behind" | "ahead" | "none"
  isTarget: boolean
}

/**
 * Every keyword any competitor's latest file ranks for, next to your position.
 * Yours comes from your newest Semrush or typed-in position, and failing that
 * from Search Console's last 28 days (marked, since it's an average).
 */
export async function getKeywordComparison(workspaceId: string, cards: CompetitorCard[]) {
  const latestIds = cards.map((c) => c.latest?.id).filter((id): id is string => Boolean(id))
  if (latestIds.length === 0) return []
  const competitorBySnapshot = new Map(cards.filter((c) => c.latest).map((c) => [c.latest!.id, c.id]))

  const theirs = await db
    .select()
    .from(competitorKeywords)
    .where(inList(competitorKeywords.snapshotId, latestIds))

  const rows = new Map<string, ComparisonRow>()
  for (const k of theirs) {
    const key = k.keyword.toLowerCase()
    const row = rows.get(key) ?? {
      keyword: k.keyword,
      volume: null,
      difficulty: null,
      intent: null,
      you: null,
      rivals: {},
      status: "none" as const,
      isTarget: false,
    }
    row.volume = Math.max(row.volume ?? 0, k.volume ?? 0) || row.volume
    row.difficulty = row.difficulty ?? k.difficulty
    row.intent = row.intent ?? k.intent
    const competitorId = competitorBySnapshot.get(k.snapshotId)!
    const prev = row.rivals[competitorId]
    row.rivals[competitorId] = prev == null ? k.position : Math.min(prev, k.position)
    rows.set(key, row)
  }

  // Your tracked keywords: newest position per keyword.
  const mine = await db
    .select({
      keyword: keywords.keyword,
      isTarget: keywords.isTarget,
      position: keywordRankings.position,
      date: keywordRankings.date,
      source: keywordRankings.source,
    })
    .from(keywords)
    .leftJoin(keywordRankings, eq(keywordRankings.keywordId, keywords.id))
    .where(eq(keywords.workspaceId, workspaceId))
  for (const m of mine) {
    const row = rows.get(m.keyword.toLowerCase())
    if (!row) continue
    if (m.isTarget) row.isTarget = true
    if (m.position == null || !m.date) continue
    if (!row.you || m.date > row.you.date) {
      row.you = { position: m.position, source: m.source === "manual" ? "manual" : "semrush", date: m.date }
    }
  }

  // Search Console fills in what your own files don't cover.
  const missing = [...rows.entries()].filter(([, r]) => !r.you).map(([k]) => k)
  if (missing.length) {
    const to = toISO(subDays(new Date(), 3))
    const range = { from: toISO(subDays(fromISO(to), 28)), to }
    const searches = await googleRows(workspaceId, "query", range, 25_000)
    for (const f of searches) {
      const row = rows.get(f.key.toLowerCase())
      if (!row || row.you || !f.impressions) continue
      row.you = { position: f.position, source: "gsc", date: range.to }
    }
  }

  for (const row of rows.values()) {
    const rival = Math.min(...Object.values(row.rivals).map((p) => p ?? Infinity))
    const you = row.you && row.you.position <= RANKING_LIMIT ? row.you.position : null
    row.status =
      you == null
        ? rival <= 20 ? "gap" : "none"
        : rival < you ? "behind" : "ahead"
  }

  return [...rows.values()].sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
}
