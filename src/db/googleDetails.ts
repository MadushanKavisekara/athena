import { and, eq, gte, lte } from "drizzle-orm"
import { db } from "./index"
import { bulkInsert, runBatch } from "./bulk"
import { aiReferralDaily, gscPageDaily, gscQueryDaily } from "./schema"

export type GscQueryInput = typeof gscQueryDaily.$inferInsert
export type GscPageInput = typeof gscPageDaily.$inferInsert
export type AiReferralInput = typeof aiReferralDaily.$inferInsert

export async function replaceGscQueries(
  workspaceId: string,
  from: string,
  to: string,
  rows: GscQueryInput[],
) {
  // One atomic step: the old rows for the range and the new ones.
  await runBatch([
    db.delete(gscQueryDaily).where(and(eq(gscQueryDaily.workspaceId, workspaceId), gte(gscQueryDaily.date, from), lte(gscQueryDaily.date, to))),
    ...bulkInsert(gscQueryDaily, rows),
  ])
}

export async function replaceGscPages(
  workspaceId: string,
  from: string,
  to: string,
  rows: GscPageInput[],
) {
  // One atomic step: the old rows for the range and the new ones.
  await runBatch([
    db.delete(gscPageDaily).where(and(eq(gscPageDaily.workspaceId, workspaceId), gte(gscPageDaily.date, from), lte(gscPageDaily.date, to))),
    ...bulkInsert(gscPageDaily, rows),
  ])
}

export async function replaceAiReferrals(
  workspaceId: string,
  from: string,
  to: string,
  rows: AiReferralInput[],
) {
  // One atomic step: the old rows for the range and the new ones.
  await runBatch([
    db.delete(aiReferralDaily).where(and(eq(aiReferralDaily.workspaceId, workspaceId), gte(aiReferralDaily.date, from), lte(aiReferralDaily.date, to))),
    ...bulkInsert(aiReferralDaily, rows),
  ])
}

