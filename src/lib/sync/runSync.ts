
import { SAMPLE_SITE_MESSAGE, safeErrorMessage } from "../security"
import { and, eq, gt } from "drizzle-orm"
import { addHours, max, min, subDays, subMonths } from "date-fns"
import { db } from "@/db"
import { connections, syncRuns, workspaces } from "@/db/schema"
import { setConnectionState } from "@/db/connections"
import { resolveNotification } from "@/db/notifications"
import { earliestGscDate, latestCompleteDate, toISO, type DateRange } from "@/lib/dates"
import { syncSearchConsole } from "./gsc"
import { syncGoogleAnalytics } from "./ga4"
import { syncBing } from "./bing"
import { syncPostHog } from "./posthog"
import { getBingApiKey } from "@/lib/bing/credentials"
import { getPostHogCredentials } from "@/lib/posthog/credentials"

export type GoogleProvider = "gsc" | "ga4"
export type SyncProvider = GoogleProvider | "bing" | "posthog"
export const SYNC_PROVIDERS: readonly SyncProvider[] = ["gsc", "ga4", "bing", "posthog"]

/** The notification topic for one source's daily update. */
export function syncTopic(workspaceId: string, provider: SyncProvider) {
  return `sync:${workspaceId}:${provider}`
}

export async function runSourceSync(
  workspaceId: string,
  provider: SyncProvider,
) {
  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
  if (!workspace) throw new Error("Workspace not found.")
  if (workspace.isSample) throw new Error(SAMPLE_SITE_MESSAGE)

  const [connection] = await db
    .select()
    .from(connections)
    .where(
      and(
        eq(connections.workspaceId, workspaceId),
        eq(connections.provider, provider),
      ),
    )
  if (!connection) throw new Error(`${providerName(provider)} is not configured.`)

  const runningSince = addHours(new Date(), -2)
  const [running] = await db
    .select({ id: syncRuns.id })
    .from(syncRuns)
    .where(
      and(
        eq(syncRuns.workspaceId, workspaceId),
        eq(syncRuns.provider, provider),
        eq(syncRuns.status, "running"),
        gt(syncRuns.startedAt, runningSince),
      ),
    )
  if (running) throw new Error(`${providerName(provider)} is already syncing.`)

  // Bing has no date parameters and always returns what it keeps (about six
  // months), so the recorded range is filled in from what actually arrived.
  const range = provider === "bing"
    ? { from: toISO(subMonths(new Date(), 6)), to: toISO(subDays(new Date(), 1)) }
    : syncRange(provider, connection.lastSyncedAt)
  const [{ id: runId }] = await db
    .insert(syncRuns)
    .values({
      workspaceId,
      connectionId: connection.id,
      provider,
      status: "running",
      startedAt: new Date(),
      dateFrom: range.from,
      dateTo: range.to,
    })
    .returning({ id: syncRuns.id })

  try {
    const result: { written: number; skipped: number; from?: string | null; to?: string | null } =
      provider === "bing"
        ? await syncBing({
            workspaceId,
            connectionId: connection.id,
            apiKey: (await getBingApiKey(workspace.ownerEmail)) ?? missingBingKey(),
            siteUrl: workspace.bingSiteUrl ?? missingProperty("Bing"),
          })
        : provider === "posthog"
        ? await syncPostHog({
            workspaceId,
            connectionId: connection.id,
            credentials: (await getPostHogCredentials(workspaceId)) ?? missingPostHogKey(),
            range,
          })
        : provider === "gsc"
        ? await syncSearchConsole({
            workspaceId,
            connectionId: connection.id,
            property: workspace.gscProperty ?? missingProperty("Search Console"),
            range,
          })
        : await syncGoogleAnalytics({
            workspaceId,
            connectionId: connection.id,
            propertyId: workspace.ga4PropertyId ?? missingProperty("Analytics"),
            range,
          })

    await db
      .update(syncRuns)
      .set({
        status: "success",
        finishedAt: new Date(),
        rowsWritten: result.written,
        rowsSkipped: result.skipped,
        ...(result.from && result.to ? { dateFrom: result.from, dateTo: result.to } : {}),
      })
      .where(eq(syncRuns.id, runId))
    await setConnectionState({
      workspaceId,
      provider,
      status: "connected",
      lastError: null,
      lastSyncedAt: new Date(),
    })
    // Working again, so a "didn't update" notice no longer needs attention.
    await resolveNotification(workspace.ownerEmail, syncTopic(workspaceId, provider))
    return result
  } catch (error) {
    const message = readableError(error, provider)
    await db
      .update(syncRuns)
      .set({ status: "error", finishedAt: new Date(), error: message })
      .where(eq(syncRuns.id, runId))
    await setConnectionState({
      workspaceId,
      provider,
      status: "error",
      lastError: message,
    })
    throw new Error(message)
  }
}

/**
 * The first sync takes everything Google keeps. After that, each sync re-reads
 * the last week (Google revises recent days) and also reaches back to the last
 * day the previous successful sync covered, so days missed while updates
 * weren't running are filled in rather than left as permanent gaps.
 */
function syncRange(provider: GoogleProvider | "posthog", lastSyncedAt: Date | null): DateRange {
  const now = new Date()
  const end = provider === "gsc" ? latestCompleteDate(now) : subDays(now, 1)
  const earliest = provider === "gsc"
    ? new Date(`${earliestGscDate(now)}T00:00:00`)
    : subMonths(end, 16)
  if (!lastSyncedAt) return { from: toISO(earliest), to: toISO(end) }

  const lastCovered = provider === "gsc" ? latestCompleteDate(lastSyncedAt) : subDays(lastSyncedAt, 1)
  const from = min([subDays(end, 6), subDays(lastCovered, 3)])
  return { from: toISO(max([from, earliest])), to: toISO(end) }
}

function missingProperty(name: string): never {
  throw new Error(`Choose a ${name} property before syncing.`)
}

function missingBingKey(): never {
  throw new Error("Add your Bing API key in Settings, Integrations before syncing.")
}

function missingPostHogKey(): never {
  throw new Error("Connect PostHog in Settings, Integrations before syncing.")
}

export function providerName(provider: SyncProvider) {
  return provider === "bing" ? "Bing" : provider === "posthog" ? "PostHog" : provider.toUpperCase()
}

function readableError(error: unknown, provider: SyncProvider) {
  const name = provider === "bing" ? "Bing" : provider === "posthog" ? "PostHog" : "Google"
  if (!(error instanceof Error)) return `The ${name} sync failed.`
  if (provider === "posthog") return safeErrorMessage(error, "The PostHog sync failed. Check the connection and try again.")
  if (/invalid_grant/i.test(error.message)) {
    return "Google access expired or was revoked. Reconnect Google."
  }
  // The stored grant was encrypted with a different key (for example, one
  // saved before a move to new hosting), so it can't be read here.
  if (/unable to authenticate data|unsupported state|unknown format/i.test(error.message)) {
    return "Athena can't read its saved Google permission. Press Connect Google once to renew it."
  }
  return safeErrorMessage(error, `The ${name} sync failed. Check the connection and try again.`)
}
