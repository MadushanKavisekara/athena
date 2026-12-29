import { createFileRoute, redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { WorkspaceBasicsForm } from "@/components/app/WorkspaceBasicsForm"
import { DeleteWorkspaceButton } from "@/components/app/DeleteWorkspaceButton"
import { ArchiveWorkspaceButton } from "@/components/app/ArchiveWorkspaceButtons"
import { getOpenWorkspace } from "@/lib/workspace"
import { pageTitle } from "@/lib/pageTitle"

const loadWorkspaceSettings = createServerFn().handler(async () => {
  await requireUser()
  const { workspace, access, preview } = await getOpenWorkspace()
  if (!workspace || preview) return null
  // In a workspace someone shared, Settings holds only your own profile.
  if (access.role !== "owner") throw redirect({ to: "/settings/profile" })
  return { workspace }
})

export const Route = createFileRoute("/_main/settings/")({
  loader: () => loadWorkspaceSettings(),
  head: () => pageTitle("Settings"),
  // Inside the Settings frame, whose title and menu are already on screen.
  pendingComponent: () => <PageSkeleton sections={["table"]} bare />,
  component: SettingsWorkspacePage,
})

function SettingsWorkspacePage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspace } = data

  return (
    <div className="space-y-3.5">
      <Panel title="This workspace">
        <WorkspaceBasicsForm
          // Remount after a save, so the fields show what was saved.
          key={[workspace.id, workspace.name, workspace.domain, workspace.marketLocationCode, workspace.marketLanguageCode].join("|")}
          workspace={workspace}
        />
      </Panel>

      <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <span className="min-w-0">
          <span className="block text-sm font-medium leading-5 text-(--fg)">Archive {workspace.name}</span>
          <span className="block text-xs leading-4 text-(--muted-2)">
            Takes it out of the switcher and pauses its morning updates. Nothing is deleted.
          </span>
        </span>
        <ArchiveWorkspaceButton workspaceId={workspace.id} workspaceName={workspace.name} />
      </div>

      <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <span className="min-w-0">
          <span className="block text-sm font-medium leading-5 text-(--fg)">Delete {workspace.name}</span>
          <span className="block text-xs leading-4 text-(--muted-2)">
            Removes it and all of its data.
          </span>
        </span>
        <DeleteWorkspaceButton
          workspaceId={workspace.id}
          workspaceName={workspace.name}
        />
      </div>
    </div>
  )
}
