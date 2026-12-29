import { EditOnly } from "@/components/app/Access"
import Link from "@/lib/router/link"
import { PageHeader } from "@/components/app/PageHeader"
import { StatCard } from "@/components/app/KpiCard"
import { KpiRow } from "@/components/app/KpiRow"
import { Panel, EmptyState } from "@/components/app/Panel"
import { KeywordTable } from "@/components/app/KeywordTable"
import { AddKeywordPositionDialog } from "@/components/app/KeywordPositionForm"
import { KeywordTabs } from "@/components/app/KeywordTabs"
import { formatters } from "@/lib/format"

import type { KeywordRankingsPageData } from "@/routes/_main/keywords/rankings"

export function KeywordRankingsPage({ data }: { data: KeywordRankingsPageData }) {
  if (!data) return null
  const { filters, workspaceId, rows, tracked, improved, declined, topTen } = data

  return (
    <>
      <PageHeader title="Keywords" filters={filters} actions={
        <EditOnly><AddKeywordPositionDialog workspaceId={workspaceId} defaultDate={filters.range.to} /></EditOnly>
      } />

      <KeywordTabs />

      <KpiRow>
        <StatCard label="Tracked" value={formatters.number(tracked)} />
        <StatCard
          label="In the top 10"
          value={formatters.number(topTen)}
          note={
            tracked
              ? `${((topTen / tracked) * 100).toFixed(0)}% of tracked`
              : undefined
          }
        />
        <StatCard label="Moved up" value={formatters.number(improved)} />
        <StatCard label="Moved down" value={formatters.number(declined)} />
      </KpiRow>

      <p className="mt-3 text-xs text-(--muted-2)">
        Positions marked GSC fill in every morning from Search Console: Google&apos;s average
        position for that exact search. Imported and hand-entered positions always take priority.
      </p>

      <Panel
        className="mt-3"
        title="Tracked keywords"
        bodyClassName="p-0"
        actions={
          <Link
            href="/settings/data?add=upload"
            className="text-xs font-medium text-blue-600 hover:underline dark:text-(--accent)"
          >
            Import positions
          </Link>
        }
      >
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No keywords tracked yet"
              description="Add keywords on the Targets tab and their positions fill in each morning from Search Console. You can also add a position by hand above, or import a CSV from Ahrefs or Semrush in Settings, Import and enter data."
            />
          </div>
        ) : (
          <KeywordTable rows={rows} />
        )}
      </Panel>
    </>
  )
}
