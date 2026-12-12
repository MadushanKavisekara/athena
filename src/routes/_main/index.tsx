import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getActiveWorkspace } from "@/lib/workspace"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { buildOverview } from "@/server/overview"
import { OverviewPage } from "@/components/app/pages/OverviewPage"

const loadOverview = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const { workspace } = await getActiveWorkspace()
    if (!workspace) return null
    return buildOverview(workspace, params, { searchDetail: false })
  })

export type OverviewPageData = Awaited<ReturnType<typeof loadOverview>>

export const Route = createFileRoute("/_main/")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadOverview({ data: deps }),
  head: () => pageTitle("Overview"),
  pendingComponent: () => <PageSkeleton title="Overview" filters sections={["cards", "kpis", "chart-side"]} />,
  component: OverviewPageRoute,
})

function OverviewPageRoute() {
  return <OverviewPage data={Route.useLoaderData()} />
}
