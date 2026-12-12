import "@tanstack/react-start/server-only"
import { requireUser } from "@/lib/auth/access"
import { eq } from "drizzle-orm"
import { db } from "@/db"
import { settings } from "@/db/schema"
import { decryptSecret, encryptSecret } from "@/lib/google/crypto"

/**
 * Bing issues one API key per person, not per site, so it is stored once for
 * the person's workspaces. Encrypted with the same key as the Google tokens.
 */
const bingKey = (ownerEmail: string) => `bing_api_key:${ownerEmail}`

export async function getBingApiKey(ownerEmail?: string) {
  const key = bingKey(ownerEmail ?? (await requireUser()).email)
  const [row] = await db.select().from(settings).where(eq(settings.key, key))
  if (typeof row?.value !== "string") return null
  try {
    return decryptSecret<string>(row.value)
  } catch {
    return null
  }
}

export async function saveBingApiKey(apiKey: string) {
  const key = bingKey((await requireUser()).email)
  const value = encryptSecret(apiKey)
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } })
}

export async function deleteBingApiKey() {
  const key = bingKey((await requireUser()).email)
  await db.delete(settings).where(eq(settings.key, key))
}
