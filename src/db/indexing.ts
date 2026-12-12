import "@tanstack/react-start/server-only"
import { and, desc, eq, gt } from "drizzle-orm"
import { subHours } from "date-fns"
import { db } from "./index"
import { indexPages, indexRuns } from "./schema"
import { explainCoverage, type IndexGroup } from "@/lib/indexing/states"

export async function getRunningIndexRun(workspaceId: string) {
  // A run that died with the server should not block the button forever.
  const [row] = await db
    .select()
    .from(indexRuns)
    .where(and(
      eq(indexRuns.workspaceId, workspaceId),
      eq(indexRuns.status, "running"),
      gt(indexRuns.startedAt, subHours(new Date(), 2)),
    ))
    .limit(1)
  return row ?? null
}

export async function getLatestIndexRun(workspaceId: string) {
  const [row] = await db
    .select()
    .from(indexRuns)
    .where(eq(indexRuns.workspaceId, workspaceId))
    .orderBy(desc(indexRuns.startedAt))
    .limit(1)
  return row ?? null
}

/** The latest run that got as far as listing sitemaps. */
export async function getLatestSitemaps(workspaceId: string) {
  const rows = await db
    .select({ sitemaps: indexRuns.sitemaps, startedAt: indexRuns.startedAt })
    .from(indexRuns)
    .where(eq(indexRuns.workspaceId, workspaceId))
    .orderBy(desc(indexRuns.startedAt))
    .limit(5)
  return rows.find((r) => r.sitemaps != null) ?? null
}

export async function getIndexRunStatus(runId: string) {
  const [row] = await db.select().from(indexRuns).where(eq(indexRuns.id, runId))
  return row ?? null
}

export type IndexPageView = Awaited<ReturnType<typeof getIndexPages>>[number]

const ORDER: Record<IndexGroup | "error", number> = {
  problem: 0,
  unknown: 1,
  error: 2,
  expected: 3,
  indexed: 4,
}

export async function getIndexPages(workspaceId: string) {
  const rows = await db.select().from(indexPages).where(eq(indexPages.workspaceId, workspaceId))
  return rows
    .map((row) => {
      const explained = row.checkedAt
        ? explainCoverage(row.coverageState, row.verdict)
        : null
      return {
        ...row,
        group: (explained?.group ?? "error") as IndexGroup | "error",
        label: explained?.label ?? "Couldn't check",
        advice: explained?.advice ?? row.error ?? "Google didn't answer for this page.",
        // A stored answer with a newer error means the latest check failed.
        stale: Boolean(row.error && row.checkedAt),
      }
    })
    .sort((a, b) =>
      Number(Boolean(b.droppedAt)) - Number(Boolean(a.droppedAt)) ||
      ORDER[a.group] - ORDER[b.group] ||
      a.url.localeCompare(b.url),
    )
}

export function summarizeIndex(pages: IndexPageView[]) {
  const count = (group: IndexGroup | "error") => pages.filter((p) => p.group === group).length
  return {
    indexed: count("indexed"),
    problem: count("problem") + count("unknown"),
    expected: count("expected"),
    unchecked: count("error"),
    dropped: pages.filter((p) => p.droppedAt).length,
    total: pages.length,
  }
}
