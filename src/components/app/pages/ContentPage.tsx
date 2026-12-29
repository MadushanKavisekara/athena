import * as React from "react"
import { EditOnly } from "@/components/app/Access"
import { PageHeader } from "@/components/app/PageHeader"
import { Panel } from "@/components/app/Panel"
import { StatCard } from "@/components/app/KpiCard"
import { KpiRow } from "@/components/app/KpiRow"
import { SegmentedLinks } from "@/components/app/Segmented"
import {
  AddContentItemDialog,
  ContentTable,
} from "@/components/app/ContentTracker"
import { ContentBoard } from "@/components/app/ContentBoard"
import { ContentItemPanel } from "@/components/app/ContentItemPanel"
import { formatters } from "@/lib/format"
import { ImportDialog } from "@/components/app/TableImport"
import { CustomFieldsProvider } from "@/components/app/CustomFields"
import type { ContentPageData } from "@/routes/_main/content"

export function ContentPage({ data }: { data: ContentPageData }) {
  // Held here so a blog stays open when switching between board and list.
  const [openId, setOpenId] = React.useState<string | null>(null)
  if (!data) return null
  const {
    isList, workspaceId, items, statusCounts, keywordOptions, customFields, memory, defaultDate, inProgress, blocked,
  } = data

  return (
    <CustomFieldsProvider fields={customFields}>
      <PageHeader
        title="Content"
        actions={
          <>
            <SegmentedLinks
              label="Content view"
              active={isList ? "list" : "board"}
              options={[
                { id: "board", label: "Board", href: "/content" },
                { id: "list", label: "List", href: "/content?view=list" },
              ]}
            />
            <EditOnly>
            <ImportDialog
              entity="content"
              workspaceId={workspaceId}
              customFields={customFields}
              memory={memory}
            />
            <AddContentItemDialog
              workspaceId={workspaceId}
              defaultDate={defaultDate}
              keywordOptions={keywordOptions}
            />
            </EditOnly>
          </>
        }
      />

      <KpiRow>
        <StatCard label="Planned" value={formatters.number(statusCounts.planned)} />
        <StatCard label="In progress" value={formatters.number(inProgress)} />
        <StatCard label="Blocked" value={formatters.number(blocked)} />
        <StatCard label="Published" value={formatters.number(statusCounts.published)} />
      </KpiRow>

      <div className="mt-4">
        {isList ? (
          <Panel bodyClassName="p-0">
            <ContentTable
              items={items}
              workspaceId={workspaceId}
              openId={openId}
              onOpen={setOpenId}
            />
          </Panel>
        ) : (
          <ContentBoard
            items={items}
            workspaceId={workspaceId}
            defaultDate={defaultDate}
            openId={openId}
            onOpen={setOpenId}
          />
        )}
      </div>

      <ContentItemPanel
        items={items}
        openId={openId}
        onOpenChange={setOpenId}
        workspaceId={workspaceId}
        keywordOptions={keywordOptions}
      />
    </CustomFieldsProvider>
  )
}
