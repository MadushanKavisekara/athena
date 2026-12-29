import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { getPageWorkspace } from "@/lib/workspace"
import { getResearchHistory, getResearchRun, getSeoSummary } from "@/db/seoResearch"
import { LANGUAGES, MARKETS, money, researchInputSchema, type ResearchInput } from "@/lib/dataforseo/types"
import { researchPath, type ResearchPageId } from "@/lib/researchNavigation"
import type { SearchParams } from "@/lib/searchParams"

const dateTime = (date: Date, withTime: boolean) => date.toLocaleString("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
}) + (withTime ? " UTC" : "")

function describe(input: ResearchInput, collected: Date, costMicros: number | null, reservedMicros: number) {
  const parts = [dateTime(collected, input.kind === "serp")]
  if (input.kind === "backlinks") parts.push("Global index", input.mode === "one_per_domain" ? "One link per site" : "Every link")
  else {
    parts.push(MARKETS.find((m) => m.code === input.locationCode)?.name ?? String(input.locationCode))
    if (input.languageCode !== "en") parts.push(LANGUAGES.find((l) => l.code === input.languageCode)?.name ?? input.languageCode)
    if (input.kind === "serp") parts.push(input.device === "mobile" ? "Mobile" : "Desktop")
  }
  parts.push(costMicros === null ? `${money(reservedMicros)} held` : money(costMicros))
  return parts.join(" · ")
}

/**
 * Everything one SEO Explorer page shows: the account badge, the search bar,
 * and the selected collection (or the saved list on the Saved Research page).
 */
export const loadResearchExplorer = createServerFn()
  .validator((input: { page: ResearchPageId; search: SearchParams }) => input)
  .handler(async ({ data: { page, search: params } }) => {
    await requireUser()
    const { workspace, access } = await getPageWorkspace(researchPath(page))
    if (!workspace) return null
    const scope = { workspaceId: workspace.id, ownerEmail: workspace.ownerEmail }
    const [account, history] = await Promise.all([getSeoSummary(scope), getResearchHistory(scope)])
    // The account belongs to the owner: people who edit see what is left to
    // spend, people who only view see neither the login nor the money.
    const summary = access.role === "owner" ? account
      : access.role === "edit" ? { ...account, login: null }
      : { ...account, login: null, balance: null, usedMicros: 0 }

    if (page === "saved") {
      return {
        page,
        summary,
        runs: history.map((run) => ({ ...run, createdAt: run.createdAt.toISOString() })),
      } as const
    }

    const kind = page
    const requestedId = typeof params.run === "string" ? params.run : null
    const toolHistory = history.filter((run) => run.input.kind === kind)
    // Explore links prepare a new target without showing an unrelated collection.
    const selectedId = requestedId ?? (typeof params.target === "string" ? null : toolHistory.find((run) => run.status === "complete")?.id ?? toolHistory[0]?.id)
    const selected = selectedId ? await getResearchRun(scope, selectedId) : null
    const showSelected = selected && selected.input.kind === kind ? selected : null
    const fallback: ResearchInput = { kind, target: kind === "serp" ? "" : workspace.domain, locationCode: workspace.marketLocationCode, languageCode: workspace.marketLanguageCode as ResearchInput["languageCode"], device: "desktop", limit: kind === "serp" ? 10 : 100, mode: kind === "backlinks" ? "one_per_domain" : undefined }
    const previous = showSelected?.input ?? fallback
    const parsed = researchInputSchema.safeParse({
      kind, target: params.target ?? previous.target,
      // The next search starts in the website's market (Settings), unless
      // the address asks for another; a past result keeps its own in its title.
      locationCode: params.locationCode ?? workspace.marketLocationCode,
      languageCode: params.languageCode ?? workspace.marketLanguageCode,
      device: params.device ?? previous.device, limit: previous.limit, mode: previous.mode,
    })
    const initial: ResearchInput = parsed.success ? parsed.data : { ...fallback, target: typeof params.target === "string" ? params.target : fallback.target }
    const seen = new Set<string>()
    const recent = toolHistory.filter((run) => run.status === "complete").filter((run) => {
      const key = run.savedName ?? run.input.target
      return seen.has(key) ? false : (seen.add(key), true)
    }).slice(0, 6).map((run) => ({ id: run.id, label: run.savedName ?? run.input.target, active: run.id === showSelected?.id }))

    let report = null
    if (showSelected?.result) {
      // Older backlink collections listed every link, so a refresh keeps that.
      const input: ResearchInput = showSelected.input.kind === "backlinks" && !showSelected.input.mode ? { ...showSelected.input, mode: "as_is" } : showSelected.input
      const collected = showSelected.startedAt ?? showSelected.createdAt
      report = {
        run: { id: showSelected.id, input, result: showSelected.result, savedView: showSelected.savedView, savedName: showSelected.savedName },
        meta: describe(input, collected, showSelected.costMicros, showSelected.reservedMicros),
        collectedAt: collected.toISOString(),
      }
    }

    return {
      page: kind,
      summary,
      workspaceId: workspace.id,
      domain: workspace.domain,
      initial,
      recent,
      requestedMissing: Boolean(requestedId && !selected),
      // A collection from another tool, linked to where it belongs.
      elsewhere: selected && !showSelected ? { id: selected.id, kind: selected.input.kind } : null,
      selected: showSelected
        ? {
            id: showSelected.id,
            status: showSelected.status,
            error: showSelected.error,
            reference: showSelected.providerTaskId ?? showSelected.id,
          }
        : null,
      report,
    } as const
  })

export type ResearchExplorerData = NonNullable<Awaited<ReturnType<typeof loadResearchExplorer>>>
