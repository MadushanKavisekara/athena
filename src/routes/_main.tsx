import { useEffect } from "react"
import { startPageCopies } from "@/lib/pageCopies"
import { Outlet, createFileRoute, redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { AppFrame } from "@/components/app/AppFrame"
import { getOpenWorkspace, publicWorkspace } from "@/lib/workspace"
import { allowedGroups, describeAccess } from "@/lib/access"
import { recordOpened } from "@/db/members"
import { after } from "@/server/request"
import { currentUser } from "@/lib/auth/users"
import { avatarSrc } from "@/lib/auth/avatar"
import { getSidebarNavigation } from "@/db/sidebar"
import { getNotifications } from "@/db/notifications"
import { navigation } from "@/app/siteConfig"
import { websitePages } from "@/lib/visitors/pages"
import { getWebsiteSetup } from "@/lib/visitors/store"
import { resolveHiddenPages, visibleGroups } from "@/lib/sidebarOrder"

/** The sidebar, header and workspace every signed-in page sits in. */
const loadShell = createServerFn().handler(async () => {
  const [{ workspace, access, sharedBy, preview, all, shared }, user] = await Promise.all([getOpenWorkspace(), currentUser()])
  // No workspace means an empty account. Send them somewhere useful instead
  // of rendering an empty shell.
  if (!workspace) throw redirect({ to: "/welcome" })
  const [ordered, notices, website] = await Promise.all([
    user ? getSidebarNavigation(user.email) : navigation,
    user && !preview ? getNotifications(user.email) : [],
    getWebsiteSetup(workspace),
  ])
  if (user && access.role !== "owner" && !preview) after(() => recordOpened(workspace.id, user.email))
  const hidden = resolveHiddenPages(workspace.hiddenPages)
  return {
    workspace: publicWorkspace(workspace, access),
    access,
    sharedBy,
    // A preview shows only what the other person would have: this website.
    all: preview ? [] : all,
    shared: preview
      ? [{ id: workspace.id, slug: workspace.slug, name: workspace.name, sharedBy: sharedBy ?? "", canEdit: access.role === "edit" }]
      : shared.map((s) => ({ id: s.workspace.id, slug: s.workspace.slug, name: s.workspace.name, sharedBy: s.sharedBy, canEdit: s.access.role === "edit" })),
    preview: preview && { label: preview.label, summary: describeAccess(access) },
    hidden,
    groups: allowedGroups(websitePages(visibleGroups(ordered, hidden), website), access),
    notices,
    user: user ? { email: user.email, name: user.name, picture: avatarSrc(user), role: user.role } : null,
  }
})

export const Route = createFileRoute("/_main")({
  loader: () => loadShell(),
  // Like a page frame: it stays put while moving between pages, and reloads
  // after any save.
  staleTime: Infinity,
  component: MainLayout,
})

function MainLayout() {
  const data = Route.useLoaderData()
  useEffect(() => startPageCopies(), [])
  return (
    <AppFrame {...data}>
      <Outlet />
    </AppFrame>
  )
}
