import { and, eq, inArray, sql } from "drizzle-orm"
import { db } from "./index"
import { metricDaily } from "./schema"
import { SOURCE_PRIORITY, type SourceId } from "@/lib/constants"

export type Fact = {
  workspaceId: string
  channelId: string
  /** YYYY-MM-DD */
  date: string
  metricKey: string
  value: number
  source: SourceId
  connectionId?: string | null
  note?: string | null
}

export type UpsertResult = {
  written: number
  skipped: number
  /** Cells where a manual entry blocked incoming synced data. */
  blockedByManual: Array<{ date: string; metricKey: string }>
}

/**
 * The single writer every ingestion path funnels through. GSC, GA4, CSV and
 * the manual entry forms all end up here.
 *
 * Conflict rule: the higher-priority source wins, and manual outranks
 * everything. So a number typed by hand survives the next sync instead of
 * being silently overwritten, which is the whole point of having both paths.
 */
export async function upsertFacts(facts: Fact[]): Promise<UpsertResult> {
  if (facts.length === 0) return { written: 0, skipped: 0, blockedByManual: [] }

  const workspaceIds = [...new Set(facts.map((f) => f.workspaceId))]

  // One read of the affected cells, so we can apply the priority rule without
  // a round-trip per row.
  const existing = await db
    .select({
      workspaceId: metricDaily.workspaceId,
      channelId: metricDaily.channelId,
      date: metricDaily.date,
      metricKey: metricDaily.metricKey,
      source: metricDaily.source,
    })
    .from(metricDaily)
    .where(inArray(metricDaily.workspaceId, workspaceIds))

  const cellKey = (f: {
    workspaceId: string
    channelId: string
    date: string
    metricKey: string
  }) => `${f.workspaceId}|${f.channelId}|${f.date}|${f.metricKey}`

  const existingSource = new Map(
    existing.map((row) => [cellKey(row), row.source as SourceId]),
  )

  // Keyed by cell so a batch naming one cell twice keeps its last value;
  // Postgres refuses to update the same row twice in one statement.
  const toWrite = new Map<string, Fact>()
  const blockedByManual: UpsertResult["blockedByManual"] = []
  let skipped = 0

  for (const fact of facts) {
    const prev = existingSource.get(cellKey(fact))
    if (prev && SOURCE_PRIORITY[prev] > SOURCE_PRIORITY[fact.source]) {
      skipped++
      if (prev === "manual") {
        blockedByManual.push({ date: fact.date, metricKey: fact.metricKey })
      }
      continue
    }
    toWrite.set(cellKey(fact), fact)
  }

  const rows = [...toWrite.values()]
  const CHUNK = 500
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK)
    await db
      .insert(metricDaily)
      .values(
        chunk.map((f) => ({
          workspaceId: f.workspaceId,
          channelId: f.channelId,
          date: f.date,
          metricKey: f.metricKey,
          value: f.value,
          source: f.source,
          connectionId: f.connectionId ?? null,
          isOverride:
            f.source === "manual" && existingSource.has(cellKey(f)),
          note: f.note ?? null,
          updatedAt: new Date(),
        })),
      )
      .onConflictDoUpdate({
        target: [
          metricDaily.workspaceId,
          metricDaily.channelId,
          metricDaily.date,
          metricDaily.metricKey,
        ],
        set: {
          value: sql`excluded.value`,
          source: sql`excluded.source`,
          connectionId: sql`excluded.connection_id`,
          isOverride: sql`excluded.is_override`,
          note: sql`excluded.note`,
          updatedAt: sql`now()`,
        },
      })
  }

  return { written: rows.length, skipped, blockedByManual }
}

/** Drop a manual override so the next sync can repopulate the cell. */
export async function clearOverride(
  workspaceId: string,
  channelId: string,
  date: string,
  metricKey: string,
) {
  await db
    .delete(metricDaily)
    .where(
      and(
        eq(metricDaily.workspaceId, workspaceId),
        eq(metricDaily.channelId, channelId),
        eq(metricDaily.date, date),
        eq(metricDaily.metricKey, metricKey),
      ),
    )
}
