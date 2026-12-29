import { EditOnly } from "@/components/app/Access"
import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import Link from "@/lib/router/link"
import { PageHeader } from "@/components/app/PageHeader"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { KpiRow } from "@/components/app/KpiRow"
import { Panel, EmptyState } from "@/components/app/Panel"
import { TimeSeriesChart } from "@/components/app/TimeSeriesChart"
import { KpiCard, StatCard } from "@/components/app/KpiCard"
import { getPageWorkspace } from "@/lib/workspace"
import { resolveFilters } from "@/lib/searchParams"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { getBacklinkSeries, getAnnotations } from "@/db/queries"
import { formatters } from "@/lib/format"
import { AddBacklinkDialog, BacklinkSnapshotTable } from "@/components/app/BacklinkTracker"

const loadBacklinks = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const filters = resolveFilters(params)
    const { workspace } = await getPageWorkspace("/backlinks")
    if (!workspace) return null

    const [snapshots, annotations] = await Promise.all([
      getBacklinkSeries(workspace.id, filters.range),
      getAnnotations(workspace.id, filters.range),
    ])

    const chartData = snapshots.map((s) => ({
      date: s.date,
      referringDomains: s.referringDomains,
      totalBacklinks: s.totalBacklinks,
    }))
    const authorityData = snapshots.flatMap((s) =>
      s.domainRating === null
        ? []
        : [
            {
              date: s.date,
              domainRating: s.domainRating,
              referringDomains: s.referringDomains,
            },
          ],
    )

    const gained = snapshots.reduce((a, s) => a + s.newDomains, 0)
    const lost = snapshots.reduce((a, s) => a + s.lostDomains, 0)

    return {
      filters,
      workspaceId: workspace.id,
      snapshots,
      chartData,
      authorityData,
      net: gained - lost,
      annotations: annotations.map((a) => ({
        id: a.id,
        date: a.date,
        title: a.title,
        type: a.type,
      })),
    }
  })

export const Route = createFileRoute("/_main/backlinks")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadBacklinks({ data: deps }),
  head: () => pageTitle("Backlinks"),
  pendingComponent: () => <PageSkeleton title="Backlinks" filters sections={["cards", "chart"]} />,
  component: BacklinksPage,
})

function BacklinksPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { filters, workspaceId, snapshots, chartData, authorityData, net, annotations } = data

  const first = snapshots[0]
  const last = snapshots[snapshots.length - 1]
  const canCompare = snapshots.length > 1
  return (
    <>
      <PageHeader title="Backlinks" filters={filters} actions={
        <EditOnly><AddBacklinkDialog workspaceId={workspaceId} defaultDate={filters.range.to} /></EditOnly>
      } />

      {snapshots.length === 0 ? (
        <Panel>
          <EmptyState
            title="No backlink snapshots in this range"
            description="Add a snapshot by hand above, or import a CSV. One row per date, and weekly is plenty."
            action={
              <Link
                href="/settings/data?add=upload"
                className="text-sm font-medium text-blue-600 hover:underline dark:text-(--accent)"
              >
                Import a CSV
              </Link>
            }
          />
        </Panel>
      ) : (
        <>
          <KpiRow>
            <Stat
              label="Domain rating"
              value={last.domainRating?.toFixed(1) ?? "No data"}
              current={last.domainRating ?? undefined}
              previous={canCompare ? first.domainRating ?? undefined : undefined}
              changeMode="absolute"
            />
            <Stat
              label="Referring domains"
              value={formatters.number(last.referringDomains)}
              current={last.referringDomains}
              previous={canCompare ? first.referringDomains : undefined}
            />
            <Stat
              label="Total backlinks"
              value={formatters.compact(last.totalBacklinks)}
              current={last.totalBacklinks}
              previous={canCompare ? first.totalBacklinks : undefined}
            />
            <Stat
              label="Net domains"
              value={`${net > 0 ? "+" : ""}${formatters.number(net)}`}
            />
          </KpiRow>

          <Panel
            className="mt-4"
            title="Authority"
          >
            <TimeSeriesChart
              data={authorityData}
              series={[
                {
                  key: "domainRating",
                  label: "Domain rating",
                  color: "blue",
                  type: "line",
                },
                {
                  key: "referringDomains",
                  label: "Referring domains",
                  color: "emerald",
                  axis: "right",
                },
              ]}
              annotations={annotations}
              format="compact"
              height={280}
            />
          </Panel>

          <Panel
            className="mt-4"
            title="Total backlinks"
          >
            <TimeSeriesChart
              data={chartData}
              series={[
                {
                  key: "totalBacklinks",
                  label: "Total backlinks",
                  color: "blue",
                  type: "line",
                },
              ]}
              format="compact"
              height={240}
            />
          </Panel>

          <Panel className="mt-4" title="Snapshot history" bodyClassName="p-0">
            <BacklinkSnapshotTable snapshots={snapshots} workspaceId={workspaceId} />
          </Panel>
        </>
      )}
    </>
  )
}

function Stat({
  label,
  value,
  current,
  previous,
  changeMode = "percent",
}: {
  label: string
  value: string
  current?: number
  previous?: number
  changeMode?: "percent" | "absolute"
}) {
  // The shared number card, compared with the first snapshot in the range.
  if (current === undefined || previous === undefined) {
    return <StatCard label={label} value={value} />
  }
  return (
    <KpiCard
      label={label}
      value={value}
      current={current}
      previous={previous}
      changeMode={changeMode}
      changeFormat={changeMode === "absolute" ? (n) => n.toFixed(1) : undefined}
      format={changeMode === "absolute" ? "position" : "number"}
      comparedWith="the first snapshot in this range"
    />
  )
}
