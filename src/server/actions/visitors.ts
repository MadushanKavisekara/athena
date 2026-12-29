import countries from "i18n-iso-countries/index"
import english from "i18n-iso-countries/langs/en.json"
import { requirePageAccess, requireUser, requireWorkspaceAccess } from "@/lib/auth/access"
import { safeErrorMessage } from "@/lib/security"
import { POSTHOG_ERRORS, runHogQL } from "@/lib/posthog/api"
import { getPostHogCredentials } from "@/lib/posthog/credentials"
import { eventNamesQuery, eventPropertiesQuery } from "@/lib/visitors/queries"
import { loadReplay } from "@/lib/visitors/replay"
import { forgetVisitors } from "@/lib/visitors/load"
import { getVisitorSettings, saveVisitorSettings } from "@/lib/visitors/store"
import { DEFAULT_VISITOR_SETTINGS, visitorSettingsSchema, type VisitorSettings } from "@/lib/visitors/types"
import { revalidatePath } from "@/server/request"
import type { ActionResult } from "./metrics"

/** One recording as rrweb events, kept as text so a long one stays quick to send. */
export async function loadRecording(workspaceId: string, sessionId: string): Promise<{ ok: true; events: string } | { ok: false; error: string }> {
  await requireUser()
  await requirePageAccess(workspaceId, "/recordings")
  if (!/^[\w-]{8,64}$/.test(sessionId)) return { ok: false, error: "That recording doesn't exist." }
  const credentials = await getPostHogCredentials(workspaceId)
  if (!credentials) return { ok: false, error: "Connect PostHog in Settings, Integrations first." }
  try {
    return { ok: true, events: JSON.stringify(await loadReplay(credentials, sessionId)) }
  } catch (error) {
    return { ok: false, error: safeErrorMessage(error, POSTHOG_ERRORS.failed) }
  }
}

countries.registerLocale(english)

export type EventChoice = { name: string; times: number; properties: string[] }
export type VisitorSetup = {
  settings: VisitorSettings
  /** False until someone saves, so the form can fill in its best guess. */
  saved: boolean
  domain: string
  events: EventChoice[]
  countries: { code: string; name: string }[]
}

/** What the website sends to PostHog, to fill the setup form's menus. */
export async function loadVisitorSetup(workspaceId: string): Promise<({ ok: true } & VisitorSetup) | { ok: false; error: string }> {
  await requireUser()
  const workspace = await requireWorkspaceAccess(workspaceId)
  const credentials = await getPostHogCredentials(workspaceId)
  if (!credentials) return { ok: false, error: "Connect PostHog in Settings, Integrations first." }
  try {
    const [saved, names, recent] = await Promise.all([
      getVisitorSettings(workspaceId),
      runHogQL(credentials, eventNamesQuery, "athena_event_names"),
      runHogQL(credentials, eventPropertiesQuery, "athena_event_properties"),
    ])
    const keys = new Map<string, Set<string>>()
    for (const row of recent) {
      const known = keys.get(String(row.event)) ?? new Set<string>()
      try {
        const properties = typeof row.properties === "string" ? JSON.parse(row.properties) : row.properties
        // PostHog's own properties start with $ and never describe a result.
        for (const key of Object.keys(properties ?? {})) if (/^[A-Za-z_]\w*$/.test(key)) known.add(key)
      } catch { /* An event that doesn't parse has nothing to offer. */ }
      keys.set(String(row.event), known)
    }
    return {
      ok: true, settings: saved ?? DEFAULT_VISITOR_SETTINGS, saved: saved !== null, domain: workspace.domain,
      countries: Object.entries(countries.getNames("en", { select: "official" })).map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name)),
      events: names.filter((row) => row.event !== "$pageview").map((row) => ({
        name: String(row.event), times: Number(row.times) || 0, properties: [...(keys.get(String(row.event)) ?? [])].sort(),
      })),
    }
  } catch (error) {
    return { ok: false, error: safeErrorMessage(error, POSTHOG_ERRORS.failed) }
  }
}

export async function saveVisitorSetup(workspaceId: string, input: VisitorSettings): Promise<ActionResult> {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  const parsed = visitorSettingsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form and try again." }
  await saveVisitorSettings(workspaceId, parsed.data)
  forgetVisitors(workspaceId)
  revalidatePath("/", "layout")
  return { ok: true, message: "Saved. The menu now shows the pages this website uses." }
}
