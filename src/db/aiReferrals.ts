import { and, eq, gte, lte } from "drizzle-orm"
import { db } from "./index"
import { bulkInsert, runBatch } from "./bulk"
import { aiReferralDaily } from "./schema"

export type AiReferralInput = typeof aiReferralDaily.$inferInsert

/** Replaces the visits from AI assistants for a date range, in one atomic step. */
export async function replaceAiReferrals(
  workspaceId: string,
  from: string,
  to: string,
  rows: AiReferralInput[],
) {
  await runBatch([
    db.delete(aiReferralDaily).where(and(eq(aiReferralDaily.workspaceId, workspaceId), gte(aiReferralDaily.date, from), lte(aiReferralDaily.date, to))),
    ...bulkInsert(aiReferralDaily, rows),
  ])
}
