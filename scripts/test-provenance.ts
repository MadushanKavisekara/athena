/**
 * Asserts the rule the whole two-source design rests on: a number entered by
 * hand must survive the next sync, and the sync must say what it refused to
 * overwrite.
 *
 * Self-contained. It sets up its own cell and removes it afterwards, so it can
 * run against a seeded or an empty database.
 *
 *   pnpm test:provenance
 */
import { and, eq } from "drizzle-orm"
import { db } from "../src/db"
import { prepareTestDb } from "./test-db"
import { metricDaily, workspaces } from "../src/db/schema"
import { upsertFacts } from "../src/db/facts"
import { clearOverride } from "../src/db/facts"

// A date far outside any seeded range, so the test can't collide with data.
const DATE = "2020-01-15"
const CHANNEL = "organic_search"

let passed = 0
let failed = 0

function check(label: string, ok: boolean, detail?: string) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` (${detail})` : ""}`)
  if (ok) passed++
  else failed++
}

async function read(workspaceId: string, metricKey: string) {
  const [row] = await db
    .select()
    .from(metricDaily)
    .where(
      and(
        eq(metricDaily.workspaceId, workspaceId),
        eq(metricDaily.date, DATE),
        eq(metricDaily.metricKey, metricKey),
      ),
    )
  return row
}

async function main() {
  await prepareTestDb()
  const [workspace] = await db.select().from(workspaces).limit(1)
  if (!workspace) {
    console.error("No workspace found. Run `pnpm db:seed` first.")
    process.exit(1)
  }
  const ws = workspace.id

  // 1. A sync lands first.
  await upsertFacts([
    { workspaceId: ws, channelId: CHANNEL, date: DATE, metricKey: "clicks", value: 100, source: "gsc" },
    { workspaceId: ws, channelId: CHANNEL, date: DATE, metricKey: "impressions", value: 1000, source: "gsc" },
  ])
  check("synced value is written", (await read(ws, "clicks"))?.value === 100)

  // 2. Someone corrects the clicks figure by hand.
  await upsertFacts([
    { workspaceId: ws, channelId: CHANNEL, date: DATE, metricKey: "clicks", value: 142, source: "manual", note: "test" },
  ])
  const corrected = await read(ws, "clicks")
  check("manual entry replaces the synced value", corrected?.value === 142)
  check("the cell is flagged as an override", corrected?.isOverride === true)

  // 3. The next sync runs over the same range.
  const result = await upsertFacts([
    { workspaceId: ws, channelId: CHANNEL, date: DATE, metricKey: "clicks", value: 100, source: "gsc" },
    { workspaceId: ws, channelId: CHANNEL, date: DATE, metricKey: "impressions", value: 1100, source: "gsc" },
  ])

  const after = await read(ws, "clicks")
  const impressions = await read(ws, "impressions")

  check(
    "manual entry survives the sync",
    after?.value === 142 && after?.source === "manual",
    `got ${after?.value} from ${after?.source}`,
  )
  check(
    "untouched cells still update normally",
    impressions?.value === 1100 && impressions?.source === "gsc",
    `got ${impressions?.value}`,
  )
  check(
    "the sync reports what it refused to overwrite",
    result.blockedByManual.length === 1 &&
      result.blockedByManual[0].metricKey === "clicks",
    JSON.stringify(result.blockedByManual),
  )

  // 4. Clearing the override lets the sync take over again.
  await clearOverride(ws, CHANNEL, DATE, "clicks")
  await upsertFacts([
    { workspaceId: ws, channelId: CHANNEL, date: DATE, metricKey: "clicks", value: 100, source: "gsc" },
  ])
  const reclaimed = await read(ws, "clicks")
  check(
    "clearing the override hands the cell back to the sync",
    reclaimed?.value === 100 && reclaimed?.source === "gsc",
    `got ${reclaimed?.value} from ${reclaimed?.source}`,
  )

  // Clean up so the test leaves no trace in the dashboard.
  for (const key of ["clicks", "impressions"]) {
    await clearOverride(ws, CHANNEL, DATE, key)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
