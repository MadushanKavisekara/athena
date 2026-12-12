import { createFileRoute } from "@tanstack/react-router"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResearchExplorerPage } from "@/components/app/ResearchExplorerPage"
import { loadResearchExplorer } from "@/components/app/research/explorerData"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

export const Route = createFileRoute("/_main/research/backlinks")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResearchExplorer({ data: { page: "backlinks", search: deps } }),
  head: () => pageTitle("Backlink Explorer"),
  pendingComponent: () => <PageSkeleton title="Backlink Explorer" sections={["search", "cards", "table"]} />,
  component: BacklinkExplorerPage,
})

function BacklinkExplorerPage() {
  return <ResearchExplorerPage data={Route.useLoaderData()} />
}
