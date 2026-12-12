import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { redirect } from "@/server/request"
import { plainSearch, searchInput } from "@/lib/router/search"

/**
 * The Data page moved into Settings. Old links and notifications still land
 * in the right place: uploads and typed-in numbers on Import and enter data,
 * everything else on Integrations.
 */
const toSettings = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: search }) => {
    await requireUser()
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(search)) if (typeof v === "string") params.set(k, v)
    const qs = params.toString()
    const path = search.add === "upload" || search.add === "enter" ? "/settings/data" : "/settings/integrations"
    redirect(qs ? `${path}?${qs}` : path)
  })

export const Route = createFileRoute("/_main/data/")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => toSettings({ data: deps }),
})
