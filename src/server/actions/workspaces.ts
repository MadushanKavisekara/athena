
import { requireUser, requireWorkspaceAccess } from "@/lib/auth/access"

import { revalidatePath } from "@/server/request"
import { cookies } from "@/server/request"
import { eq, sql } from "drizzle-orm"
import { z } from "zod"
import { sourceFieldsSchema } from "@/lib/inputSchemas"
import { db } from "@/db"
import {
  workspaces,
  connections,
  keywords,
} from "@/db/schema"
import { SOURCE_BY_ID } from "@/lib/dataSources"
import { LANGUAGES, MARKETS } from "@/lib/dataforseo/types"
import { WORKSPACE_COOKIE } from "@/lib/workspace"
import { purgeWorkspace } from "@/db/deleteData"
import { hasStoredGoogleCredential } from "@/lib/google/credentials"
import type { ActionResult } from "./metrics"

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40)

/* ------------------------------------------------------------------ */
/* Basics                                                              */
/* ------------------------------------------------------------------ */

const basicsSchema = z.object({
  name: z.string().trim().min(1, "Give the workspace a name").max(60),
  domain: z
    .string()
    .min(1, "A domain is required")
    .max(120)
    // Paste-tolerant: people copy "https://example.com/" out of the address bar.
    .transform((d) =>
      d
        .trim()
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "")
        .toLowerCase(),
    ).refine((domain) => {
      try {
        const url = new URL(`https://${domain}`)
        return url.hostname.includes(".") && !url.username && !url.password && !url.port && url.pathname === "/" && !url.search && !url.hash
      } catch { return false }
    }, "Use a website hostname, such as example.com"),
})

/** The country and language research starts in, from the lists we support. */
const marketSchema = z.object({
  marketLocationCode: z.coerce
    .number()
    .refine((code) => MARKETS.some((m) => m.code === code), "Pick a country from the list")
    .optional(),
  marketLanguageCode: z
    .string()
    .refine((code) => LANGUAGES.some((l) => l.code === code), "Pick a language from the list")
    .optional(),
})

export type CreateResult =
  | { ok: true; workspaceId: string; slug: string }
  | { ok: false; error: string }

function uniqueSlug(name: string) {
  // A random suffix permits the same name across users and concurrent creations.
  return `${slugify(name) || "workspace"}-${crypto.randomUUID().slice(0, 8)}`
}

export type NewWorkspaceInput = {
  name: string
  domain: string
  gscProperty?: string
  ga4PropertyId?: string
  rankProvider?: string
}

/**
 * Creates the workspace and its connection rows in one go.
 *
 * Setup runs in a dialog, and a dialog that is cancelled should leave nothing
 * behind. Writing a partial workspace on the first step would have meant an
 * abandoned dialog quietly littering the switcher.
 */
export async function createWorkspace(
  input: NewWorkspaceInput,
): Promise<CreateResult> {
  const user = await requireUser()
  const parsed = basicsSchema.extend(sourceFieldsSchema.shape).safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }

  const id = `ws_${crypto.randomUUID()}`
  const slug = uniqueSlug(parsed.data.name)

  const sources = {
    gscProperty: parsed.data.gscProperty?.trim() || null,
    ga4PropertyId: parsed.data.ga4PropertyId?.trim() || null,
    rankProvider: parsed.data.rankProvider?.trim() || null,
  }

  const rows = [
    { provider: "gsc", value: sources.gscProperty, key: "gscProperty" },
    { provider: "ga4", value: sources.ga4PropertyId, key: "ga4PropertyId" },
    { provider: "rank", value: sources.rankProvider, key: "rankProvider" },
  ].map((r) => ({
    id: `conn_${crypto.randomUUID()}`,
    workspaceId: id,
    provider: r.provider,
    status: r.value ? "configured" : "skipped",
    config: r.value ? { [r.key]: r.value } : {},
  }))
  await db.transaction(async (tx) => {
    await tx.insert(workspaces).values({
      id,
      ownerEmail: user.email,
      slug,
      ...parsed.data,
      ...sources,
      // Setup ran to the end, whatever the person chose to skip along the way.
      onboardingCompletedAt: new Date(),
    })
    await tx.insert(connections).values(rows)
  })

  const store = await cookies()
  store.set(WORKSPACE_COOKIE, slug, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })

  revalidatePath("/", "layout")
  return { ok: true, workspaceId: id, slug }
}

