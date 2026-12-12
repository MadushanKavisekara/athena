import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { safeErrorMessage } from "@/lib/security"
import { requireUser } from "@/lib/auth/access"
import Link from "@/lib/router/link"
import { Button } from "@/components/Button"
import { Label } from "@/components/Label"
import { SelectNative } from "@/components/SelectNative"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { Panel } from "@/components/app/Panel"
import { saveGoogleProperties } from "@/actions/google"
import { getActiveWorkspace } from "@/lib/workspace"
import { listGoogleProperties } from "@/lib/google/properties"
import { getWorkspaceById } from "@/db/queries"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"

const loadGoogleProperties = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    await requireUser()
    const requestedId = Array.isArray(params.workspaceId)
      ? params.workspaceId[0]
      : params.workspaceId
    const active = await getActiveWorkspace()
    const workspace = requestedId
      ? await getWorkspaceById(requestedId)
      : active.workspace
    if (!workspace) return null

    const chosen = {
      id: workspace.id,
      gscProperty: workspace.gscProperty,
      ga4PropertyId: workspace.ga4PropertyId,
    }
    try {
      return { workspace: chosen, properties: await listGoogleProperties(workspace.id), error: null }
    } catch (error) {
      return {
        workspace: chosen,
        properties: null,
        error: safeErrorMessage(error, "Google properties could not be loaded. Check the connection."),
      }
    }
  })

export const Route = createFileRoute("/_main/settings/integrations/google")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadGoogleProperties({ data: deps }),
  head: () => pageTitle("Choose Google properties"),
  pendingComponent: () => <PageSkeleton sections={["form"]} bare />,
  component: GooglePropertiesPage,
})

function GooglePropertiesPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspace, properties, error } = data

  if (!properties) {
    return (
      <>
        <Panel title="Google connection">
          <p className="text-sm text-(--bad-text) dark:text-(--bad-text)">{error}</p>
          <Button asChild className="mt-4">
            <Link href={`/api/auth/google/start?workspaceId=${workspace.id}`}>
              Reconnect Google
            </Link>
          </Button>
        </Panel>
      </>
    )
  }

  return (
    <>
      <Panel title="Choose Google properties" description="Pick the site this workspace reads from Google.">
        <form action={saveGoogleProperties} className="max-w-xl space-y-5">
          <input type="hidden" name="workspaceId" value={workspace.id} />

          <div>
            <Label htmlFor="google-gsc-property">Search Console property</Label>
            <SelectNative
              id="google-gsc-property"
              name="gscProperty"
              defaultValue={workspace.gscProperty ?? ""}
              className="mt-1.5"
            >
              <option value="">Do not connect Search Console</option>
              {properties.searchConsole.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </SelectNative>
          </div>

          {properties.analyticsGranted ? (
            <div>
              <Label htmlFor="google-ga4-property">Google Analytics property</Label>
              <SelectNative
                id="google-ga4-property"
                name="ga4PropertyId"
                defaultValue={workspace.ga4PropertyId ?? ""}
                className="mt-1.5"
              >
                <option value="">Do not connect Analytics</option>
                {properties.analytics.map((property) => (
                  <option key={property.id} value={property.id}>
                    {property.accountName}: {property.name}
                  </option>
                ))}
              </SelectNative>
            </div>
          ) : (
            <div className="rounded-md border border-(--line) p-4 dark:border-(--line)">
              <p className="text-sm font-medium text-(--fg) dark:text-(--fg)">Google Analytics (optional)</p>
              <p className="mt-1 text-sm text-(--fg-3) dark:text-(--fg-3)">
                Analytics adds visits from search and from AI assistants such as ChatGPT. Search Console works without it. PostHog can do the same job.
              </p>
              <Button asChild variant="secondary" className="mt-3">
                <Link href={`/api/auth/google/start?workspaceId=${workspace.id}&analytics=1`}>
                  Connect Google Analytics
                </Link>
              </Button>
            </div>
          )}

          <div className="flex gap-3">
            <Button type="submit">Save properties</Button>
            <Button asChild variant="secondary">
              <Link href="/settings/integrations">Cancel</Link>
            </Button>
          </div>
        </form>
      </Panel>
    </>
  )
}
