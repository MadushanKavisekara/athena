import { createFileRoute } from "@tanstack/react-router"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ResearchExplorerPage } from "@/components/app/ResearchExplorerPage"
import { loadResearchExplorer } from "@/components/app/research/explorerData"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

export const Route = createFileRoute("/_main/research/ai-visibility")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadResearchExplorer({ data: { page: "ai_visibility", search: deps } }),
  head: () => pageTitle("AI Visibility"),
  pendingComponent: () => <PageSkeleton title="AI Visibility" sections={["search", "kpis", "table"]} />,
  component: AiVisibilityExplorerPage,
})

function AiVisibilityExplorerPage() {
  return <ResearchExplorerPage data={Route.useLoaderData()} />
}
