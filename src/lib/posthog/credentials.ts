import "@tanstack/react-start/server-only"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { settings } from "@/db/schema"
import { decryptSecret, encryptSecret } from "@/lib/google/crypto"
import { isPostHogRegion, type PostHogCredentials } from "./api"

/**
 * A PostHog project belongs to one website, so its key is stored per
 * workspace, encrypted with the same key as the Google tokens. Callers check
 * workspace access first.
 */
export const postHogSettingKey = (workspaceId: string) => `posthog:${workspaceId}`

export async function getPostHogCredentials(workspaceId: string): Promise<PostHogCredentials | null> {
  const [row] = await db.select().from(settings).where(eq(settings.key, postHogSettingKey(workspaceId)))
  if (typeof row?.value !== "string") return null
  try {
    const value = decryptSecret<PostHogCredentials>(row.value)
    if (!isPostHogRegion(value.region) || !value.projectId || !value.apiKey) return null
    return value
  } catch {
    return null
  }
}

/** What the browser may see: never the key. */
export async function getPostHogSummary(workspaceId: string) {
  const credentials = await getPostHogCredentials(workspaceId)
  return credentials
    ? { connected: true as const, region: credentials.region, projectId: credentials.projectId }
    : { connected: false as const, region: null, projectId: null }
}

export type PostHogSummary = Awaited<ReturnType<typeof getPostHogSummary>>

export async function savePostHogCredentials(workspaceId: string, credentials: PostHogCredentials) {
  const key = postHogSettingKey(workspaceId)
  const value = encryptSecret(credentials)
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
}

export async function deletePostHogCredentials(workspaceId: string) {
  await db.delete(settings).where(eq(settings.key, postHogSettingKey(workspaceId)))
}
