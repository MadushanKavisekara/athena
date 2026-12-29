import { createFileRoute, redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getOpenWorkspace, getPageWorkspace } from "@/lib/workspace"
import { firstPage } from "@/lib/access"
import { resolveHiddenPages } from "@/lib/sidebarOrder"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { buildOverview } from "@/server/overview"
import { OverviewPage } from "@/components/app/pages/OverviewPage"

const loadOverview = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const { workspace, access } = await getPageWorkspace("/")
    if (!workspace) {
      // Signing in lands here. Without the Overview, open their first page instead.
      const open = (await getOpenWorkspace()).workspace
      const page = open && firstPage(access, resolveHiddenPages(open.hiddenPages))
      if (page) throw redirect({ href: page })
      return null
    }
    return buildOverview(workspace, params, { searchDetail: false, access })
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
