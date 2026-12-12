import { createFileRoute } from "@tanstack/react-router"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResearchExplorerPage } from "@/components/app/ResearchExplorerPage"
import { loadResearchExplorer } from "@/components/app/research/explorerData"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

export const Route = createFileRoute("/_main/research/serp")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResearchExplorer({ data: { page: "serp", search: deps } }),
  head: () => pageTitle("SERP Explorer"),
  pendingComponent: () => <PageSkeleton title="SERP Explorer" sections={["search", "table"]} />,
  component: SerpExplorerPage,
})

function SerpExplorerPage() {
  return <ResearchExplorerPage data={Route.useLoaderData()} />
}
