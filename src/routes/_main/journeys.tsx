import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { JourneysPage } from "@/components/app/pages/JourneysPage"
import { pageTitle } from "@/lib/pageTitle"
import { plainSearch, searchInput } from "@/lib/router/search"
import { LIST_LIMIT, loadJourneys } from "@/lib/visitors/load"
import { visitorPage } from "@/server/visitorPage"

const loadJourneysPage = createServerFn()
  .validator(searchInput)
  .handler(({ data: params }) => visitorPage("/journeys", params, async (source, { range }) => ({ visits: await loadJourneys(source, range), limit: LIST_LIMIT })))

export type JourneysPageData = Awaited<ReturnType<typeof loadJourneysPage>>

export const Route = createFileRoute("/_main/journeys")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadJourneysPage({ data: deps }),
  head: () => pageTitle("Journeys"),
  pendingComponent: () => <PageSkeleton title="Journeys" filters sections={["cards", "cards", "table"]} />,
  component: JourneysPageRoute,
})

function JourneysPageRoute() {
  return <JourneysPage data={Route.useLoaderData()} />
}
