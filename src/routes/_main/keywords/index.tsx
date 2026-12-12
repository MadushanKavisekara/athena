import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getActiveWorkspace } from "@/lib/workspace"
import { getTargetKeywords } from "@/db/targets"
import { getColumnMemory, getCustomFields } from "@/db/tableImport"
import { pageTitle } from "@/lib/pageTitle"
import { KeywordTargetsPage } from "@/components/app/pages/KeywordTargetsPage"
import { getSeoSummary } from "@/db/seoResearch"
import { currentUser } from "@/lib/auth/users"
import { estimateCost } from "@/lib/dataforseo/types"

const loadKeywordTargets = createServerFn().handler(async () => {
  await requireUser()
  const { workspace } = await getActiveWorkspace()
  if (!workspace) return null

  const user = await currentUser()
  const [rows, customFields, memory, research] = await Promise.all([
    getTargetKeywords(workspace.id),
    getCustomFields(workspace.id, "keyword"),
    getColumnMemory(workspace.id, "keyword"),
    user ? getSeoSummary({ workspaceId: workspace.id, ownerEmail: user.email }) : null,
  ])
  const clusters = [...new Set(rows.map((r) => r.cluster).filter(Boolean))] as string[]
  const noBlog = rows.filter((r) => !r.content).length
  const inProgress = rows.filter(
    (r) => r.content && r.content.status !== "published",
  ).length
  const published = rows.filter((r) => r.content?.status === "published").length

  return {
    workspaceId: workspace.id,
    rows,
    customFields,
    memory,
    clusters,
    noBlog,
    inProgress,
    published,
    overview: {
      checked: rows.filter((r) => r.aiOverviewCheckedAt).length,
      shown: rows.filter((r) => r.aiOverview === "cited" || r.aiOverview === "not_cited").length,
      cited: rows.filter((r) => r.aiOverview === "cited").length,
      priceEach: research?.connected ? estimateCost(research.prices.ai_overviews, 1) : null,
    },
  }
})

export type KeywordTargetsPageData = Awaited<ReturnType<typeof loadKeywordTargets>>

export const Route = createFileRoute("/_main/keywords/")({
  loader: () => loadKeywordTargets(),
  head: () => pageTitle("Keywords"),
  pendingComponent: () => <PageSkeleton title="Keywords" sections={["tabs", "kpis", "table"]} />,
  component: KeywordTargetsPageRoute,
})

function KeywordTargetsPageRoute() {
  return <KeywordTargetsPage data={Route.useLoaderData()} />
}
