import { createFileRoute } from "@tanstack/react-router"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResearchExplorerPage } from "@/components/app/ResearchExplorerPage"
import { loadResearchExplorer } from "@/components/app/research/explorerData"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

export const Route = createFileRoute("/_main/research/competitors")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResearchExplorer({ data: { page: "competitors", search: deps } }),
  head: () => pageTitle("Competitor Explorer"),
  pendingComponent: () => <PageSkeleton title="Competitor Explorer" sections={["search", "chart", "table"]} />,
  component: CompetitorExplorerPage,
})

function CompetitorExplorerPage() {
  return <ResearchExplorerPage data={Route.useLoaderData()} />
}
