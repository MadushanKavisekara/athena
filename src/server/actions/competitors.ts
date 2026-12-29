
import { requireUser, requirePageAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { and, count, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { bulkInsert, runBatch } from "@/db/bulk"
import {
  competitorKeywords,
  competitorSnapshots,
  competitors,
  keywords,
  workspaces,
} from "@/db/schema"
import { fillRankingsFromSearchConsole, importRankingRows } from "@/db/keywordPositions"
import { parsePositionsCsv } from "@/lib/semrush"
import { toISO } from "@/lib/dates"
import { isoDateSchema } from "@/lib/outcomes"
import type { ActionResult } from "./metrics"

const MAX_COMPETITORS = 10

/** "https://www.Rival.com/blog" to "rival.com" */
function bareDomain(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[/?#].*$/, "")
}

async function workspaceById(id: string) {
  const [row] = await db.select().from(workspaces).where(eq(workspaces.id, id))
  return row ?? null
}

const competitorSchema = z.object({
  workspaceId: z.string().min(1),
  domain: z
    .string()
    .transform(bareDomain)
    .pipe(z.string().regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, "Enter a website, like rival.com")),
  name: z.string().trim().max(60).optional(),
})

export async function addCompetitor(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const parsed = competitorSchema.safeParse({
    workspaceId: formData.get("workspaceId"),
    domain: formData.get("domain") ?? "",
    name: formData.get("name") || undefined,
  })
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the website." }
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/competitors", "edit")
  const { workspaceId, domain, name } = parsed.data

  const workspace = await workspaceById(workspaceId)
  if (!workspace) return { ok: false, error: "Workspace not found." }
  if (bareDomain(workspace.domain) === domain) {
    return { ok: false, error: "That's your own site. Add a rival's website instead." }
  }
  const [{ n }] = await db
    .select({ n: count() })
    .from(competitors)
    .where(eq(competitors.workspaceId, workspaceId))
  if (n >= MAX_COMPETITORS) {
    return { ok: false, error: `You can follow up to ${MAX_COMPETITORS} competitors. Remove one first.` }
  }

  const inserted = await db
    .insert(competitors)
    .values({ id: `comp_${crypto.randomUUID()}`, workspaceId, domain, name: name || domain })
    .onConflictDoNothing()
    .returning({ id: competitors.id })
  if (inserted.length === 0) return { ok: false, error: `${domain} is already on the list.` }

  revalidatePath("/competitors")
  return { ok: true, message: `Added ${domain}.` }
}

export async function removeCompetitor(workspaceId: string, competitorId: string) {
  await requireUser()
  await requirePageAccess(workspaceId, "/competitors", "edit")
  await db
    .delete(competitors)
    .where(and(eq(competitors.id, competitorId), eq(competitors.workspaceId, workspaceId)))
  revalidatePath("/competitors")
}

/**
 * One Semrush Positions export, for your site or for a competitor. Your own
 * file goes into the Keywords rankings, so it counts everywhere else too.
 */
export async function uploadPositions(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(String(formData.get("workspaceId") ?? ""), "/competitors", "edit")
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const owner = String(formData.get("owner") ?? "")
  const fallbackDate = String(formData.get("date") ?? "") || toISO(new Date())
  if (!isoDateSchema.safeParse(fallbackDate).success) return { ok: false, error: "Choose a valid snapshot date." }
  const file = formData.get("file")

  const workspace = await workspaceById(workspaceId)
  if (!workspace) return { ok: false, error: "Workspace not found." }
  if (!(file instanceof File) || !file.size) return { ok: false, error: "Choose the file you exported from Semrush." }
  if (file.size > 3 * 1024 * 1024 || file.name.length > 200) return { ok: false, error: "Use a CSV under 3 MB with a shorter filename." }
  if (/\.xlsx?$/i.test(file.name)) return { ok: false, error: "That's an Excel file. In Semrush, export as CSV." }

  const parsed = parsePositionsCsv(await file.text())
  if (!parsed.ok) return parsed
  const rows = parsed.rows
  const date = rows.map((r) => r.date).filter(Boolean).sort().at(-1) ?? fallbackDate

  const expected = owner === "self"
    ? bareDomain(workspace.domain)
    : (await db
        .select({ domain: competitors.domain })
        .from(competitors)
        .where(and(eq(competitors.id, owner), eq(competitors.workspaceId, workspaceId))))[0]?.domain
  if (!expected) return { ok: false, error: "Choose whose file this is." }

  // A file saved under the wrong site would quietly skew every comparison.
  const hosts = rows.flatMap((r) => {
    try {
      return r.url ? [bareDomain(new URL(r.url).host)] : []
    } catch {
      return []
    }
  })
  const matching = hosts.filter((h) => h === expected || h.endsWith(`.${expected}`)).length
  if (hosts.length >= 5 && matching / hosts.length < 0.5) {
    const common = mostCommon(hosts)
    return { ok: false, error: `This file looks like it's for ${common}, not ${expected}.` }
  }

  if (owner === "self") {
    const result = await importRankingRows(
      workspaceId,
      rows.map((r) => ({
        keyword: r.keyword,
        position: r.position,
        date: r.date ?? date,
        url: r.url,
        volume: r.volume,
        difficulty: r.difficulty,
      })),
    )
    revalidatePath("/competitors")
    revalidatePath("/keywords", "layout")
    return {
      ok: true,
      message: `Saved ${result.imported} of your positions${result.protected ? `; ${result.protected} typed-in positions were kept` : ""}.`,
    }
  }

  const authorityScore = optionalNumber(formData.get("authorityScore"))
  const referringDomains = optionalNumber(formData.get("referringDomains"))
  const snapshotId = `csnap_${crypto.randomUUID()}`
  // One atomic step. Uploading the same date again replaces that day's file.
  await runBatch([
    db
      .delete(competitorSnapshots)
      .where(and(eq(competitorSnapshots.competitorId, owner), eq(competitorSnapshots.date, date))),
    db.insert(competitorSnapshots).values({
      id: snapshotId,
      competitorId: owner,
      date,
      filename: file.name,
      keywordsCount: rows.length,
      traffic: rows.some((r) => r.traffic != null)
        ? rows.reduce((a, r) => a + (r.traffic ?? 0), 0)
        : null,
      authorityScore,
      referringDomains: referringDomains == null ? null : Math.round(referringDomains),
    }),
    ...bulkInsert(competitorKeywords, rows.map((r) => ({
      snapshotId,
      keyword: r.keyword,
      position: r.position,
      previousPosition: r.previousPosition,
      volume: r.volume == null ? null : Math.round(r.volume),
      difficulty: r.difficulty == null ? null : Math.round(r.difficulty),
      url: r.url,
      traffic: r.traffic,
      intent: r.intent,
    }))),
  ])

  revalidatePath("/competitors")
  return { ok: true, message: `Saved ${rows.length} keywords for ${expected}, dated ${date}.` }
}

function optionalNumber(value: FormDataEntryValue | null) {
  const n = Number(String(value ?? "").replace(/,/g, "").trim())
  return String(value ?? "").trim() !== "" && Number.isFinite(n) ? n : null
}

function mostCommon(list: string[]) {
  const counts = new Map<string, number>()
  for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "another site"
}

/** Puts a keyword a competitor ranks for on the Keywords target list. */
export async function addGapTarget(input: {
  workspaceId: string
  keyword: string
  volume: number | null
  difficulty: number | null
}): Promise<ActionResult> {
  await requireUser()
  await requirePageAccess(input.workspaceId, ["/competitors", "/keywords"], "edit")
  if (!(await workspaceById(input.workspaceId))) return { ok: false, error: "Workspace not found." }
  const [found] = await db
    .select()
    .from(keywords)
    .where(and(
      eq(keywords.workspaceId, input.workspaceId),
      sql`lower(${keywords.keyword}) = ${input.keyword.toLowerCase()}`,
    ))
  if (found) {
    await db
      .update(keywords)
      .set({
        isTarget: true,
        priority: found.priority ?? "medium",
        volume: found.volume ?? input.volume,
        difficulty: found.difficulty ?? input.difficulty,
      })
      .where(eq(keywords.id, found.id))
  } else {
    const id = `kw_${crypto.randomUUID()}`
    await db.insert(keywords).values({
      id,
      workspaceId: input.workspaceId,
      keyword: input.keyword,
      isTarget: true,
      priority: "medium",
      volume: input.volume,
      difficulty: input.difficulty,
    })
    await fillRankingsFromSearchConsole(input.workspaceId, { keywordIds: [id] })
  }
  revalidatePath("/competitors")
  revalidatePath("/keywords", "layout")
  return { ok: true, message: "Added to targets." }
}
