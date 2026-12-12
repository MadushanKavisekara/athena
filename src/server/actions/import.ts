
import { requireUser } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { db } from "@/db"
import { imports } from "@/db/schema"
import { importBacklinkSnapshots } from "@/db/backlinks"
import { importRankingRows } from "@/db/keywordPositions"
import { upsertFacts, type Fact } from "@/db/facts"
import {
  TARGET_BY_ID,
  parseNumber,
  parseDate,
  type ImportTarget,
} from "@/lib/importTargets"
import { METRIC_BY_KEY } from "@/lib/constants"
import { csvImportSchema } from "@/lib/inputSchemas"
import { getWorkspaceById } from "@/db/queries"
import { httpUrlSchema } from "@/lib/webUrl"

export type ImportPayload = {
  workspaceId: string
  targetId: string
  filename: string
  /** field key -> CSV header */
  mapping: Record<string, string>
  rows: Record<string, string>[]
  /** Used when a rankings file has no date column. */
  defaultDate: string
  channelId?: string
}

export type ImportResult =
  | { ok: true; imported: number; skipped: number; message: string }
  | { ok: false; error: string }

function missingRequired(target: ImportTarget, mapping: Record<string, string>) {
  return target.fields
    .filter((f) => f.required && !mapping[f.key])
    .map((f) => f.label)
}

export async function importCsv(payload: ImportPayload): Promise<ImportResult> {
  await requireUser()
  const parsed = csvImportSchema.safeParse(payload)
  if (!parsed.success) return { ok: false, error: "Check the import format, dates and row limits. Use at most 5,000 rows and 100 columns." }
  payload = parsed.data
  if (!(await getWorkspaceById(payload.workspaceId))) return { ok: false, error: "Workspace not found." }
  const target = TARGET_BY_ID[payload.targetId]
  if (!target) return { ok: false, error: "Unknown import type." }

  const missing = missingRequired(target, payload.mapping)
  if (missing.length > 0) {
    return { ok: false, error: `Map a column for: ${missing.join(", ")}.` }
  }
  if (payload.rows.length === 0) {
    return { ok: false, error: "The file has no data rows." }
  }

  const get = (row: Record<string, string>, key: string) => {
    const header = payload.mapping[key]
    return header ? row[header] : undefined
  }

  let imported = 0
  let skipped = 0

  if (payload.targetId === "rankings") {
    const result = await importRankings(payload, get)
    imported = result.imported
    skipped = result.skipped
  } else if (payload.targetId === "backlinks") {
    const result = await importBacklinks(payload, get)
    imported = result.imported
    skipped = result.skipped
  } else {
    const result = await importMetrics(payload, get)
    imported = result.imported
    skipped = result.skipped
  }

  await db.insert(imports).values({
    id: `imp_${crypto.randomUUID()}`,
    workspaceId: payload.workspaceId,
    filename: payload.filename,
    target: payload.targetId,
    mapping: payload.mapping,
    rowsImported: imported,
    rowsSkipped: skipped,
  })

  revalidatePath("/", "layout")
  return {
    ok: true,
    imported,
    skipped,
    message: `Imported ${imported} row${imported === 1 ? "" : "s"}${
      skipped ? `, skipped ${skipped}` : ""
    }.`,
  }
}

type Getter = (row: Record<string, string>, key: string) => string | undefined

async function importRankings(payload: ImportPayload, get: Getter) {
  const parsed = payload.rows
    .map((row) => {
      const keyword = get(row, "keyword")?.trim()
      const position = parseNumber(get(row, "position"))
      const url = get(row, "url")?.trim() || null
      const rawDate = get(row, "date")?.trim()
      const date = rawDate ? parseDate(rawDate) : payload.defaultDate
      const volume = parseNumber(get(row, "volume"))
      const difficulty = parseNumber(get(row, "difficulty"))
      if (!keyword || keyword.length > 250 || position === null || position < 1 || !date ||
          (url && !httpUrlSchema.max(500).safeParse(url).success) ||
          (volume !== null && (volume < 0 || volume > 2_147_483_647)) ||
          (difficulty !== null && (difficulty < 0 || difficulty > 100))) return null
      return {
        keyword,
        position,
        date,
        url,
        volume: volume === null ? null : Math.round(volume),
        difficulty: difficulty === null ? null : Math.round(difficulty),
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  const skipped = payload.rows.length - parsed.length
  const result = await importRankingRows(payload.workspaceId, parsed)
  return { imported: result.imported, skipped: skipped + result.protected }
}

async function importBacklinks(payload: ImportPayload, get: Getter) {
  const rows = payload.rows
    .map((row) => {
      const date = parseDate(get(row, "date"))
      const referringDomains = parseNumber(get(row, "referringDomains"))
      if (!date || referringDomains === null || referringDomains < 0 || referringDomains > 2_147_483_647) return null
      for (const key of ["totalBacklinks", "newDomains", "lostDomains"]) {
        const value = parseNumber(get(row, key))
        if (value !== null && (value < 0 || value > 2_147_483_647)) return null
      }
      const rating = parseNumber(get(row, "domainRating"))
      if (rating !== null && (rating < 0 || rating > 100)) return null
      return {
        workspaceId: payload.workspaceId,
        date,
        referringDomains: Math.round(referringDomains),
        totalBacklinks: Math.round(parseNumber(get(row, "totalBacklinks")) ?? 0),
        domainRating: rating,
        newDomains: Math.round(parseNumber(get(row, "newDomains")) ?? 0),
        lostDomains: Math.round(parseNumber(get(row, "lostDomains")) ?? 0),
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  const result = await importBacklinkSnapshots(rows)
  return { imported: result.imported, skipped: payload.rows.length - rows.length + result.protected }
}

async function importMetrics(payload: ImportPayload, get: Getter) {
  const facts: Fact[] = []
  let skipped = 0

  for (const row of payload.rows) {
    const date = parseDate(get(row, "date"))
    if (!date) {
      skipped++
      continue
    }

    let wrote = false
    for (const field of TARGET_BY_ID.metrics.fields) {
      if (field.key === "date" || !payload.mapping[field.key]) continue
      const value = parseNumber(get(row, field.key))
      if (value === null || value < 0 || (field.key === "position" && value === 0) || (field.key === "ctr" && value > 100)) continue

      const def = METRIC_BY_KEY[field.key]
      // A CTR column of "4.2" means 4.2%, but "0.042" already is the ratio.
      const normalised =
        field.key === "ctr" && value > 1 ? value / 100 : value

      facts.push({
        workspaceId: payload.workspaceId,
        channelId: def?.channel ?? payload.channelId ?? "organic_search",
        date,
        metricKey: field.key,
        value: normalised,
        source: "csv",
      })
      wrote = true
    }
    if (!wrote) skipped++
  }

  const result = await upsertFacts(facts)
  return { imported: result.written, skipped: skipped + result.skipped }
}
