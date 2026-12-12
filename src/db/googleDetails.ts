import { and, eq, gte, lte } from "drizzle-orm"
import { db } from "./index"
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
  await db.transaction(async (tx) => {
    await tx
      .delete(gscQueryDaily)
      .where(
        and(
          eq(gscQueryDaily.workspaceId, workspaceId),
          gte(gscQueryDaily.date, from),
          lte(gscQueryDaily.date, to),
        ),
      )
    for (const chunk of chunks(rows, 200)) {
      await tx.insert(gscQueryDaily).values(chunk)
    }
  })
}

export async function replaceGscPages(
  workspaceId: string,
  from: string,
  to: string,
  rows: GscPageInput[],
) {
  await db.transaction(async (tx) => {
    await tx
      .delete(gscPageDaily)
      .where(
        and(
          eq(gscPageDaily.workspaceId, workspaceId),
          gte(gscPageDaily.date, from),
          lte(gscPageDaily.date, to),
        ),
      )
    for (const chunk of chunks(rows, 200)) {
      await tx.insert(gscPageDaily).values(chunk)
    }
  })
}

export async function replaceAiReferrals(
  workspaceId: string,
  from: string,
  to: string,
  rows: AiReferralInput[],
) {
  await db.transaction(async (tx) => {
    await tx
      .delete(aiReferralDaily)
      .where(
        and(
          eq(aiReferralDaily.workspaceId, workspaceId),
          gte(aiReferralDaily.date, from),
          lte(aiReferralDaily.date, to),
        ),
      )
    for (const chunk of chunks(rows, 150)) {
      await tx.insert(aiReferralDaily).values(chunk)
    }
  })
}

function chunks<T>(rows: T[], size: number) {
  const result: T[][] = []
  for (let index = 0; index < rows.length; index += size) {
    result.push(rows.slice(index, index + size))
  }
  return result
}
