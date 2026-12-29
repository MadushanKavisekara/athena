import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { SwitchWorkspaceButton } from "@/components/app/SwitchWorkspaceButton"
import { NewWorkspaceButton } from "@/components/app/NewWorkspaceButton"
import { RestoreWorkspaceButton } from "@/components/app/ArchiveWorkspaceButtons"
import { getOpenWorkspace } from "@/lib/workspace"
import { pageTitle } from "@/lib/pageTitle"
import { cx } from "@/lib/utils"

const loadWorkspaces = createServerFn().handler(async () => {
  await requireUser()
  const { workspace, preview, all, shared, archived } = await getOpenWorkspace()
  if (!workspace || preview) return null
  return {
    workspace: { id: workspace.id },
    all: all.map(({ id, name, domain, slug }) => ({ id, name, domain, slug })),
    shared: shared.map(({ workspace: { id, name, slug }, sharedBy, access }) => ({ id, name, slug, sharedBy, canEdit: access.role === "edit" })),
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
  const { workspace, all, shared, archived } = data

  return (
    <div className="space-y-3.5">
      <Panel title="Your workspaces" description="One workspace per website. Nobody else sees one until you share it." actions={<NewWorkspaceButton />} bodyClassName="p-0">
        {all.length === 0 && <p className="px-4 py-6 text-sm text-(--muted-2)">You haven't added a website of your own.</p>}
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

      {shared.length > 0 && (
        <Panel title="Shared with you" description="Websites other people invited you to." bodyClassName="p-0">
          <ul>
            {shared.map((w) => (
              <li key={w.id} className="flex min-h-14 items-center gap-3 border-b border-(--ink)/[0.05] px-4 py-2 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium leading-5 text-(--fg)">{w.name}</span>
                  <span className="block truncate text-xs leading-4 text-(--muted-2)">By {w.sharedBy}, {w.canEdit ? "can edit" : "can view"}</span>
                </span>
                {w.id === workspace.id ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-(--fg-3)">
                    <span className="size-1.5 rounded-full bg-(--good)" aria-hidden />
                    Open now
                  </span>
                ) : (
                  <SwitchWorkspaceButton slug={w.slug} />
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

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
