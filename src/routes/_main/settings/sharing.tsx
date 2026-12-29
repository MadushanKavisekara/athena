import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { avatarSrc } from "@/lib/auth/avatar"
import { ACCESS_GROUPS } from "@/lib/access"
import { getMembers } from "@/db/members"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { PeopleAccess } from "@/components/app/PeopleAccess"
import { ShareLinkSettings } from "@/components/app/IntegrationSettings"
import { getActiveWorkspace } from "@/lib/workspace"
import { appOrigin } from "@/lib/appOrigin"
import { pageTitle } from "@/lib/pageTitle"
import { resolveHiddenPages, visibleGroups } from "@/lib/sidebarOrder"
import { websitePages } from "@/lib/visitors/pages"
import { getWebsiteSetup } from "@/lib/visitors/store"

// Written out on the server so it reads the same in every time zone.
const day = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })

const loadSharing = createServerFn().handler(async () => {
  const me = await requireUser()
  const { workspace } = await getActiveWorkspace()
  if (!workspace) return null
  const [members, website] = await Promise.all([getMembers(workspace.id), getWebsiteSetup(workspace)])
  return {
    workspaceId: workspace.id,
    name: workspace.name,
    shareToken: workspace.shareToken,
    origin: appOrigin(),
    owner: { name: me.name, email: me.email, avatarSrc: avatarSrc(me) },
    members: members.map((member) => ({
      email: member.email,
      name: member.name,
      level: member.level === "edit" ? "edit" as const : "view" as const,
      pages: member.pages,
      seen: member.lastOpenedAt ? `Last opened ${day(member.lastOpenedAt)}` : `Invited ${day(member.invitedAt)}`,
      waiting: !member.lastOpenedAt,
    })),
    groups: websitePages(visibleGroups(ACCESS_GROUPS, resolveHiddenPages(workspace.hiddenPages)), website),
  }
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
    <>
      <PeopleAccess
        key={data.workspaceId}
        workspaceId={data.workspaceId}
        workspaceName={data.name}
        link={`${data.origin}/`}
        owner={data.owner}
        members={data.members}
        groups={data.groups}
      />
      <Panel className="mt-4" title="Share link" description={`A read-only view of ${data.name}'s Overview, for anyone without an account.`}>
        <ShareLinkSettings workspaceId={data.workspaceId} origin={data.origin} token={data.shareToken} />
      </Panel>
    </>
  )
}
