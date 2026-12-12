import { createFileRoute } from "@tanstack/react-router"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResearchExplorerPage } from "@/components/app/ResearchExplorerPage"
import { loadResearchExplorer } from "@/components/app/research/explorerData"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

export const Route = createFileRoute("/_main/research/keywords")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResearchExplorer({ data: { page: "keywords", search: deps } }),
  head: () => pageTitle("Keyword Explorer"),
  pendingComponent: () => <PageSkeleton title="Keyword Explorer" sections={["search", "table"]} />,
  component: KeywordExplorerPage,
})

function KeywordExplorerPage() {
  return <ResearchExplorerPage data={Route.useLoaderData()} />
}
