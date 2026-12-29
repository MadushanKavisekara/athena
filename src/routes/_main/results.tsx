import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResultsPage } from "@/components/app/pages/ResultsPage"
import { pageTitle } from "@/lib/pageTitle"
import { plainSearch, searchInput } from "@/lib/router/search"
import { GOALS } from "@/lib/visitors/goals"
import { loadResults, withVisits } from "@/lib/visitors/load"
import { visitorPage } from "@/server/visitorPage"

const loadResultsPage = createServerFn()
  .validator(searchInput)
  .handler(({ data: params }) => visitorPage("/results", params, async (source, { range, compare }) => {
    const { current, previous } = await loadResults(source, range, compare)
    return {
      results: {
        current: await withVisits(source, current),
        // Only its totals are shown, so the visits are needed just to leave a country out.
        previous: (source.settings.hiddenCountry ? await withVisits(source, previous) : previous).map((b) => ({ ...b, visit: null })),
      },
    }
  }))

export type ResultsPageData = Awaited<ReturnType<typeof loadResultsPage>>

export const Route = createFileRoute("/_main/results")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResultsPage({ data: deps }),
  head: ({ loaderData }) => pageTitle(loaderData?.state === "ready" && loaderData.settings.goal ? GOALS[loaderData.settings.goal.kind].page : "Results"),
  pendingComponent: () => <PageSkeleton filters sections={["cards", "cards", "table"]} />,
  component: ResultsPageRoute,
})

function ResultsPageRoute() {
  return <ResultsPage data={Route.useLoaderData()} />
}
