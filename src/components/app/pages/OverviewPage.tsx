import { PageHeader } from "@/components/app/PageHeader"
import { OverviewBody } from "@/components/app/OverviewBody"
import { GettingStarted } from "@/components/app/GettingStarted"
import type { OverviewPageData } from "@/routes/_main/index"

export function OverviewPage({ data }: { data: OverviewPageData }) {
  if (!data) return null
  return (
    <>
      <PageHeader title="Overview" filters={data.filters} />
      {data.setup && <GettingStarted state={data.setup} workspaceId={data.workspaceId} />}
      <OverviewBody data={data} />
    </>
  )
}
