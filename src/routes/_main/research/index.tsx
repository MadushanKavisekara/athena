import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { redirect } from "@/server/request"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { researchPath, resolveLegacyResearchPage } from "@/lib/researchNavigation"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

/** Old SEO Explorer links (?kind=, ?view=) open the matching explorer page. */
const openResearch = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const page = resolveLegacyResearchPage(params)
    const query = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
      if (key === "kind" || key === "view") continue
      if (typeof value === "string") query.set(key, value)
      else if (Array.isArray(value)) value.forEach((item) => query.append(key, item))
    }
    redirect(`${researchPath(page)}${query.size ? `?${query}` : ""}`)
  })

export const Route = createFileRoute("/_main/research/")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => openResearch({ data: deps }),
  head: () => pageTitle("SEO Explorer"),
  pendingComponent: () => <PageSkeleton title="SEO Explorer" sections={["search", "table"]} />,
  component: () => null,
})
