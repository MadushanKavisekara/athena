import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { SwitchWorkspaceButton } from "@/components/app/SwitchWorkspaceButton"
import { NewWorkspaceButton } from "@/components/app/NewWorkspaceButton"
import { RestoreWorkspaceButton } from "@/components/app/ArchiveWorkspaceButtons"
import { getActiveWorkspace } from "@/lib/workspace"
import { pageTitle } from "@/lib/pageTitle"
import { cx } from "@/lib/utils"

const loadWorkspaces = createServerFn().handler(async () => {
  await requireUser()
  const { workspace, all, archived } = await getActiveWorkspace()
  if (!workspace) return null
  return {
    workspace: { id: workspace.id },
    all: all.map(({ id, name, domain, slug }) => ({ id, name, domain, slug })),
    archived: archived.map(({ id, name, domain }) => ({ id, name, domain })),
  }
})

export const Route = createFileRoute("/_main/settings/workspaces")({
  loader: () => loadWorkspaces(),
  head: () => pageTitle("Workspaces"),
  pendingComponent: () => <PageSkeleton sections={["table"]} bare />,
  component: WorkspacesSettingsPage,
})

/** Every website you track: switch between them, add one, bring one back. */
function WorkspacesSettingsPage() {
  const data = Route.useLoaderData()
  if (!data) return null
  const { workspace, all, archived } = data

  return (
    <div className="space-y-3.5">
      <Panel title="Your workspaces" description="One workspace per website. Each is private to you." actions={<NewWorkspaceButton />} bodyClassName="p-0">
        <ul>
          {all.map((w) => {
            const isActive = w.id === workspace.id
            return (
              <li
                key={w.id}
                className="flex min-h-14 items-center gap-3 border-b border-(--ink)/[0.05] px-4 py-2 last:border-b-0"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium leading-5 text-(--fg)">
                    {w.name}
                  </span>
                  <span className="block truncate text-xs leading-4 text-(--muted-2)">{w.domain}</span>
                </span>
                {isActive ? (
                  <span className={cx("inline-flex items-center gap-1.5 text-xs text-(--fg-3)")}>
                    <span className="size-1.5 rounded-full bg-(--good)" aria-hidden />
                    Open now
                  </span>
                ) : (
                  <SwitchWorkspaceButton slug={w.slug} />
                )}
              </li>
            )
          })}
        </ul>
      </Panel>

      {archived.length > 0 && (
        <Panel title="Archived" description="Paused websites. Their data is kept; restoring brings back the morning updates." bodyClassName="p-0">
          <ul>
            {archived.map((w) => (
              <li key={w.id} className="flex min-h-14 items-center gap-3 border-b border-(--ink)/[0.05] px-4 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium leading-5 text-(--fg)">{w.name}</span>
                  <span className="block truncate text-xs leading-4 text-(--muted-2)">{w.domain}</span>
                </span>
                <RestoreWorkspaceButton workspaceId={w.id} />
              </li>
            ))}
          </ul>
        </Panel>
      )}

    </div>
  )
}
