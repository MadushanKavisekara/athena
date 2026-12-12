import { and, eq, inArray, isNotNull, or } from "drizzle-orm"
import { db } from "@/db"
import {
  aiCitations,
  aiReferralDaily,
  annotations,
  appUsers,
  backlinkSnapshots,
  betaWaitlist,
  bingSearchStats,
  connections,
  gscExportBatches,
  gscExportRows,
  gscPageDaily,
  gscQueryDaily,
  imports,
  keywords,
  metricDaily,
  settings,
  syncRuns,
  userAvatars,
  workspaces,
} from "@/db/schema"
import { aiPatternsKey } from "@/db/settings"
import { aiTrackerSettingKeys } from "@/db/aiTracker"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Removes a workspace and everything scoped to it. Most fact tables hold a
 * plain workspace id rather than a foreign key, so they're cleared explicitly;
 * the rest (content, audits, Google access, research) cascade with the row.
 */
export async function purgeWorkspace(tx: Tx, workspaceId: string) {
  const exportIds = await tx
    .select({ id: gscExportBatches.id })
    .from(gscExportBatches)
    .where(eq(gscExportBatches.workspaceId, workspaceId))
  if (exportIds.length) {
    await tx.delete(gscExportRows).where(inArray(gscExportRows.batchId, exportIds.map((row) => row.id)))
  }

  for (const table of [
    metricDaily,
    gscQueryDaily,
    gscPageDaily,
    gscExportBatches,
    bingSearchStats,
    aiReferralDaily,
    backlinkSnapshots,
    aiCitations,
    syncRuns,
    imports,
    connections,
  ]) {
    await tx.delete(table).where(eq(table.workspaceId, workspaceId))
  }

  // Rankings cascade from keywords; annotations scoped to this workspace go,
  // global ones (algorithm updates) stay.
  await tx.delete(keywords).where(eq(keywords.workspaceId, workspaceId))
  await tx.delete(annotations).where(and(eq(annotations.workspaceId, workspaceId)))
  await tx.delete(workspaces).where(eq(workspaces.id, workspaceId))
  await tx.delete(settings).where(or(
    eq(settings.key, `audit_config:${workspaceId}`),
    eq(settings.key, `posthog:${workspaceId}`),
    ...aiTrackerSettingKeys(workspaceId).map((key) => eq(settings.key, key)),
  ))
}

/**
 * Deletes a person's account: every workspace they own with all its data,
 * their own settings, photo and notes, then the account itself. Notifications
 * and research connections cascade with the account row.
 */
export async function purgeAccount(email: string) {
  const owner = email.toLowerCase()
  await db.transaction(async (tx) => {
    const owned = await tx.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.ownerEmail, owner))
    for (const { id } of owned) await purgeWorkspace(tx, id)

    await tx.delete(annotations).where(eq(annotations.ownerEmail, owner))
    await tx.delete(settings).where(inArray(settings.key, [
      `bing_api_key:${owner}`,
      aiPatternsKey(owner),
      `sidebar_order:${owner}`,
    ]))
    await tx.update(appUsers).set({ avatarId: null }).where(and(eq(appUsers.email, owner), isNotNull(appUsers.avatarId)))
    await tx.delete(userAvatars).where(eq(userAvatars.email, owner))
    await tx.delete(betaWaitlist).where(eq(betaWaitlist.email, owner))
    await tx.delete(appUsers).where(eq(appUsers.email, owner))
  })
}
