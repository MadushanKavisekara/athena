import { Outlet, createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { PageHeader } from "@/components/app/PageHeader"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { SettingsNav } from "@/components/app/SettingsNav"

/** The Settings frame: its title and menu stay put between its sections. */
const loadSettingsFrame = createServerFn().handler(async () => {
  const user = await requireUser()
  return { isOwner: user.role === "owner" }
})

export const Route = createFileRoute("/_main/settings")({
  loader: () => loadSettingsFrame(),
  pendingComponent: () => <PageSkeleton title="Settings" sections={["tabs", "table"]} />,
  component: SettingsLayout,
})

function SettingsLayout() {
  const { isOwner } = Route.useLoaderData()
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-8">
        <SettingsNav isOwner={isOwner} />
        <div className="min-w-0 max-w-3xl">
          <Outlet />
        </div>
      </div>
    </>
  )
}
