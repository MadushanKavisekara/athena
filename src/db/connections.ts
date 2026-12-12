import { and, eq, sql } from "drizzle-orm"
import { db } from "./index"
import { connections } from "./schema"

export async function setConnectionState(input: {
  workspaceId: string
  provider: "gsc" | "ga4" | "bing" | "posthog"
  status: "connected" | "configured" | "disconnected" | "error"
  config?: Record<string, unknown>
  lastError?: string | null
  lastSyncedAt?: Date | null
}) {
  const [current] = await db
    .select()
    .from(connections)
    .where(
      and(
        eq(connections.workspaceId, input.workspaceId),
        eq(connections.provider, input.provider),
      ),
    )

  await db
    .insert(connections)
    .values({
      id: current?.id ?? `conn_${crypto.randomUUID()}`,
      workspaceId: input.workspaceId,
      provider: input.provider,
      status: input.status,
      config: input.config ?? current?.config ?? {},
      lastError:
        input.lastError === undefined
          ? (current?.lastError ?? null)
          : input.lastError,
      lastSyncedAt:
        input.lastSyncedAt === undefined
          ? (current?.lastSyncedAt ?? null)
          : input.lastSyncedAt,
    })
    .onConflictDoUpdate({
      target: [connections.workspaceId, connections.provider],
      set: {
        status: sql`excluded.status`,
        config: sql`excluded.config`,
        lastError: sql`excluded.last_error`,
        lastSyncedAt: sql`excluded.last_synced_at`,
      },
    })
}