/** Rename / re-domain an existing workspace. Data sources live elsewhere. */
export async function updateWorkspaceBasics(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const id = String(formData.get("id") ?? "")
  if (!id) return { ok: false, error: "Missing workspace." }
  await requireWorkspaceAccess(id)

  const parsed = basicsSchema.extend(marketSchema.shape).safeParse({
    name: formData.get("name"),
    domain: formData.get("domain"),
    marketLocationCode: formData.get("marketLocationCode") ?? undefined,
    marketLanguageCode: formData.get("marketLanguageCode") ?? undefined,
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" }
  }

  await db.update(workspaces).set(parsed.data).where(eq(workspaces.id, id))
  revalidatePath("/", "layout")
  return { ok: true, message: "Workspace saved." }
}

/* ------------------------------------------------------------------ */
/* Data sources                                                        */
/* ------------------------------------------------------------------ */

/** Only these workspace columns are writable through a data-source step. */
const SOURCE_COLUMNS = {
  gscProperty: workspaces.gscProperty,
  ga4PropertyId: workspaces.ga4PropertyId,
  rankProvider: workspaces.rankProvider,
  bingSiteUrl: workspaces.bingSiteUrl,
} as const

async function setConnectionStatus(
  workspaceId: string,
  provider: string,
  status: "connected" | "configured" | "skipped" | "disconnected",
  config?: Record<string, unknown>,
) {
  await db
    .insert(connections)
    .values({
      id: `conn_${crypto.randomUUID()}`,
      workspaceId,
      provider,
      status,
      config: config ?? {},
    })
    .onConflictDoUpdate({
      target: [connections.workspaceId, connections.provider],
      set: { status: sql`excluded.status`, config: sql`excluded.config` },
    })
}

export async function saveDataSource(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  await requireUser()
  const workspaceId = String(formData.get("workspaceId") ?? "")
  const sourceId = String(formData.get("sourceId") ?? "")
  const source = SOURCE_BY_ID[sourceId]

  if (!workspaceId || !source || source.credentialMarker) return { ok: false, error: "Use this provider's connection form." }

  const workspace = await requireWorkspaceAccess(workspaceId)
  if (!workspace) return { ok: false, error: "Workspace not found." }

  const updates: Record<string, string | null> = {}
  let anyValue = false

  for (const field of source.fields) {
    if (!(field.key in SOURCE_COLUMNS)) continue
    const raw = String(formData.get(field.key) ?? "").trim()
    updates[field.key] = raw || null
    if (raw) anyValue = true
  }

  const parsedFields = sourceFieldsSchema.safeParse(Object.fromEntries(Object.entries(updates).map(([key, value]) => [key, value ?? ""])))
  if (!parsedFields.success) return { ok: false, error: parsedFields.error.issues[0]?.message ?? "Check the source fields." }

  if (Object.keys(updates).length > 0) {
    await db.update(workspaces).set(updates).where(eq(workspaces.id, workspaceId))
  }

  const configured = anyValue
  const googleAuthorized =
    configured && (sourceId === "gsc" || sourceId === "ga4")
      ? await hasStoredGoogleCredential(workspaceId)
      : false
  await setConnectionStatus(
    workspaceId,
    sourceId,
    configured
      ? googleAuthorized
        ? "connected"
        : "configured"
      : "disconnected",
    updates,
  )

  revalidatePath("/", "layout")
  return {
    ok: true,
    message: configured
      ? `${source.name} saved.`
      : `${source.name} cleared.`,
  }
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

/** Removes the workspace and everything scoped to it (see purgeWorkspace). */
export async function deleteWorkspace(
  workspaceId: string,
): Promise<ActionResult> {
  const user = await requireUser()
  await requireWorkspaceAccess(workspaceId)
  const all = await db.select().from(workspaces).where(eq(workspaces.ownerEmail, user.email))
  const target = all.find((w) => w.id === workspaceId)
  if (!target) return { ok: false, error: "Workspace not found." }

  const keywordIds = await db
    .select({ id: keywords.id })
    .from(keywords)
    .where(eq(keywords.workspaceId, workspaceId))

  await db.transaction((tx) => purgeWorkspace(tx, workspaceId))

  const store = await cookies()
  if (store.get(WORKSPACE_COOKIE)?.value === target.slug) {
    const next = all.find((w) => w.id !== workspaceId)
    if (next) store.set(WORKSPACE_COOKIE, next.slug, { path: "/", sameSite: "lax" })
    else store.delete(WORKSPACE_COOKIE)
  }

  revalidatePath("/", "layout")
  return {
    ok: true,
    message: `Deleted "${target.name}" and ${keywordIds.length} tracked keywords.`,
  }
}

/* ------------------------------------------------------------------ */
/* Share link                                                          */
/* ------------------------------------------------------------------ */

/**
 * Turns the read-only share link on, or replaces it with a new one (the old
 * address stops working at once). The token is 32 random bytes, so it can't
 * be guessed.
 */
export async function createShareLink(workspaceId: string): Promise<ActionResult & { token?: string }> {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  await db.update(workspaces).set({ shareToken: token }).where(eq(workspaces.id, workspaceId))
  revalidatePath("/settings/integrations")
  return { ok: true, message: "Share link ready.", token }
}

/** Turns the share link off. Anyone holding the old address sees "link turned off". */
export async function turnOffShareLink(workspaceId: string): Promise<ActionResult> {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  await db.update(workspaces).set({ shareToken: null }).where(eq(workspaces.id, workspaceId))
  revalidatePath("/settings/integrations")
  return { ok: true, message: "Share link turned off." }
}

/* ------------------------------------------------------------------ */
/* Archive                                                             */
/* ------------------------------------------------------------------ */

/**
 * Archives a site: it leaves the switcher and the morning jobs skip it, but
 * every number stays. The last site in use can't be archived.
 */
export async function archiveWorkspace(workspaceId: string): Promise<ActionResult> {
  const user = await requireUser()
  await requireWorkspaceAccess(workspaceId)
  const all = await db.select().from(workspaces).where(eq(workspaces.ownerEmail, user.email))
  const target = all.find((w) => w.id === workspaceId)
  if (!target) return { ok: false, error: "Website not found." }
  const others = all.filter((w) => w.id !== workspaceId && !w.archivedAt)
  if (others.length === 0) return { ok: false, error: "Add another website before archiving your only one." }

  await db.update(workspaces).set({ archivedAt: new Date() }).where(eq(workspaces.id, workspaceId))
  const store = await cookies()
  if (store.get(WORKSPACE_COOKIE)?.value === target.slug) {
    store.set(WORKSPACE_COOKIE, others[0].slug, { path: "/", sameSite: "lax" })
  }
  revalidatePath("/", "layout")
  return { ok: true, message: `Archived "${target.name}". Restore it any time from Settings.` }
}

/** Brings an archived site back into the switcher and the morning jobs. */
export async function restoreWorkspace(workspaceId: string): Promise<ActionResult> {
  await requireUser()
  await requireWorkspaceAccess(workspaceId)
  await db.update(workspaces).set({ archivedAt: null }).where(eq(workspaces.id, workspaceId))
  revalidatePath("/", "layout")
  return { ok: true, message: "Website restored." }
}
