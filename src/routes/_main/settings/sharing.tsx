import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ShareLinkSettings } from "@/components/app/IntegrationSettings"
import { getActiveWorkspace } from "@/lib/workspace"
import { appOrigin } from "@/lib/appOrigin"
import { pageTitle } from "@/lib/pageTitle"

const loadSharing = createServerFn().handler(async () => {
  await requireUser()
  const { workspace } = await getActiveWorkspace()
  if (!workspace) return null
  return { workspaceId: workspace.id, name: workspace.name, shareToken: workspace.shareToken, origin: appOrigin() }
})

export const Route = createFileRoute("/_main/settings/sharing")({
  loader: () => loadSharing(),
  head: () => pageTitle("Sharing"),
  pendingComponent: () => <PageSkeleton sections={["form"]} bare />,
  component: SharingPage,
})

function SharingPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  return (
    <Panel title="Share link" description={`A private, read-only view of ${data.name}'s Overview.`}>
      <ShareLinkSettings workspaceId={data.workspaceId} origin={data.origin} token={data.shareToken} />
    </Panel>
  )
}
