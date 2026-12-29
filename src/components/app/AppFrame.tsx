import { useState, type ReactNode } from "react"
import Link from "@/lib/router/link"
import { Sidebar } from "@/components/app/Sidebar"
import { MobileNav } from "@/components/app/MobileNav"
import { UserMenu } from "@/components/app/UserMenu"
import { NotificationBell } from "@/components/app/NotificationBell"
import { TurnedOffGate } from "@/components/app/TurnedOffGate"
import type { NavGroup } from "@/app/siteConfig"
import type { Workspace } from "@/db/schema"
import { OWNER_ACCESS, type Access } from "@/lib/access"
import { AccessProvider } from "@/components/app/Access"
import { AccessGate } from "@/components/app/AccessGate"
import { Avatar } from "@/components/app/Avatar"
import { PreviewBar } from "@/components/app/PreviewBar"
import { SidePanelSlot } from "@/components/app/SidePanel"
import type { SharedChoice } from "@/components/app/WorkspaceSwitcher"

export type AppFrameProps = {
  workspace: Workspace
  all: Workspace[]
  hidden: string[]
  groups: NavGroup[]
  notices: Parameters<typeof NotificationBell>[0]["notices"]
  user: Parameters<typeof UserMenu>[0]["user"] | null
  /** What this person may do here. Left out, they own it. */
  access?: Access
  shared?: SharedChoice[]
  sharedBy?: string | null
  /** Set while the owner looks at the website as someone they share it with. */
  preview?: { label: string; summary: string } | null
  children: ReactNode
}

/**
 * The sidebar, header and scrolling page area every signed-in page sits in.
 * The website's product window uses this same frame.
 */
export function AppFrame({
  workspace, all, hidden, groups, notices, user, children,
  access = OWNER_ACCESS, shared = [], sharedBy = null, preview = null,
}: AppFrameProps) {
  const [sideSlot, setSideSlot] = useState<HTMLElement | null>(null)
  const switcher = { workspaces: all, active: workspace, shared, sharedBy }
  return (
    <AccessProvider value={access}>
    <div className="flex h-dvh max-w-full overflow-hidden bg-(--bg)">
      <aside className="hidden w-[220px] shrink-0 border-r border-(--line) bg-(--bg) lg:block">
        <div className="h-dvh overflow-y-auto">
          <Sidebar switcher={switcher} groups={groups} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-(--bg)">
        <header className="z-20 flex h-[52px] shrink-0 items-center gap-2.5 border-b border-(--line) bg-(--bg) px-4 lg:px-6">
          <MobileNav switcher={switcher} groups={groups} />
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
          {preview ? (
            <Avatar src={null} name={preview.label.includes("@") ? null : preview.label} email={preview.label} size={30} className="ml-auto" />
          ) : user && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <NotificationBell notices={notices} activeWorkspaceId={workspace.id} />
              <UserMenu user={user} />
            </div>
          )}
        </header>
        {preview && <PreviewBar {...preview} />}

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5 lg:px-6 lg:pt-[22px] lg:pb-12">
          <AccessGate groups={groups} previewing={preview?.label ?? null}>
            <TurnedOffGate workspaceId={workspace.id} hidden={hidden}>
              <SidePanelSlot value={sideSlot}>{children}</SidePanelSlot>
            </TurnedOffGate>
          </AccessGate>
        </main>
      </div>
      {/* A page can open a sidebar of its own here (SidePanel). */}
      <div ref={setSideSlot} className="contents" />
    </div>
    </AccessProvider>
  )
}
