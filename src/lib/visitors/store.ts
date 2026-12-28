import "@tanstack/react-start/server-only"
import { eq, inArray } from "drizzle-orm"
import { db } from "@/db"
import { settings } from "@/db/schema"
import { postHogSettingKey } from "@/lib/posthog/credentials"
import type { Workspace } from "@/db/schema"
import type { WebsiteSetup } from "./pages"
import { visitorSettingsSchema, type VisitorSettings } from "./types"

/** What to count on each website. Callers check workspace access first. */
export const visitorSettingKey = (workspaceId: string) => `visitors:${workspaceId}`

export async function getVisitorSettings(workspaceId: string): Promise<VisitorSettings | null> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, visitorSettingKey(workspaceId)))
  const parsed = visitorSettingsSchema.safeParse(row?.value)
  return parsed.success ? parsed.data : null
}

export async function saveVisitorSettings(workspaceId: string, value: VisitorSettings) {
  const key = visitorSettingKey(workspaceId)
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } })
}

/** Which Website pages this workspace has something to show on. */
export async function getWebsiteSetup(workspace: Pick<Workspace, "id" | "isSample">): Promise<WebsiteSetup> {
  if (workspace.isSample) return { connected: true, journeys: true, goal: "bookings" }
  const keys = [postHogSettingKey(workspace.id), visitorSettingKey(workspace.id)]
  const rows = await db.select({ key: settings.key, value: settings.value }).from(settings).where(inArray(settings.key, keys))
  const saved = visitorSettingsSchema.safeParse(rows.find((row) => row.key === keys[1])?.value)
  return {
    connected: rows.some((row) => row.key === keys[0]),
    journeys: saved.success && saved.data.action !== null,
    goal: saved.success ? (saved.data.goal?.kind ?? null) : null,
  }
}
