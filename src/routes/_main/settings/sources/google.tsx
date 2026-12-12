import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { redirect } from "@/server/request"
import { plainSearch, searchInput } from "@/lib/router/search"

/** The property chooser moved into Settings; keep the query (workspaceId). */
const toGoogleProperties = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: search }) => {
    await requireUser()
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(search)) {
      if (typeof v === "string") params.set(k, v)
    }
    const qs = params.toString()
    redirect(qs ? `/settings/integrations/google?${qs}` : "/settings/integrations/google")
  })

export const Route = createFileRoute("/_main/settings/sources/google")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => toGoogleProperties({ data: deps }),
})
