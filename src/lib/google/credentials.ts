import "@tanstack/react-start/server-only"
import { eq, sql } from "drizzle-orm"
import { db } from "@/db"
import { googleCredentials } from "@/db/schema"
import { decryptSecret, encryptSecret } from "./crypto"
import type { GoogleTokens } from "./types"

export async function getStoredGoogleCredential(workspaceId: string) {
  const [row] = await db
    .select()
    .from(googleCredentials)
    .where(eq(googleCredentials.workspaceId, workspaceId))
  if (!row) return null

  return {
    ...row,
    tokens: decryptSecret<GoogleTokens>(row.encryptedTokens),
  }
}

export async function hasStoredGoogleCredential(workspaceId: string) {
  const [row] = await db
    .select({ workspaceId: googleCredentials.workspaceId })
    .from(googleCredentials)
    .where(eq(googleCredentials.workspaceId, workspaceId))
  return Boolean(row)
}

export async function saveStoredGoogleCredential(
  workspaceId: string,
  tokens: GoogleTokens,
  email?: string | null,
) {
  const current = await getStoredGoogleCredential(workspaceId)
  const changedAccount = Boolean(email && current?.email && email.toLowerCase() !== current.email.toLowerCase())
  if (changedAccount && !tokens.refresh_token) throw new Error("Reconnect Google and grant offline access for the selected account.")
  const merged: GoogleTokens = {
    ...(!changedAccount ? current?.tokens ?? {} : {}),
    ...tokens,
    refresh_token: tokens.refresh_token ?? (!changedAccount ? current?.tokens.refresh_token : undefined),
  }
  const scopes = (merged.scope ?? current?.scopes.join(" ") ?? "")
    .split(/\s+/)
    .filter(Boolean)

  await db
    .insert(googleCredentials)
    .values({
      workspaceId,
      email: email ?? current?.email ?? null,
      encryptedTokens: encryptSecret(merged),
      scopes,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: googleCredentials.workspaceId,
      set: {
        email: sql`excluded.email`,
        encryptedTokens: sql`excluded.encrypted_tokens`,
        scopes: sql`excluded.scopes`,
        updatedAt: sql`now()`,
      },
    })

  return merged
}
