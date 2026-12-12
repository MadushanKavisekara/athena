import type { ReactNode } from "react"
import Link from "@/lib/router/link"
import { Sidebar } from "@/components/app/Sidebar"
import { MobileNav } from "@/components/app/MobileNav"
import { UserMenu } from "@/components/app/UserMenu"
import { NotificationBell } from "@/components/app/NotificationBell"
import { TurnedOffGate } from "@/components/app/TurnedOffGate"
import type { NavGroup } from "@/app/siteConfig"
import type { Workspace } from "@/db/schema"

export type AppFrameProps = {
  workspace: Workspace
  all: Workspace[]
  hidden: string[]
  groups: NavGroup[]
  notices: Parameters<typeof NotificationBell>[0]["notices"]
  user: Parameters<typeof UserMenu>[0]["user"] | null
  children: ReactNode
}

/**
 * The sidebar, header and scrolling page area every signed-in page sits in.
 * The website's product window uses this same frame.
 */
export function AppFrame({ workspace, all, hidden, groups, notices, user, children }: AppFrameProps) {
  return (
    <div className="flex h-dvh max-w-full overflow-hidden bg-(--bg)">
      <aside className="hidden w-[220px] shrink-0 border-r border-(--line) bg-(--bg) lg:block">
        <div className="h-dvh overflow-y-auto">
          <Sidebar workspaces={all} active={workspace} groups={groups} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-(--bg)">
        <header className="z-20 flex h-[52px] shrink-0 items-center gap-2.5 border-b border-(--line) bg-(--bg) px-4 lg:px-6">
          <MobileNav workspaces={all} active={workspace} groups={groups} />
          <Link
            href="/"
            className="text-sm font-medium text-(--fg)"
          >
            Athena
          </Link>
          <span className="text-(--muted)">/</span>
          <span className="min-w-0 truncate text-sm text-(--muted)">
            {workspace.name}
          </span>
          {user && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <NotificationBell notices={notices} activeWorkspaceId={workspace.id} />
              <UserMenu user={user} />
            </div>
          )}
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 lg:px-6 lg:pt-[22px] lg:pb-12">
          <TurnedOffGate workspaceId={workspace.id} hidden={hidden}>
            {children}
          </TurnedOffGate>
        </main>
      </div>
    </div>
  )
}
