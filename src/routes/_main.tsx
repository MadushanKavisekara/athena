import { Outlet, createFileRoute, redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { AppFrame } from "@/components/app/AppFrame"
import { getActiveWorkspace } from "@/lib/workspace"
import { currentUser } from "@/lib/auth/users"
import { avatarSrc } from "@/lib/auth/avatar"
import { getSidebarNavigation } from "@/db/sidebar"
import { getNotifications } from "@/db/notifications"
import { navigation } from "@/app/siteConfig"
import { resolveHiddenPages, visibleGroups } from "@/lib/sidebarOrder"

/** The sidebar, header and workspace every signed-in page sits in. */
const loadShell = createServerFn().handler(async () => {
  const [{ workspace, all }, user] = await Promise.all([getActiveWorkspace(), currentUser()])
  // No workspace means an empty account. Send them somewhere useful instead
  // of rendering an empty shell.
  if (!workspace) throw redirect({ to: "/welcome" })
  const [ordered, notices] = user
    ? await Promise.all([getSidebarNavigation(user.email), getNotifications(user.email)])
    : [navigation, []]
  const hidden = resolveHiddenPages(workspace.hiddenPages)
  return {
    workspace,
    all,
    hidden,
    groups: visibleGroups(ordered, hidden),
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
  return (
    <AppFrame {...data}>
      <Outlet />
    </AppFrame>
  )
}
