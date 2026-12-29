import { and, eq, inArray, isNotNull, or } from "drizzle-orm"
import { db, inList } from "@/db"
import { runBatch, type BatchStatement } from "@/db/bulk"
import {
  aiCitations,
  aiReferralDaily,
  annotations,
  appUsers,
  backlinkSnapshots,
  betaWaitlist,
  connections,
  gscExportBatches,
  gscExportRows,
  imports,
  keywords,
  metricDaily,
  settings,
  syncRuns,
  userAvatars,
  workspaceMembers,
  workspaces,
} from "@/db/schema"
import { aiPatternsKey } from "@/db/settings"
import { aiTrackerSettingKeys } from "@/db/aiTracker"

/**
 * The statements that remove a workspace and everything scoped to it. Most
 * fact tables hold a plain workspace id rather than a foreign key, so they're
 * cleared explicitly; the rest (content, audits, Google access, research)
 * cascade with the row.
 */
function workspaceStatements(workspaceId: string): BatchStatement[] {
  return [
    db.delete(gscExportRows).where(inArray(
      gscExportRows.batchId,
      db.select({ id: gscExportBatches.id }).from(gscExportBatches).where(eq(gscExportBatches.workspaceId, workspaceId)),
    )),
    ...[
      metricDaily,
      gscExportBatches,
      aiReferralDaily,
      backlinkSnapshots,
      aiCitations,
      syncRuns,
      imports,
      connections,
    ].map((table) => db.delete(table).where(eq(table.workspaceId, workspaceId))),
    // Rankings cascade from keywords; annotations scoped to this workspace go,
    // global ones (algorithm updates) stay.
    db.delete(keywords).where(eq(keywords.workspaceId, workspaceId)),
    db.delete(annotations).where(eq(annotations.workspaceId, workspaceId)),
    db.delete(workspaces).where(eq(workspaces.id, workspaceId)),
    db.delete(settings).where(or(
      eq(settings.key, `audit_config:${workspaceId}`),
      eq(settings.key, `posthog:${workspaceId}`),
      eq(settings.key, `visitors:${workspaceId}`),
      ...aiTrackerSettingKeys(workspaceId).map((key) => eq(settings.key, key)),
    )),
  ]
}

/** Removes a workspace and all its data, in one atomic step. */
export async function purgeWorkspace(workspaceId: string) {
  await runBatch(workspaceStatements(workspaceId))
}

/**
 * Deletes a person's account: every workspace they own with all its data,
 * their own settings, photo and notes, then the account itself. Notifications
 * and research connections cascade with the account row. One atomic step.
 */
export async function purgeAccount(email: string) {
  const owner = email.toLowerCase()
  const owned = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.ownerEmail, owner))
  await runBatch([
    ...owned.flatMap(({ id }) => workspaceStatements(id)),
    db.delete(annotations).where(eq(annotations.ownerEmail, owner)),
    db.delete(settings).where(inList(settings.key, [
      `bing_api_key:${owner}`,
      aiPatternsKey(owner),
      `sidebar_order:${owner}`,
    ])),
    db.update(appUsers).set({ avatarId: null }).where(and(eq(appUsers.email, owner), isNotNull(appUsers.avatarId))),
    db.delete(userAvatars).where(eq(userAvatars.email, owner)),
    db.delete(betaWaitlist).where(eq(betaWaitlist.email, owner)),
    // What they added in other people's workspaces stays; their way in goes.
    db.delete(workspaceMembers).where(eq(workspaceMembers.email, owner)),
    db.delete(appUsers).where(eq(appUsers.email, owner)),
  ])
}
