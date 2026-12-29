import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { getPageWorkspace } from "@/lib/workspace"
import { toISO } from "@/lib/dates"
import { getContentItems, getContentStatusCounts } from "@/db/outcomes"
import { getTargetKeywordNames } from "@/db/targets"
import { getColumnMemory, getCustomFields } from "@/db/tableImport"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { ContentPage } from "@/components/app/pages/ContentPage"

const loadContent = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const isList = params.view === "list"
    const { workspace } = await getPageWorkspace("/content")
    if (!workspace) return null

    const [items, statusCounts, keywordOptions, customFields, memory] = await Promise.all([
      getContentItems(workspace.id),
      getContentStatusCounts(workspace.id),
      getTargetKeywordNames(workspace.id),
      getCustomFields(workspace.id, "content"),
      getColumnMemory(workspace.id, "content"),
    ])
    const defaultDate = toISO(new Date())
    const inProgress =
      statusCounts.research + statusCounts.writing + statusCounts.review
    const blocked = items.filter((i) => i.blocked && i.status !== "published").length

    return {
      isList,
      workspaceId: workspace.id,
      items,
      statusCounts,
      keywordOptions,
      customFields,
      memory,
      defaultDate,
      inProgress,
      blocked,
    }
  })

export type ContentPageData = Awaited<ReturnType<typeof loadContent>>

export const Route = createFileRoute("/_main/content")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadContent({ data: deps }),
  head: () => pageTitle("Content"),
  pendingComponent: () => <PageSkeleton title="Content" sections={["kpis", "board"]} />,
  component: ContentPageRoute,
})

function ContentPageRoute() {
  return <ContentPage data={Route.useLoaderData()} />
}
