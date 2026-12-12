/** Regression checks for manual entry and backlink CSV priority. Uses a disposable workspace. */
import { and, eq } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import { importBacklinkSnapshots, upsertManualBacklinkSnapshot } from "../src/db/backlinks"
import { importKeywordPositions, upsertManualKeywordPosition } from "../src/db/keywordPositions"
import { backlinkSnapshots, keywords, workspaces } from "../src/db/schema"
import { backlinkInputSchema } from "../src/lib/backlinks"
import { manualMetricInputSchema } from "../src/lib/manualMetrics"
import { keywordPositionInputSchema } from "../src/lib/keywords"

const workspaceId = `test_manual_${crypto.randomUUID()}`
let checks = 0

function check(label: string, passes: boolean) {
  if (!passes) throw new Error(label)
  checks++
  console.log(`PASS  ${label}`)
}

async function main() {
  await prepareTestDb()
  check("rejects negative backlink counts", !backlinkInputSchema.safeParse({
    workspaceId, date: "2020-01-01", referringDomains: -1, totalBacklinks: 3,
    domainRating: "", newDomains: 0, lostDomains: 0,
  }).success)
  check("rejects invalid domain rating", !backlinkInputSchema.safeParse({
    workspaceId, date: "2020-01-01", referringDomains: 1, totalBacklinks: 3,
    domainRating: 101, newDomains: 0, lostDomains: 0,
  }).success)
  check("rejects calendar dates that roll into another month", !backlinkInputSchema.safeParse({
    workspaceId, date: "2020-02-30", referringDomains: 1, totalBacklinks: 3,
    domainRating: "", newDomains: 0, lostDomains: 0,
  }).success)
  check("rejects manually entered CTR", !manualMetricInputSchema.safeParse({
    workspaceId, date: "2020-01-01", metricKey: "ctr", value: 0.05,
  }).success)
  check("rejects fractional counts and unknown metrics", !manualMetricInputSchema.safeParse({
    workspaceId, date: "2020-01-01", metricKey: "clicks", value: 1.5,
  }).success && !manualMetricInputSchema.safeParse({
    workspaceId, date: "2020-01-01", metricKey: "unknown", value: 1,
  }).success)
  check("rejects invalid keyword positions", !keywordPositionInputSchema.safeParse({
    workspaceId, keyword: "example", date: "2020-01-01", position: 0,
    targetUrl: "", volume: "", difficulty: "",
  }).success)

  await db.insert(workspaces).values({
    ownerEmail: "fixture@example.com",
    id: workspaceId, slug: workspaceId, name: "Temporary manual entry test", domain: "test.invalid",
  })
  try {
    const base = {
      workspaceId, date: "2020-01-01", referringDomains: 10, totalBacklinks: 30,
      domainRating: 20, newDomains: 2, lostDomains: 1,
    }
    await upsertManualBacklinkSnapshot(base)
    const skipped = await importBacklinkSnapshots([{ ...base, referringDomains: 999 }])
    const [manual] = await db.select().from(backlinkSnapshots).where(and(
      eq(backlinkSnapshots.workspaceId, workspaceId), eq(backlinkSnapshots.date, base.date),
    ))
    check("CSV cannot overwrite a manual snapshot", manual.referringDomains === 10 && manual.source === "manual" && skipped.protected === 1)

    const csv = { ...base, date: "2020-01-02", referringDomains: 20 }
    await importBacklinkSnapshots([csv])
    await importBacklinkSnapshots([{ ...csv, referringDomains: 21 }])
    const [refreshed] = await db.select().from(backlinkSnapshots).where(and(
      eq(backlinkSnapshots.workspaceId, workspaceId), eq(backlinkSnapshots.date, csv.date),
    ))
    check("CSV refresh updates CSV snapshots", refreshed.referringDomains === 21 && refreshed.source === "csv")

    await upsertManualBacklinkSnapshot({ ...csv, referringDomains: 22 })
    const [corrected] = await db.select().from(backlinkSnapshots).where(and(
      eq(backlinkSnapshots.workspaceId, workspaceId), eq(backlinkSnapshots.date, csv.date),
    ))
    check("manual correction replaces an imported snapshot", corrected.referringDomains === 22 && corrected.source === "manual")

    const keywordId = `kw_${crypto.randomUUID()}`
    await db.insert(keywords).values({
      id: keywordId, workspaceId, keyword: "test manual ranking",
    })
    const rank = { keywordId, date: "2020-01-01", position: 5, url: null }
    await upsertManualKeywordPosition(rank)
    const protectedRank = await importKeywordPositions([{ ...rank, position: 20 }])
    check("CSV cannot overwrite a manual ranking", protectedRank.protected === 1)
    const updatedRank = await db.query.keywordRankings.findFirst({
      where: (r, { and, eq }) => and(eq(r.keywordId, keywordId), eq(r.date, rank.date)),
    })
    check("manual ranking still has its position and source", updatedRank?.position === 5 && updatedRank.source === "manual")
  } finally {
    await db.delete(backlinkSnapshots).where(eq(backlinkSnapshots.workspaceId, workspaceId))
    await db.delete(keywords).where(eq(keywords.workspaceId, workspaceId))
    await db.delete(workspaces).where(eq(workspaces.id, workspaceId))
  }
  console.log(`${checks} manual entry checks passed`)
}

// The database stand-in keeps the process open, so leave explicitly.
main().then(() => process.exit(process.exitCode ?? 0), (error) => { console.error(error); process.exit(1) })
