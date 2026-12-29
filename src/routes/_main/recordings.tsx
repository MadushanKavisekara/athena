import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { RecordingsPage } from "@/components/app/pages/RecordingsPage"
import { pageTitle } from "@/lib/pageTitle"
import { plainSearch, searchInput } from "@/lib/router/search"
import { LIST_LIMIT, loadRecordings } from "@/lib/visitors/load"
import { visitorPage } from "@/server/visitorPage"

const loadRecordingsPage = createServerFn()
  .validator(searchInput)
  .handler(({ data: params }) => visitorPage("/recordings", params, async (source, { range }) => ({ recordings: await loadRecordings(source, range), limit: LIST_LIMIT })))

export type RecordingsPageData = Awaited<ReturnType<typeof loadRecordingsPage>>

export const Route = createFileRoute("/_main/recordings")({
  validateSearch: plainSearch,
  // Which recording is open lives in the address, but doesn't change the list.
  loaderDeps: ({ search }) => ({ range: search.range, compare: search.compare }),
  loader: ({ deps }) => loadRecordingsPage({ data: deps }),
  head: () => pageTitle("Recordings"),
  pendingComponent: () => <PageSkeleton title="Recordings" filters sections={["chart-side"]} />,
  component: RecordingsPageRoute,
})

function RecordingsPageRoute() {
  return <RecordingsPage data={Route.useLoaderData()} />
}
