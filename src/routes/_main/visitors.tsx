import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { VisitorsPage } from "@/components/app/pages/VisitorsPage"
import { pageTitle } from "@/lib/pageTitle"
import { plainSearch, searchInput } from "@/lib/router/search"
import { loadResults, loadDaily, loadPeople, loadSources, loadTotals, withVisits } from "@/lib/visitors/load"
import { visitorPage } from "@/server/visitorPage"

const loadVisitors = createServerFn()
  .validator(searchInput)
  .handler(({ data: params }) => visitorPage("/visitors", params, async (source, { range, compare }) => {
    const found = loadResults(source, range, compare).then(async ({ current, previous }) =>
      // Only the visit says which country a result came from.
      source.settings.hiddenCountry
        ? { current: await withVisits(source, current), previous: await withVisits(source, previous) }
        : { current, previous })
    const [totals, sources, people, results] = await Promise.all([
      loadTotals(source, range, compare), loadSources(source, range), loadPeople(source, range), found,
    ])
    return {
      totals, sources, people,
      daily: await loadDaily(source, range, compare, results.current),
      results: { current: results.current.length, previous: results.previous.length },
    }
  }))

export type VisitorsPageData = Awaited<ReturnType<typeof loadVisitors>>

export const Route = createFileRoute("/_main/visitors")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadVisitors({ data: deps }),
  head: () => pageTitle("Visitors"),
  pendingComponent: () => <PageSkeleton title="Visitors" filters sections={["cards", "chart-side", "table"]} />,
  component: VisitorsPageRoute,
})

function VisitorsPageRoute() {
  return <VisitorsPage data={Route.useLoaderData()} />
}
