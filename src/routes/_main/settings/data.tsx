import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { Panel } from "@/components/app/Panel"
import { DataTasks, type DataTask } from "@/components/app/DataTasks"
import { ManualMetricForm } from "@/components/app/ManualMetricForm"
import { ManualMetricHistory } from "@/components/app/ManualMetricHistory"
import { CsvImporter } from "@/components/app/CsvImporter"
import { GscZipImporter } from "@/components/app/GscZipImporter"
import { getActiveWorkspace } from "@/lib/workspace"
import { getManualMetricEntries } from "@/db/queries"
import { toISO, latestCompleteDate } from "@/lib/dates"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

const loadDataEntry = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const { workspace, all } = await getActiveWorkspace()
    if (!workspace) return null
    const task: DataTask | null = params.add === "upload" || params.add === "enter" ? params.add : null
    return {
      workspaceId: workspace.id,
      workspaces: all.map(({ id, name, domain }) => ({ id, name, domain })),
      today: toISO(latestCompleteDate()),
      task,
      manualEntries: await getManualMetricEntries(workspace.id),
    }
  })

export const Route = createFileRoute("/_main/settings/data")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadDataEntry({ data: deps }),
  head: () => pageTitle("Import and enter data"),
  pendingComponent: () => <PageSkeleton sections={["cards", "table"]} bare />,
  component: DataEntryPage,
})

/** For numbers no connection supplies: uploads, typed-in figures and quick logs. */
function DataEntryPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspaceId, workspaces, today, task, manualEntries } = data

  return (
    <DataTasks
      key={task ?? "none"}
      initial={task}
      upload={
        <div className="mt-3 grid grid-cols-1 gap-3">
          <Panel title="Search Console export">
            <GscZipImporter workspaces={workspaces} activeWorkspaceId={workspaceId} />
          </Panel>
          <Panel title="Ahrefs or Semrush CSV">
            <CsvImporter workspaceId={workspaceId} defaultDate={today} />
          </Panel>
        </div>
      }
      enter={
        <div className="mt-3 grid grid-cols-1 gap-3">
          <Panel title="Enter a number">
            <ManualMetricForm workspaceId={workspaceId} defaultDate={today} />
          </Panel>
          <Panel title="Your entries" bodyClassName="p-0">
            <ManualMetricHistory entries={manualEntries} />
          </Panel>
        </div>
      }
    />
  )
}
