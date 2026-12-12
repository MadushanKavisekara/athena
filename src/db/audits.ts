import { and, desc, eq, gte, lte, sql } from "drizzle-orm"
import { subDays } from "date-fns"
import { db } from "./index"
import {
  auditDone,
  auditRuns,
  gscExportBatches,
  gscExportRows,
  gscPageDaily,
  settings,
  type Workspace,
} from "./schema"
import { fromISO, toISO } from "@/lib/dates"
import {
  auditConfigSchema,
  defaultAuditConfig,
  type AuditConfig,
} from "@/lib/audit/config"
import type { GscPageRow } from "@/lib/audit/run"
import type { AuditData } from "@/lib/audit/types"

/** A run left "running" this long was cut off (for example the app restarted). */
const STALE_MINUTES = 20

const configKey = (workspaceId: string) => `audit_config:${workspaceId}`

export async function getAuditConfig(workspace: Workspace): Promise<AuditConfig> {
  const [row] = await db.select().from(settings).where(eq(settings.key, configKey(workspace.id)))
  const parsed = auditConfigSchema.safeParse(row?.value)
  return parsed.success ? parsed.data : defaultAuditConfig(workspace.domain)
}

export async function saveAuditConfig(workspaceId: string, config: AuditConfig) {
  await db
    .insert(settings)
    .values({ key: configKey(workspaceId), value: config })
    .onConflictDoUpdate({ target: settings.key, set: { value: config } })
}

function rangeLabel(from: string, to: string) {
  const a = fromISO(from)
  const b = fromISO(to)
  const day = (d: Date) => `${d.getDate()} ${d.toLocaleString("en-US", { month: "short" })}`
  return `${day(a)} – ${day(b)} ${b.getFullYear()}`
}

/**
 * Search Console pages for the audit: the last 3 months of synced data, or the
 * most recent imported export when the workspace isn't connected.
 */
export async function getAuditSearchData(
  workspaceId: string,
): Promise<{ range: string; rows: GscPageRow[] } | null> {
  const [latest] = await db
    .select({ date: sql<string | null>`max(${gscPageDaily.date})` })
    .from(gscPageDaily)
    .where(eq(gscPageDaily.workspaceId, workspaceId))

  if (latest?.date) {
    const to = latest.date
    const from = toISO(subDays(fromISO(to), 90))
    const rows = await db
      .select({
        page: gscPageDaily.page,
        clicks: sql<number>`sum(${gscPageDaily.clicks})::float8`,
        impressions: sql<number>`sum(${gscPageDaily.impressions})::float8`,
        weighted: sql<number>`sum(${gscPageDaily.position} * ${gscPageDaily.impressions})::float8`,
      })
      .from(gscPageDaily)
      .where(
        and(
          eq(gscPageDaily.workspaceId, workspaceId),
          gte(gscPageDaily.date, from),
          lte(gscPageDaily.date, to),
        ),
      )
      .groupBy(gscPageDaily.page)
    return {
      range: rangeLabel(from, to),
      rows: rows.map((r) => ({
        page: r.page,
        clicks: Number(r.clicks),
        impressions: Number(r.impressions),
        position: Number(r.impressions) ? Number(r.weighted) / Number(r.impressions) : 0,
      })),
    }
  }

  const [batch] = await db
    .select()
    .from(gscExportBatches)
    .where(eq(gscExportBatches.workspaceId, workspaceId))
    .orderBy(desc(gscExportBatches.dateTo))
    .limit(1)
  if (!batch) return null
  const rows = await db
    .select()
    .from(gscExportRows)
    .where(and(eq(gscExportRows.batchId, batch.id), eq(gscExportRows.dimension, "page")))
  return {
    range: rangeLabel(batch.dateFrom, batch.dateTo),
    rows: rows.map((r) => ({
      page: r.key,
      clicks: r.clicks,
      impressions: r.impressions,
      position: r.position,
    })),
  }
}

const listColumns = {
  id: auditRuns.id,
  workspaceId: auditRuns.workspaceId,
  status: auditRuns.status,
  stage: auditRuns.stage,
  progress: auditRuns.progress,
  origin: auditRuns.origin,
  site: auditRuns.site,
  startedAt: auditRuns.startedAt,
  finishedAt: auditRuns.finishedAt,
  error: auditRuns.error,
  pagesAudited: auditRuns.pagesAudited,
  avgScore: auditRuns.avgScore,
  openIssues: auditRuns.openIssues,
  criticalIssues: auditRuns.criticalIssues,
}

export async function listAuditRuns(workspaceId: string) {
  await expireStaleRuns(workspaceId)
  return db
    .select(listColumns)
    .from(auditRuns)
    .where(eq(auditRuns.workspaceId, workspaceId))
    .orderBy(desc(auditRuns.startedAt))
}

export async function getAuditRun(workspaceId: string, runId: string) {
  const [run] = await db
    .select()
    .from(auditRuns)
    .where(and(eq(auditRuns.id, runId), eq(auditRuns.workspaceId, workspaceId)))
    .limit(1)
  if (!run) return null
  return { ...run, data: (run.data ?? null) as AuditData | null }
}

export async function getAuditRunStatus(runId: string) {
  const [run] = await db.select(listColumns).from(auditRuns).where(eq(auditRuns.id, runId)).limit(1)
  return run ?? null
}

async function expireStaleRuns(workspaceId: string) {
  const cutoff = new Date(Date.now() - STALE_MINUTES * 60_000)
  await db
    .update(auditRuns)
    .set({
      status: "error",
      error: "The audit stopped before it finished. Try running it again.",
      finishedAt: new Date(),
    })
    .where(
      and(
        eq(auditRuns.workspaceId, workspaceId),
        eq(auditRuns.status, "running"),
        lte(auditRuns.startedAt, cutoff),
      ),
    )
}

export async function getRunningAudit(workspaceId: string) {
  await expireStaleRuns(workspaceId)
  const [run] = await db
    .select(listColumns)
    .from(auditRuns)
    .where(and(eq(auditRuns.workspaceId, workspaceId), eq(auditRuns.status, "running")))
    .limit(1)
  return run ?? null
}

export async function getDoneKeys(workspaceId: string) {
  const rows = await db.select().from(auditDone).where(eq(auditDone.workspaceId, workspaceId))
  return new Map(rows.map((r) => [r.issueKey, r.doneAt]))
}

export async function setIssueDone(workspaceId: string, issueKey: string, done: boolean) {
  if (done) {
    await db
      .insert(auditDone)
      .values({ workspaceId, issueKey, doneAt: new Date() })
      .onConflictDoUpdate({
        target: [auditDone.workspaceId, auditDone.issueKey],
        set: { doneAt: new Date() },
      })
  } else {
    await db
      .delete(auditDone)
      .where(and(eq(auditDone.workspaceId, workspaceId), eq(auditDone.issueKey, issueKey)))
  }
}
