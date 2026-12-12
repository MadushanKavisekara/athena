import { safeErrorMessage } from "../security"
import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/db"
import { appUsers, connections, googleCredentials, workspaces } from "@/db/schema"
import { notify } from "@/db/notifications"
import { getBingApiKey } from "@/lib/bing/credentials"
import { getPostHogCredentials } from "@/lib/posthog/credentials"
import { runSourceSync, syncTopic, type SyncProvider } from "./runSync"

export type SyncOutcome = {
  workspaceName: string
  provider: SyncProvider
  written?: number
  skipped?: number
  error?: string
}

const SOURCE_NAMES: Record<SyncProvider, string> = {
  gsc: "Search Console",
  ga4: "Google Analytics",
  bing: "Bing",
  posthog: "PostHog",
}

/**
 * Every source that can run unattended: Google sources with a stored grant,
 * Bing sites when an API key is saved, and PostHog projects with a saved key. People whose access was
 * revoked are left out.
 */
export async function dueSources(workspaceId?: string) {
  const rows = await db
    .select({
      workspaceId: workspaces.id,
      ownerEmail: workspaces.ownerEmail,
      workspaceName: workspaces.name,
      provider: connections.provider,
      status: connections.status,
      bingSiteUrl: workspaces.bingSiteUrl,
      gscProperty: workspaces.gscProperty,
      ga4PropertyId: workspaces.ga4PropertyId,
      hasGoogle: googleCredentials.workspaceId,
    })
    .from(connections)
    .innerJoin(workspaces, eq(connections.workspaceId, workspaces.id))
    .innerJoin(appUsers, and(eq(appUsers.email, workspaces.ownerEmail), eq(appUsers.active, true)))
    .leftJoin(googleCredentials, eq(googleCredentials.workspaceId, workspaces.id))
    .where(and(eq(workspaces.isSample, false), isNull(workspaces.archivedAt), workspaceId ? eq(workspaces.id, workspaceId) : undefined))

  const bingKeys = new Map<string, string | null>()
  for (const row of rows) if (row.provider === "bing" && !bingKeys.has(row.ownerEmail)) {
    bingKeys.set(row.ownerEmail, await getBingApiKey(row.ownerEmail))
  }
  const postHog = new Set<string>()
  for (const row of rows) if (row.provider === "posthog" && (await getPostHogCredentials(row.workspaceId))) {
    postHog.add(row.workspaceId)
  }
  // A source that failed last time is tried again: one bad morning (an expired
  // token, a Google outage) must not stop the daily update for good. Only a
  // source someone deliberately skipped is left alone.
  return rows.filter(
    (row): row is typeof row & { provider: SyncProvider } =>
      row.status !== "skipped" &&
      (((row.provider === "gsc" && Boolean(row.gscProperty)) ||
        (row.provider === "ga4" && Boolean(row.ga4PropertyId))) &&
        Boolean(row.hasGoogle) ||
        (row.provider === "bing" && Boolean(bingKeys.get(row.ownerEmail)) && Boolean(row.bingSiteUrl)) ||
        (row.provider === "posthog" && postHog.has(row.workspaceId))),
  )
}

/**
 * Updates the given sources one after another. One failing source doesn't
 * stop the others, and each failure leaves a notice in its owner's bell.
 */
export async function syncSources(due: Awaited<ReturnType<typeof dueSources>>) {
  const outcomes: SyncOutcome[] = []
  for (const row of due) {
    try {
      const result = await runSourceSync(row.workspaceId, row.provider)
      outcomes.push({ workspaceName: row.workspaceName, provider: row.provider, ...result })
    } catch (error) {
      const message = safeErrorMessage(error, "Sync failed. Check the connection and try again.")
      outcomes.push({ workspaceName: row.workspaceName, provider: row.provider, error: message })
      await notify({
        workspaceId: row.workspaceId,
        level: "error",
        title: `${SOURCE_NAMES[row.provider]} didn't update`,
        body: `${message} The numbers stop at the last successful update until this is fixed.`,
        href: "/settings/integrations",
        topic: syncTopic(row.workspaceId, row.provider),
      }).catch(() => {})
    }
  }
  return outcomes
}

/** Every workspace in one go. Used by `pnpm sync`. */
export async function syncAllConnected(): Promise<SyncOutcome[]> {
  return syncSources(await dueSources())
}
