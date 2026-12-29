import { EditOnly } from "@/components/app/Access"
import { PageHeader } from "@/components/app/PageHeader"
import { KpiRow } from "@/components/app/KpiRow"
import { StatCard } from "@/components/app/KpiCard"
import { Panel, EmptyState } from "@/components/app/Panel"
import { KeywordTabs } from "@/components/app/KeywordTabs"
import {
  AddTargetKeywordsDialog,
  TargetKeywordTable,
} from "@/components/app/TargetKeywords"
import { ImportDialog } from "@/components/app/TableImport"
import { CustomFieldsProvider } from "@/components/app/CustomFields"
import { formatters } from "@/lib/format"
import { AiOverviewCheckButton } from "@/components/app/AiOverviewCheck"
import type { KeywordTargetsPageData } from "@/routes/_main/keywords/index"

export function KeywordTargetsPage({ data }: { data: KeywordTargetsPageData }) {
  if (!data) return null
  const { workspaceId, rows, customFields, memory, clusters, noBlog, inProgress, published, overview } = data

  return (
    <CustomFieldsProvider fields={customFields}>
      <PageHeader
        title="Keywords"
        actions={
          <EditOnly>
            <ImportDialog
              entity="keyword"
              workspaceId={workspaceId}
              customFields={customFields}
              memory={memory}
            />
            {overview.priceEach !== null && (
              <AiOverviewCheckButton workspaceId={workspaceId} keywordIds={rows.map((r) => r.id)} priceEach={overview.priceEach} />
            )}
            <AddTargetKeywordsDialog workspaceId={workspaceId} clusters={clusters} />
          </EditOnly>
        }
      />

      <KeywordTabs />

      <KpiRow columns={5}>
        <StatCard label="Target keywords" value={formatters.number(rows.length)} />
        <StatCard
          label="No blog yet"
          value={formatters.number(noBlog)}
          note={noBlog ? "Ready to start" : undefined}
        />
        <StatCard label="In progress" value={formatters.number(inProgress)} />
        <StatCard label="Published" value={formatters.number(published)} />
        <StatCard
          label="Cited in AI Overviews"
          value={overview.checked ? `${overview.cited} of ${overview.shown}` : "-"}
          note={overview.checked
            ? `${overview.shown} of ${overview.checked} searches show one`
            : overview.priceEach !== null ? "Not checked yet" : "Connect DataForSEO to check"}
        />
      </KpiRow>

      <Panel className="mt-4" bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No target keywords yet"
              description="Add the keywords you want to rank for, or import a spreadsheet. Each one can become a blog on the writing board."
            />
          </div>
        ) : (
          <TargetKeywordTable rows={rows} workspaceId={workspaceId} clusters={clusters} />
        )}
      </Panel>
    </CustomFieldsProvider>
  )
}
