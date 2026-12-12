import { and, eq, ne, sql } from "drizzle-orm"
import { db, slices, inList } from "./index"
import { bulkInsert, runBatch } from "./bulk"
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
  const existing = []
  for (const dates of slices([...new Set(rows.map((row) => row.date))])) {
    existing.push(...await db.select({ date: backlinkSnapshots.date, source: backlinkSnapshots.source })
      .from(backlinkSnapshots)
      .where(and(eq(backlinkSnapshots.workspaceId, workspaceId), inList(backlinkSnapshots.date, dates))))
  }
  const protectedDates = new Set(existing.filter((row) => row.source === "manual").map((row) => row.date))
  // One row per date: a file naming a date twice keeps its last row.
  const accepted = [...new Map(rows
    .filter((row) => !protectedDates.has(row.date))
    .map((row) => [row.date, row])).values()]

  await runBatch(bulkInsert(backlinkSnapshots, accepted.map((row) => ({ ...row, source: "csv" })), {
    target: [backlinkSnapshots.workspaceId, backlinkSnapshots.date],
    update: ["referringDomains", "totalBacklinks", "domainRating", "newDomains", "lostDomains", "source"],
    where: ne(backlinkSnapshots.source, "manual"),
  }))
  return { imported: accepted.length, protected: rows.length - accepted.length }
}
