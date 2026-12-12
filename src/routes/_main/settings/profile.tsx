import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { requireUser } from "@/lib/auth/access"
import { Panel } from "@/components/app/Panel"
import { ThemeSwitcher } from "@/components/app/ThemeSwitcher"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { ProfilePhotoForm } from "@/components/app/ProfilePhotoForm"
import { DeleteAccountButton } from "@/components/app/DeleteAccountButton"
import { avatarSrc } from "@/lib/auth/avatar"
import { currentUser } from "@/lib/auth/users"
import { pageTitle } from "@/lib/pageTitle"

const loadProfile = createServerFn().handler(async () => {
  await requireUser()
  const me = await currentUser()
  if (!me) return null
  return {
    name: me.name,
    email: me.email,
    src: avatarSrc(me),
    hasUpload: Boolean(me.avatarId),
    hasGooglePhoto: Boolean(me.picture),
    isOwner: me.role === "owner",
  }
})

export const Route = createFileRoute("/_main/settings/profile")({
  loader: () => loadProfile(),
  head: () => pageTitle("Profile"),
  pendingComponent: () => <PageSkeleton sections={["table"]} bare />,
  component: ProfileSettingsPage,
})

function ProfileSettingsPage() {
  const me = Route.useLoaderData()
  if (!me) return null

  return (
    <>
      <Panel
        className="mb-3.5"
        title="Appearance"
        description="How Athena looks on this browser. System follows your device's light or dark setting."
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-(--fg-2)">Theme</span>
          <ThemeSwitcher />
        </div>
      </Panel>
      <Panel title="Your photo">
        <ProfilePhotoForm
          name={me.name}
          email={me.email}
          src={me.src}
          hasUpload={me.hasUpload}
          hasGooglePhoto={me.hasGooglePhoto}
        />
      </Panel>
      {!me.isOwner && (
        <Panel
          className="mt-4"
          title="Delete account"
          description="Permanently deletes your account, every website you added and all of their data."
        >
          <DeleteAccountButton email={me.email} />
        </Panel>
      )}
    </>
  )
}
