import { createFileRoute } from "@tanstack/react-router"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResearchExplorerPage } from "@/components/app/ResearchExplorerPage"
import { loadResearchExplorer } from "@/components/app/research/explorerData"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

export const Route = createFileRoute("/_main/research/saved")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResearchExplorer({ data: { page: "saved", search: deps } }),
  head: () => pageTitle("Saved Research"),
  pendingComponent: () => <PageSkeleton title="Saved Research" sections={["table"]} />,
  component: SavedResearchPage,
})

function SavedResearchPage() {
  return <ResearchExplorerPage data={Route.useLoaderData()} />
}
