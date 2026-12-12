import "@tanstack/react-start/server-only"
import { createHash } from "node:crypto"
import { and, desc, eq } from "drizzle-orm"
import { db } from "./index"
import { gscExportBatches, gscExportRows, imports, workspaces } from "./schema"
import { upsertFacts, type Fact } from "./facts"
import { parseGscExportZip, type GscExportDimension } from "@/lib/gscExport"

export async function importGscExportZip(input: {
  workspaceId: string
  filename: string
  bytes: Uint8Array
}) {
  const [workspace] = await db
    .select({ id: workspaces.id, domain: workspaces.domain })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId))
  if (!workspace) throw new Error("Choose a valid workspace.")

  const parsed = parseGscExportZip(input.bytes)
  const workspaceHost = workspace.domain.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "")
  const mismatched = parsed.pageHosts.filter(
    (host) => host !== workspaceHost && !host.endsWith(`.${workspaceHost}`),
  )
  if (mismatched.length) {
    throw new Error(`The export contains pages on ${mismatched[0]}, not ${workspace.domain}. Choose the matching workspace.`)
  }

  const sha256 = createHash("sha256").update(input.bytes).digest("hex")
  const [existing] = await db
    .select({ id: gscExportBatches.id })
    .from(gscExportBatches)
    .where(and(eq(gscExportBatches.workspaceId, workspace.id), eq(gscExportBatches.sha256, sha256)))
  if (existing) {
    return { alreadyImported: true, days: parsed.days.length, breakdownRows: parsed.rows.length, skippedFacts: 0 }
  }

  const facts: Fact[] = parsed.days.flatMap((day) => [
    { workspaceId: workspace.id, channelId: "organic_search", date: day.date, metricKey: "clicks", value: day.clicks, source: "csv" },
    { workspaceId: workspace.id, channelId: "organic_search", date: day.date, metricKey: "impressions", value: day.impressions, source: "csv" },
    { workspaceId: workspace.id, channelId: "organic_search", date: day.date, metricKey: "ctr", value: day.impressions ? day.clicks / day.impressions : 0, source: "csv" },
    { workspaceId: workspace.id, channelId: "organic_search", date: day.date, metricKey: "position", value: day.position, source: "csv" },
  ])
  const result = await upsertFacts(facts)
  const batchId = `gsce_${crypto.randomUUID()}`

  await db.transaction(async (tx) => {
    await tx.insert(gscExportBatches).values({
      id: batchId,
      workspaceId: workspace.id,
      sha256,
      filename: input.filename,
      dateFrom: parsed.dateFrom,
      dateTo: parsed.dateTo,
      searchType: parsed.searchType,
      dateFilter: parsed.dateFilter,
    })
    for (let start = 0; start < parsed.rows.length; start += 500) {
      await tx.insert(gscExportRows).values(
        parsed.rows.slice(start, start + 500).map((row) => ({
          batchId,
          dimension: row.dimension,
          key: row.key,
          clicks: row.clicks,
          impressions: row.impressions,
          position: row.position,
        })),
      )
    }
    await tx.insert(imports).values({
      id: `imp_${crypto.randomUUID()}`,
      workspaceId: workspace.id,
      filename: input.filename,
      target: "gsc_zip",
      rowsImported: parsed.days.length + parsed.rows.length,
      rowsSkipped: result.skipped,
    })
  })

  return {
    alreadyImported: false,
    days: parsed.days.length,
    breakdownRows: parsed.rows.length,
    skippedFacts: result.skipped,
  }
}

export async function getLatestGscExport(workspaceId: string) {
  const [batch] = await db
    .select()
    .from(gscExportBatches)
    .where(eq(gscExportBatches.workspaceId, workspaceId))
    .orderBy(desc(gscExportBatches.importedAt))
    .limit(1)
  if (!batch) return null

  const dimensions = ["query", "page", "country", "device", "appearance"] as const
  const entries = await Promise.all(
    dimensions.map(async (dimension) => {
      const rows = await db
        .select({
          key: gscExportRows.key,
          clicks: gscExportRows.clicks,
          impressions: gscExportRows.impressions,
          position: gscExportRows.position,
        })
        .from(gscExportRows)
        .where(and(eq(gscExportRows.batchId, batch.id), eq(gscExportRows.dimension, dimension)))
        .orderBy(desc(gscExportRows.clicks), desc(gscExportRows.impressions))
        .limit(25)
      return [dimension, rows.map((row) => ({
        ...row,
        ctr: row.impressions ? row.clicks / row.impressions : 0,
      }))] as const
    }),
  )
  return {
    batch,
    byDimension: Object.fromEntries(entries) as Record<GscExportDimension, (typeof entries)[number][1]>,
  }
}
