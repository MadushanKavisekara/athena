
import { safeErrorMessage } from "@/lib/security"

import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"

import { z } from "zod"
import { httpUrlSchema } from "@/lib/webUrl"
import { workspaceIdSchema } from "@/lib/inputSchemas"
import { revalidatePath } from "@/server/request"
import { eq, sql } from "drizzle-orm"
import { db } from "@/db"
import { connections, workspaces } from "@/db/schema"
import { getUserSites } from "@/lib/bing/api"
import { deleteBingApiKey, saveBingApiKey } from "@/lib/bing/credentials"
import type { ActionResult } from "./metrics"

/** Checks the key against Bing before keeping it, so a typo fails here, not at sync. */
export async function saveBingKey(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const apiKey = String(formData.get("apiKey") ?? "").trim()
  if (!apiKey || apiKey.length > 500) return { ok: false, error: "Paste a valid Bing API key, under 500 characters." }

  let sites: string[]
  try {
    sites = await getUserSites(apiKey)
  } catch (error) {
    return {
      ok: false,
      error: safeErrorMessage(error, "Bing could not verify the key. Check the key and try again."),
    }
  }

  await saveBingApiKey(apiKey)
  revalidatePath("/", "layout")
  return {
    ok: true,
    message: sites.length
      ? `Key saved. Bing lists ${sites.length} verified site${sites.length === 1 ? "" : "s"} on this account.`
      : "Key saved, but Bing lists no verified sites on this account yet.",
  }
}

export async function removeBingKey() {
  await requireUser()
  await deleteBingApiKey()
  revalidatePath("/", "layout")
}

/** One click from the list of verified sites, instead of typing the address. */
export async function chooseBingSite(formData: FormData) {
  await requireUser()
  await requireWorkspaceAccess(String(formData.get("workspaceId") ?? ""))
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const siteUrl = String(formData.get("siteUrl") ?? "").trim()
  if (!z.object({ workspaceId: workspaceIdSchema, siteUrl: httpUrlSchema }).safeParse({ workspaceId, siteUrl }).success) throw new Error("Choose a valid workspace and Bing site URL.")

  await db.update(workspaces).set({ bingSiteUrl: siteUrl }).where(eq(workspaces.id, workspaceId))
  await db
    .insert(connections)
    .values({
      id: `conn_${crypto.randomUUID()}`,
      workspaceId,
      provider: "bing",
      status: "configured",
      config: { bingSiteUrl: siteUrl },
    })
    .onConflictDoUpdate({
      target: [connections.workspaceId, connections.provider],
      set: { status: sql`excluded.status`, config: sql`excluded.config` },
    })
  revalidatePath("/", "layout")
}
