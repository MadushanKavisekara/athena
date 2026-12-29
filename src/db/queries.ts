import "@tanstack/react-start/server-only"
import { requireUser } from "@/lib/auth/access"
import { perRequestBy } from "@/server/context"
import { and, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm"
import { db, inList } from "./index"
import {
  workspaces,
  connections,
  metricDaily,
  aiReferralDaily,
  keywords,
  keywordRankings,
  backlinkSnapshots,
  aiCitations,
  annotations,
  syncRuns,
} from "./schema"
import type { DateRange } from "@/lib/dates"
import { rangeDays } from "@/lib/dates"
import { DERIVED_RATIOS, METRIC_BY_KEY, type SourceId } from "@/lib/constants"
import type { SourceStatus } from "@/lib/dataSources"

/* ------------------------------------------------------------------ */
/* Workspaces & config                                                 */
/* ------------------------------------------------------------------ */

export async function getWorkspaces() {
  const user = await requireUser()
  return ownWorkspaces(user.email)
}

async function ownWorkspaces(email: string) {
  return db.select().from(workspaces).where(eq(workspaces.ownerEmail, email)).orderBy(desc(workspaces.isDefault), workspaces.name)
}

/**
 * Someone's own workspaces, asked once per request. The gate asks as soon as
 * it reads the signed cookie, so callers must check the person is signed in
 * (requireUser) before using the answer.
 */
export const getOwnWorkspaces = perRequestBy(ownWorkspaces)

export async function getWorkspaceById(id: string) {
  const user = await requireUser()
  const [ws] = await db.select().from(workspaces).where(and(eq(workspaces.id, id), eq(workspaces.ownerEmail, user.email)))
  return ws ?? null
}

export async function getConnections(workspaceId: string) {
  return db.select({
    provider: connections.provider,
    status: connections.status,
    lastSyncedAt: connections.lastSyncedAt,
    lastError: connections.lastError,
  }).from(connections).where(eq(connections.workspaceId, workspaceId))
}

/** Alias so there's one definition of the status union, not two that drift. */
export type ConnectionStatus = SourceStatus

/** Status per data source, defaulting to "disconnected" for ones never touched. */
export async function getConnectionStatuses(
  workspaceId: string,
): Promise<Record<string, ConnectionStatus>> {
  const rows = await getConnections(workspaceId)
  return Object.fromEntries(
    rows.map((r) => [r.provider, r.status as ConnectionStatus]),
  )
}

export async function getRecentSyncRuns(workspaceId: string, limit = 20) {
  return db
    .select()
    .from(syncRuns)
    .where(eq(syncRuns.workspaceId, workspaceId))
    .orderBy(desc(syncRuns.startedAt))
    .limit(limit)
}

/* ------------------------------------------------------------------ */
/* The metric matrix                                                   */
/* ------------------------------------------------------------------ */

export type Cell = { value: number; source: SourceId; isOverride: boolean }
export type DayRow = Record<string, Cell>
export type Matrix = Map<string, DayRow>

/**
 * One read, pivoted in memory. The dataset is a local SQLite file with at most
 * ~500 days x ~10 metrics per workspace, so pivoting in JS is both faster to
 * write and fast enough, and it keeps the weighted-average logic in one
 * readable place instead of spread across SQL.
 */
export async function getMatrix(
  workspaceId: string,
  range: DateRange,
  channelId?: string,
): Promise<Matrix> {
  const rows = await db
    .select()
    .from(metricDaily)
    .where(
      and(
        eq(metricDaily.workspaceId, workspaceId),
        gte(metricDaily.date, range.from),
        lte(metricDaily.date, range.to),
        channelId ? eq(metricDaily.channelId, channelId) : undefined,
      ),
    )

  const matrix: Matrix = new Map()
  for (const r of rows) {
    let day = matrix.get(r.date)
    if (!day) {
      day = {}
      matrix.set(r.date, day)
    }
    day[r.metricKey] = {
      value: r.value,
      source: r.source as SourceId,
      isOverride: r.isOverride,
    }
  }
  return matrix
}

export type SeriesPoint = { date: string } & Record<string, number | string | null>

/** A missing day stays null so the chart cannot render it as a zero. */
export function toSeries(
  matrix: Matrix,
  metricKeys: string[],
  range: DateRange,
): SeriesPoint[] {
  return rangeDays(range).map((date) => {
    const day = matrix.get(date)
    const point: SeriesPoint = { date }
    for (const key of metricKeys) {
      const ratio = DERIVED_RATIOS[key]
      if (ratio) {
        const [num, den] = ratio
        point[key] = day?.[den]?.value && day[num]
          ? day[num].value / day[den].value
          : null
      } else {
        point[key] = day?.[key]?.value ?? null
      }
    }
    return point
  })
}

/**
 * Correct aggregation, which is where naive dashboards go wrong:
 *  - CTR is recomputed from summed clicks/impressions, never averaged.
 *  - Average position is weighted by impressions, never a flat mean.
 */
export function aggregate(matrix: Matrix, metricKey: string): number {
  const def = METRIC_BY_KEY[metricKey]
  const days = [...matrix.values()]

  const ratio = DERIVED_RATIOS[metricKey]
  if (ratio) {
    const [num, den] = ratio
    const top = days.reduce((a, d) => a + (d[num]?.value ?? 0), 0)
    const bottom = days.reduce((a, d) => a + (d[den]?.value ?? 0), 0)
    return bottom ? top / bottom : 0
  }

  if (metricKey === "position") {
    let weighted = 0
    let weight = 0
    for (const d of days) {
      const pos = d.position?.value
      const impr = d.impressions?.value ?? 0
      if (pos == null || impr === 0) continue
      weighted += pos * impr
      weight += impr
    }
    if (weight > 0) return weighted / weight
    const positions = days.map((d) => d.position?.value).filter((v): v is number => v != null)
    return positions.length ? positions.reduce((a, b) => a + b, 0) / positions.length : 0
  }

  const values = days.map((d) => d[metricKey]?.value).filter((v): v is number => v != null)
  if (values.length === 0) return 0
  if (def?.aggregation === "avg") {
    return values.reduce((a, b) => a + b, 0) / values.length
  }
  return values.reduce((a, b) => a + b, 0)
}

/** Which sources fed a metric over the window. Drives the provenance badge. */
export function sourcesFor(matrix: Matrix, metricKey: string) {
  const found = new Set<SourceId>()
  let hasOverride = false
  for (const day of matrix.values()) {
    const ratio = DERIVED_RATIOS[metricKey]
    const cells = ratio
      ? [day[ratio[0]], day[ratio[1]]]
      : [day[metricKey]]
    for (const cell of cells) {
      if (!cell) continue
      found.add(cell.source)
      if (cell.isOverride) hasOverride = true
    }
  }
  return { sources: [...found], hasOverride }
}

/** Days in the window with no data at all: an honest "we don't know" signal. */
export function missingDays(matrix: Matrix, metricKey: string, range: DateRange) {
  return rangeDays(range).filter((d) => {
    const day = matrix.get(d)
    const ratio = DERIVED_RATIOS[metricKey]
    if (!ratio) return day?.[metricKey] == null
    const [num, den] = ratio
    return day?.[num] == null || day[den] == null || day[den].value <= 0
  })
}

/** Recent hand-entered cells, independent of the reporting date filter. */
export async function getManualMetricEntries(workspaceId: string, limit = 30) {
  return db.select().from(metricDaily).where(and(
    eq(metricDaily.workspaceId, workspaceId),
    eq(metricDaily.source, "manual"),
  )).orderBy(desc(metricDaily.date), desc(metricDaily.updatedAt)).limit(limit)
}

/* ------------------------------------------------------------------ */
/* Search Console breakdowns                                           */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* AI search                                                           */
/* ------------------------------------------------------------------ */

export async function getAiBreakdown(workspaceId: string, range: DateRange) {
  const rows = await db
    .select({
      aiSource: aiReferralDaily.aiSource,
      sessions: sql<number>`sum(${aiReferralDaily.sessions})`,
      engaged: sql<number>`sum(${aiReferralDaily.engagedSessions})`,
      conversions: sql<number>`sum(${aiReferralDaily.conversions})`,
    })
    .from(aiReferralDaily)
    .where(
      and(
        eq(aiReferralDaily.workspaceId, workspaceId),
        gte(aiReferralDaily.date, range.from),
        lte(aiReferralDaily.date, range.to),
      ),
    )
    .groupBy(aiReferralDaily.aiSource)
    .orderBy(desc(sql`sum(${aiReferralDaily.sessions})`))

  return rows.map((r) => ({
    aiSource: r.aiSource,
    sessions: Number(r.sessions ?? 0),
    engaged: Number(r.engaged ?? 0),
    conversions: Number(r.conversions ?? 0),
  }))
}

/** Daily sessions per assistant, shaped for a stacked area chart. */
export async function getAiSeries(workspaceId: string, range: DateRange) {
  const rows = await db
    .select()
    .from(aiReferralDaily)
    .where(
      and(
        eq(aiReferralDaily.workspaceId, workspaceId),
        gte(aiReferralDaily.date, range.from),
        lte(aiReferralDaily.date, range.to),
      ),
    )

  const byDate = new Map<string, Record<string, number>>()
  for (const r of rows) {
    const day = byDate.get(r.date) ?? {}
    day[r.aiSource] = (day[r.aiSource] ?? 0) + r.sessions
    byDate.set(r.date, day)
  }
  return rangeDays(range).map(
    (date): SeriesPoint => ({ date, ...(byDate.get(date) ?? {}) }),
  )
}

export async function getAiCitations(workspaceId: string) {
  return db
    .select()
    .from(aiCitations)
    .where(eq(aiCitations.workspaceId, workspaceId))
    .orderBy(desc(aiCitations.checkedAt))
}

/* ------------------------------------------------------------------ */
/* Keywords & backlinks                                                */
/* ------------------------------------------------------------------ */

export async function getKeywordsWithRankings(workspaceId: string, range: DateRange) {
  const kws = await db
    .select()
    .from(keywords)
    .where(eq(keywords.workspaceId, workspaceId))
    .orderBy(sql`${keywords.volume} desc nulls last`)

  if (kws.length === 0) return []

  const ranks = await db
    .select()
    .from(keywordRankings)
    .where(
      and(
        inList(
          keywordRankings.keywordId,
          kws.map((k) => k.id),
        ),
        gte(keywordRankings.date, range.from),
        lte(keywordRankings.date, range.to),
      ),
    )
    .orderBy(keywordRankings.date)

  const byKeyword = new Map<string, typeof ranks>()
  for (const r of ranks) {
    const list = byKeyword.get(r.keywordId) ?? []
    list.push(r)
    byKeyword.set(r.keywordId, list)
  }

  // Target keywords with no positions yet belong on the Targets tab only.
  return kws.filter((k) => !k.isTarget || byKeyword.has(k.id)).map((k) => {
    const history = byKeyword.get(k.id) ?? []
    const first = history[0]
    const last = history[history.length - 1]
    return {
      ...k,
      history: history.map((h) => ({ date: h.date, position: h.position })),
      current: last?.position ?? null,
      // Negative = climbed. Kept raw; the UI decides how to colour it.
      change: first && last ? last.position - first.position : null,
      best: history.length ? Math.min(...history.map((h) => h.position)) : null,
      source: (last?.source ?? "manual") as SourceId,
    }
  })
}

export async function getBacklinkSeries(workspaceId: string, range: DateRange) {
  return db
    .select()
    .from(backlinkSnapshots)
    .where(
      and(
        eq(backlinkSnapshots.workspaceId, workspaceId),
        gte(backlinkSnapshots.date, range.from),
        lte(backlinkSnapshots.date, range.to),
      ),
    )
    .orderBy(backlinkSnapshots.date)
}

/* ------------------------------------------------------------------ */
/* Annotations                                                         */
/* ------------------------------------------------------------------ */

/** Workspace events plus events shared across this user's own workspaces. */
export async function getAnnotations(workspaceId: string, range?: DateRange) {
  const owner = db.select({ ownerEmail: workspaces.ownerEmail }).from(workspaces).where(eq(workspaces.id, workspaceId))
  return db
    .select()
    .from(annotations)
    .where(
      and(
        or(eq(annotations.workspaceId, workspaceId), and(isNull(annotations.workspaceId), sql`${annotations.ownerEmail} = ${owner}`)),
        range ? gte(annotations.date, range.from) : undefined,
        range ? lte(annotations.date, range.to) : undefined,
      ),
    )
    .orderBy(desc(annotations.date))
}
