import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getPageWorkspace } from "@/lib/workspace"
import {
  getAuditConfig,
  getAuditRun,
  getDoneKeys,
  listAuditRuns,
} from "@/db/audits"
import { auditOverview, compareAudits } from "@/lib/audit/view"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { AuditsPage } from "@/components/app/pages/AuditsPage"
function runLabel(run: { startedAt: Date; origin: string }) {
  const date = run.startedAt.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
  if (run.origin === "import") return `${date} (imported)`
  return run.origin === "scheduled" ? `${date} (weekly)` : date
}

const loadAudits = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const runParam = params.run
    const { workspace } = await getPageWorkspace("/audits")
    if (!workspace) return null

    const [runs, config, done] = await Promise.all([
      listAuditRuns(workspace.id),
      getAuditConfig(workspace),
      getDoneKeys(workspace.id),
    ])
    const running = runs.find((r) => r.status === "running")
    const finished = runs.filter((r) => r.status === "done")
    const selectedSummary =
      finished.find((r) => r.id === runParam) ?? finished[0] ?? null
    const latestFailed = runs[0]?.status === "error" ? runs[0] : null

    const previousSummary = selectedSummary
      ? finished.find((r) => r.startedAt < selectedSummary.startedAt)
      : null
    const [selected, previous] = await Promise.all([
      selectedSummary ? getAuditRun(workspace.id, selectedSummary.id) : null,
      previousSummary ? getAuditRun(workspace.id, previousSummary.id) : null,
    ])

    let report = null
    if (selected?.data) {
      const data = selected.data
      const prevData = previous?.data ?? null
      const view = auditOverview(data, done, selected.startedAt)
      const previousAvg = prevData ? auditOverview(prevData, new Map(), selected.startedAt).avg : null
      report = {
        runId: selected.id,
        origin: selected.origin,
        site: data.audit.site,
        date: data.audit.date,
        gscRange: data.audit.gscRange ?? null,
        view,
        change: prevData ? compareAudits(data, prevData) : null,
        avgDelta: previousAvg != null ? view.avg - previousAvg : null,
        previousLabel: previousSummary ? runLabel(previousSummary) : null,
      }
    }

    return {
      workspaceId: workspace.id,
      config,
      picker:
        finished.length > 1 && selectedSummary
          ? {
              active: selectedSummary.id,
              runs: finished.map((r) => ({ id: r.id, label: runLabel(r) })),
            }
          : null,
      running: running
        ? { id: running.id, stage: running.stage, progress: running.progress, site: running.site }
        : null,
      latestFailedError: latestFailed ? (latestFailed.error ?? "something went wrong") : null,
      report,
    }
  })

export type AuditsPageData = Awaited<ReturnType<typeof loadAudits>>

export const Route = createFileRoute("/_main/audits/")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadAudits({ data: deps }),
  head: () => pageTitle("Audits"),
  pendingComponent: () => <PageSkeleton title="Audits" sections={["cards", "table"]} />,
  component: AuditsPageRoute,
})


function AuditsPageRoute() {
  return <AuditsPage data={Route.useLoaderData()} />
}
