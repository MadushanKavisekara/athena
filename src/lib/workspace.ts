import { cookies } from "@/server/request"
import { perRequest } from "@/server/context"
import { getOwnWorkspaces } from "@/db/queries"
import { getSharedWorkspaces } from "@/db/members"
import type { Workspace } from "@/db/schema"
import { canOpen, OWNER_ACCESS, type Access } from "@/lib/access"
import { requireUser } from "@/lib/auth/access"
import { readPreview, type Preview } from "@/lib/auth/preview"

export const WORKSPACE_COOKIE = "active_workspace"

/** A workspace someone else shared, as the switcher lists it. */
export type SharedWorkspace = { workspace: Workspace; access: Access; sharedBy: string }

/** The owner's secrets and connection details never reach people they share with. */
function withoutPrivate(workspace: Workspace): Workspace {
  return {
    ...workspace, shareToken: null, indexNowKey: null, ownerEmail: "",
    gscProperty: null, ga4PropertyId: null, bingSiteUrl: null, rankProvider: null,
  }
}

/**
 * The workspace on screen, whoever owns it, with what this person may do in
 * it. For the frame around the pages. Pages use getPageWorkspace() and
 * Settings uses getActiveWorkspace(), which both check access.
 *
 * The active workspace lives in a cookie rather than the URL so every link
 * stays clean and shareable. The date range is the thing worth putting in
 * the URL, since that's what changes during a walkthrough.
 *
 * Cached per request: the layout and the page both ask, and only one query runs.
 */
export const getOpenWorkspace = perRequest(async (): Promise<{
  workspace: Workspace | null
  access: Access
  sharedBy: string | null
  preview: Preview | null
  /** Your own sites in use. */
  all: Workspace[]
  shared: SharedWorkspace[]
  /** Your own archived sites, listed in Settings to restore. */
  archived: Workspace[]
}> => {
  const user = await requireUser()
  // Cookies first: it marks the page as per-request before any query runs,
  // so the build never tries to prerender it against the database.
  const slug = (await cookies()).get(WORKSPACE_COOKIE)?.value
  const [everything, sharedRows, preview] = await Promise.all([getOwnWorkspaces(user.email), getSharedWorkspaces(user.email), readPreview()])
  const all = everything.filter((w) => !w.archivedAt)
  const archived = everything.filter((w) => w.archivedAt)
  const shared = sharedRows.map(({ workspace, member, ownerName }): SharedWorkspace => ({
    workspace,
    access: { role: member.level === "edit" ? "edit" : "view", pages: member.pages },
    sharedBy: ownerName ?? workspace.ownerEmail,
  }))
  const lists = { all, shared, archived }

  const mine = all.find((w) => w.slug === slug)
  const theirs = mine ? undefined : shared.find((s) => s.workspace.slug === slug) ?? (all.length ? undefined : shared[0])
  if (theirs) return { ...theirs, preview: null, ...lists }

  const workspace = mine ?? all[0] ?? null
  if (workspace && preview?.workspaceId === workspace.id) {
    return { workspace, access: { role: preview.level, pages: preview.pages }, sharedBy: user.name ?? user.email, preview, ...lists }
  }
  return { workspace, access: OWNER_ACCESS, sharedBy: null, preview: null, ...lists }
})

/**
 * The open workspace when the person owns it, for Settings and anything only
 * an owner may see. Null while a shared workspace is open.
 */
export async function getActiveWorkspace() {
  const { workspace, access, all, archived } = await getOpenWorkspace()
  return { workspace: access.role === "owner" ? workspace : null, all, archived }
}

/**
 * The open workspace for one page, or null when this person can't open that
 * page. Every page's loader starts here.
 */
export async function getPageWorkspace(page: string) {
  const { workspace, access } = await getOpenWorkspace()
  return { workspace: workspace && canOpen(access, page) ? workspace : null, access }
}

/** The open workspace as the browser may see it. */
export function publicWorkspace(workspace: Workspace, access: Access) {
  return access.role === "owner" ? workspace : withoutPrivate(workspace)
}
