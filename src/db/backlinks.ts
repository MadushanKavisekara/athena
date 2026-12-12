import { and, eq, inArray, ne, sql } from "drizzle-orm"
import { db } from "./index"
import { backlinkSnapshots } from "./schema"

type SnapshotValues = typeof backlinkSnapshots.$inferInsert

/** A hand-entered snapshot replaces one day's totals. */
export async function upsertManualBacklinkSnapshot(snapshot: Omit<SnapshotValues, "source">) {
  await db.insert(backlinkSnapshots).values({ ...snapshot, source: "manual" })
    .onConflictDoUpdate({
      target: [backlinkSnapshots.workspaceId, backlinkSnapshots.date],
      set: {
        referringDomains: snapshot.referringDomains,
        totalBacklinks: snapshot.totalBacklinks,
        domainRating: snapshot.domainRating,
        newDomains: snapshot.newDomains,
        lostDomains: snapshot.lostDomains,
        source: "manual",
      },
    })
}

/** CSV refreshes can update CSV rows but cannot overwrite manual corrections. */
export async function importBacklinkSnapshots(rows: Omit<SnapshotValues, "source">[]) {
  if (!rows.length) return { imported: 0, protected: 0 }
  const workspaceId = rows[0].workspaceId
  const existing = await db.select({ date: backlinkSnapshots.date, source: backlinkSnapshots.source })
    .from(backlinkSnapshots)
    .where(and(
      eq(backlinkSnapshots.workspaceId, workspaceId),
      inArray(backlinkSnapshots.date, [...new Set(rows.map((row) => row.date))]),
    ))
  const protectedDates = new Set(existing.filter((row) => row.source === "manual").map((row) => row.date))
  // One row per date: Postgres refuses to update the same row twice in one statement.
  const accepted = [...new Map(rows
    .filter((row) => !protectedDates.has(row.date))
    .map((row) => [row.date, row])).values()]

  for (let i = 0; i < accepted.length; i += 400) {
    await db.insert(backlinkSnapshots).values(accepted.slice(i, i + 400).map((row) => ({ ...row, source: "csv" })))
      .onConflictDoUpdate({
        target: [backlinkSnapshots.workspaceId, backlinkSnapshots.date],
        setWhere: ne(backlinkSnapshots.source, "manual"),
        set: {
          referringDomains: sql`excluded.referring_domains`,
          totalBacklinks: sql`excluded.total_backlinks`,
          domainRating: sql`excluded.domain_rating`,
          newDomains: sql`excluded.new_domains`,
          lostDomains: sql`excluded.lost_domains`,
          source: "csv",
        },
      })
  }
  return { imported: accepted.length, protected: rows.length - accepted.length }
}
