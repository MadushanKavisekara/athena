import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getPageWorkspace } from "@/lib/workspace"
import { resolveFilters } from "@/lib/searchParams"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { getKeywordsWithRankings } from "@/db/queries"
import { KeywordRankingsPage } from "@/components/app/pages/KeywordRankingsPage"
const loadKeywordRankings = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const filters = resolveFilters(params)
    const { workspace } = await getPageWorkspace("/keywords")
    if (!workspace) return null

    const rows = await getKeywordsWithRankings(workspace.id, filters.range)
    const tracked = rows.filter((r) => r.current != null)
    const improved = tracked.filter((r) => r.change != null && r.change < -0.1)
    const declined = tracked.filter((r) => r.change != null && r.change > 0.1)
    const topTen = tracked.filter((r) => (r.current ?? 99) <= 10)

    return {
      filters,
      workspaceId: workspace.id,
      rows,
      tracked: tracked.length,
      improved: improved.length,
      declined: declined.length,
      topTen: topTen.length,
    }
  })

export type KeywordRankingsPageData = Awaited<ReturnType<typeof loadKeywordRankings>>

export const Route = createFileRoute("/_main/keywords/rankings")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadKeywordRankings({ data: deps }),
  head: () => pageTitle("Keyword rankings"),
  pendingComponent: () => <PageSkeleton title="Keywords" filters sections={["tabs", "table"]} />,
  component: KeywordRankingsPageRoute,
})

function KeywordRankingsPageRoute() {
  return <KeywordRankingsPage data={Route.useLoaderData()} />
}
