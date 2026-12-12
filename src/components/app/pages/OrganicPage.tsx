import Link from "@/lib/router/link"
import { PageHeader } from "@/components/app/PageHeader"
import { Panel, EmptyState } from "@/components/app/Panel"
import { SourceBadge } from "@/components/app/SourceBadge"
import { PerformanceFilters } from "@/components/app/PerformanceFilters"
import { PerformanceChart } from "@/components/app/PerformanceChart"
import { PerformanceTable } from "@/components/app/PerformanceTable"
import { DimensionTable } from "@/components/app/DimensionTable"
import type { OrganicPageData } from "@/routes/_main/organic"
import { useBrowserCached } from "@/lib/browserCache"
import { loadOrganicTables } from "@/actions/searchDetail"

export function OrganicPage({ data }: { data: OrganicPageData }) {
  if (!data) return null
  const { workspaceId, filters, countries, view, breakdown } = data
  return (
    <>
      <PageHeader title="Organic Search" />
      <PerformanceFilters
        key={JSON.stringify(filters)}
        workspaceId={workspaceId}
        filters={filters}
        countries={countries}
        appearances={[]}
      />
      <PerformanceView view={view} workspaceId={workspaceId} params={data.params} />
      {breakdown && (
        <Panel
          className="mt-4"
          title={breakdown.title}
          bodyClassName="p-0"
        >
          {breakdown.notice && (
            <p className="px-4 pt-4 text-xs text-(--muted-2)">{breakdown.notice}</p>
          )}
          {breakdown.error ? (
            <p className="p-4 text-xs text-(--muted-2)">{breakdown.error}</p>
          ) : (
            <PerformanceTable
              rows={breakdown.rows}
              dimension={breakdown.dimension}
              compare={breakdown.compare}
              labels={breakdown.labels}
              google={breakdown.google}
              hourly={false}
              context={breakdown.context}
              comparisonLabel={breakdown.comparisonLabel}
              positionAvailable
            />
          )}
        </Panel>
      )}
    </>
  )
}

type View = NonNullable<OrganicPageData>["view"]
type Tables = NonNullable<Extract<View, { error: null }>["tables"]>
type Striking = Extract<View, { error: null }>["striking"]

function PerformanceView({
  view,
  workspaceId,
  params,
}: {
  view: View
  workspaceId: string
  params: NonNullable<OrganicPageData>["params"]
}) {
  if (view.error !== null) {
    return (
      <Panel>
        <EmptyState
          title="This view could not be loaded"
          description={view.error}
          action={
            <Link href="/settings/integrations" className="text-xs text-(--fg-3) underline">
              Manage data connections
            </Link>
          }
        />
      </Panel>
    )
  }
  const { key, ...chart } = view.chart
  const exportData = view.exportData
  return (
    <>
      <Panel
        title="Performance over time"
        description={view.description}
        actions={
          <SourceBadge
            sources={[...view.badge.sources]}
            hasOverride={view.badge.hasOverride}
          />
        }
      >
        <PerformanceChart key={key} {...chart} />
        {view.notice && (
          <p className="mt-2 text-xs text-(--muted-2)">{view.notice}</p>
        )}
        {view.preliminary && (
          <p className="mt-2 text-xs text-(--muted-2)">
            Recent data is preliminary and may change.
          </p>
        )}
        {view.unevenPeriods && (
          <p className="mt-2 text-xs text-(--muted-2)">
            Periods have different lengths. Totals are not normalized.
          </p>
        )}
        {view.missingDays && (
          <p className="mt-2 text-xs text-(--muted-2)">
            Some saved days are missing. Comparisons may be incomplete.
          </p>
        )}
      </Panel>
      {view.tables ? (
        <SearchTables tables={view.tables} striking={view.striking} tableProps={view.tableProps} engineName={view.engineName} />
      ) : (
        <LiveSearchTables workspaceId={workspaceId} params={params} tableProps={view.tableProps} engineName={view.engineName} />
      )}
      {exportData && (
        <Panel
          className="mt-4"
          title="Imported Search Console breakdowns"
          description={`${exportData.batch.dateFrom} to ${exportData.batch.dateTo}, original export period.`}
          bodyClassName="p-0"
        >
          {(
            [
              ["query", "Queries"],
              ["page", "Pages"],
              ["country", "Countries"],
              ["device", "Devices"],
              ["appearance", "Search appearance"],
            ] as const
          ).map(([dimension, title]) => (
            <details
              key={dimension}
              className="border-b border-(--line) last:border-b-0"
            >
              <summary className="cursor-pointer px-4 py-3 text-sm text-(--fg-2)">
                {title}
              </summary>
              <DimensionTable
                rows={exportData.byDimension[dimension]}
                label={title}
                showChange={false}
                linkify={dimension === "page"}
              />
            </details>
          ))}
        </Panel>
      )}
    </>
  )
}

type TableProps = Extract<View, { error: null }>["tableProps"]

/**
 * A plain view's tables, asked of Google and Bing once the chart shows and
 * kept in the browser for the day, so coming back is instant.
 */
function LiveSearchTables({ workspaceId, params, tableProps, engineName }: {
  workspaceId: string
  params: NonNullable<OrganicPageData>["params"]
  tableProps: TableProps
  engineName: string
}) {
  const key = `organic-tables:${workspaceId}:${JSON.stringify(params)}`
  const { data, error } = useBrowserCached(key, () => loadOrganicTables(workspaceId, params))
  if (data?.error || error) {
    return (
      <Panel className="mt-4">
        <EmptyState
          title="Search terms could not be loaded"
          description={data?.error ?? "Google or Bing didn't answer. Reload the page to try again."}
        />
      </Panel>
    )
  }
  if (!data) {
    return (
      <Panel className="mt-4" title="Top queries" description="Loading from Google and Bing…">
        <div className="h-40 animate-pulse rounded-md bg-(--raised)" />
      </Panel>
    )
  }
  return <SearchTables tables={data.tables} striking={data.striking} tableProps={tableProps} engineName={engineName} />
}

function SearchTables({ tables, striking, tableProps, engineName }: {
  tables: Tables
  striking: Striking
  tableProps: TableProps
  engineName: string
}) {
  return (
    <>
      <div className="mt-4 space-y-4">
        {tables.map(({ dimension, title, rows, labels }) => (
          <Panel key={dimension} title={title} bodyClassName="p-0">
            <PerformanceTable
              rows={rows}
              dimension={dimension}
              labels={labels}
              {...tableProps}
            />
          </Panel>
        ))}
      </div>
      {striking && (
        <Panel
          className="mt-4"
          title="Striking distance"
          description={`Queries ranking 8 to 20 with impressions on ${engineName}.`}
          bodyClassName="p-0"
        >
          {striking.length > 0 ? (
            <DimensionTable
              rows={striking}
              label="Query"
              showChange={false}
              limit={20}
            />
          ) : (
            <EmptyState
              title="Nothing in striking distance"
              description="No queries in this view have impressions at positions 8 to 20."
            />
          )}
        </Panel>
      )}
    </>
  )
}
