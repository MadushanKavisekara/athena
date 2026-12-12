import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { SidebarCustomizer } from "@/components/app/SidebarCustomizer"
import { getSidebarNavigation } from "@/db/sidebar"
import { currentUser } from "@/lib/auth/users"
import { getActiveWorkspace } from "@/lib/workspace"
import { resolveHiddenPages } from "@/lib/sidebarOrder"
import { pageTitle } from "@/lib/pageTitle"

const loadSidebarSettings = createServerFn().handler(async () => {
  await requireUser()
  const user = await currentUser()
  if (!user) return null
  const [groups, { workspace }] = await Promise.all([getSidebarNavigation(user.email), getActiveWorkspace()])
  if (!workspace) return null
  return {
    groups,
    hidden: resolveHiddenPages(workspace.hiddenPages),
    workspaceId: workspace.id,
    workspaceName: workspace.name,
  }
})

export const Route = createFileRoute("/_main/settings/sidebar")({
  loader: () => loadSidebarSettings(),
  head: () => pageTitle("Sidebar settings"),
  pendingComponent: () => <PageSkeleton title="Sidebar" sections={["table"]} bare />,
  component: SidebarSettingsPage,
})

function SidebarSettingsPage() {
  const data = Route.useLoaderData()
  if (!data) return null

  return <Panel title="Sidebar" description="Drag sections and pages, or use the arrows, to change the order. Use the switches to hide pages you don't need." bodyClassName="p-0">
    <SidebarCustomizer groups={data.groups} hidden={data.hidden} workspaceId={data.workspaceId} workspaceName={data.workspaceName} />
  </Panel>
}
