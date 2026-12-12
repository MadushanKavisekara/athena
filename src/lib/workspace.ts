import { cookies } from "@/server/request"
import { perRequest } from "@/server/context"
import { getWorkspaces } from "@/db/queries"
import type { Workspace } from "@/db/schema"
import { requireUser } from "@/lib/auth/access"

export const WORKSPACE_COOKIE = "active_workspace"

/**
 * The active workspace lives in a cookie rather than the URL so every link
 * stays clean and shareable. The date range is the thing worth putting in
 * the URL, since that's what changes during a walkthrough.
 *
 * Cached per request: the layout and the page both ask, and only one query runs.
 */
export const getActiveWorkspace = perRequest(async (): Promise<{
  workspace: Workspace | null
  /** Sites in use: the switcher's list. */
  all: Workspace[]
  /** Archived sites, listed in Settings to restore. */
  archived: Workspace[]
}> => {
  await requireUser()
  // Cookies first: it marks the page as per-request before any query runs,
  // so the build never tries to prerender it against the database.
  const slug = (await cookies()).get(WORKSPACE_COOKIE)?.value
  const everything = await getWorkspaces()
  const all = everything.filter((w) => !w.archivedAt)
  const archived = everything.filter((w) => w.archivedAt)
  if (all.length === 0) return { workspace: null, all, archived }

  const workspace = all.find((w) => w.slug === slug) ?? all[0]
  return { workspace, all, archived }
})
