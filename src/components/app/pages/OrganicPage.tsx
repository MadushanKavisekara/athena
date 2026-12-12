import Link from "@/lib/router/link"
import { PageHeader } from "@/components/app/PageHeader"
import { Panel, EmptyState } from "@/components/app/Panel"
import { SourceBadge } from "@/components/app/SourceBadge"
import { PerformanceFilters } from "@/components/app/PerformanceFilters"
import { PerformanceChart } from "@/components/app/PerformanceChart"
import { PerformanceTable } from "@/components/app/PerformanceTable"
import { DimensionTable } from "@/components/app/DimensionTable"
import type { OrganicPageData } from "@/routes/_main/organic"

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
      <PerformanceView view={view} />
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

function PerformanceView({
  view,
}: {
  view: NonNullable<OrganicPageData>["view"]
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
      <div className="mt-4 space-y-4">
        {view.tables.map(({ dimension, title, rows, labels }) => (
          <Panel key={dimension} title={title} bodyClassName="p-0">
            <PerformanceTable
              rows={rows}
              dimension={dimension}
              labels={labels}
              {...view.tableProps}
            />
          </Panel>
        ))}
      </div>
      {view.striking && (
        <Panel
          className="mt-4"
          title="Striking distance"
          description={`Queries ranking 8 to 20 with impressions on ${view.engineName}.`}
          bodyClassName="p-0"
        >
          {view.striking.length > 0 ? (
            <DimensionTable
              rows={view.striking}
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
