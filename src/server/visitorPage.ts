import "@tanstack/react-start/server-only"
import { requireUser } from "@/lib/auth/access"
import { POSTHOG_ERRORS } from "@/lib/posthog/api"
import { safeErrorMessage } from "@/lib/security"
import type { ResolvedFilters, SearchParams } from "@/lib/searchParams"
import { requestState } from "@/server/context"
import { getPageWorkspace } from "@/lib/workspace"
import { visitorSource, type VisitorSource } from "@/lib/visitors/load"
import { resolveVisitorFilters } from "@/lib/visitors/range"
import type { VisitorSettings } from "@/lib/visitors/types"

type Base = { filters: ResolvedFilters; settings: VisitorSettings; workspaceId: string; sample: boolean }

/**
 * What every Website page does first: check sign-in, find the active website
 * and its PostHog project. A PostHog problem becomes a message on the page.
 */
export async function visitorPage<T extends object>(
  page: string,
  params: SearchParams,
  load: (source: Exclude<VisitorSource, { state: "connect" }>, filters: ResolvedFilters) => Promise<T>,
): Promise<null | { state: "connect" } | { state: "error"; error: string } | ({ state: "ready" } & Base & T)> {
  await requireUser()
  const { workspace } = await getPageWorkspace(page)
  if (!workspace) return null
  const source = await visitorSource(workspace)
  if (source.state === "connect") return { state: "connect" }
  const filters = resolveVisitorFilters(params, source.settings.timezone)
  try {
    const data = await load(source, filters)
    return { state: "ready", filters, settings: source.settings, workspaceId: workspace.id, sample: source.state === "sample", ...data }
  } catch (error) {
    // PostHog may answer next time, so the browser shouldn't keep this.
    const state = requestState()
    if (state) state.copyable = false
    return { state: "error", error: safeErrorMessage(error, POSTHOG_ERRORS.failed) }
  }
}
