import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { asc, eq } from "drizzle-orm"
import { db } from "@/db"
import { betaWaitlist } from "@/db/schema"
import { WaitlistApproval } from "@/components/app/WaitlistApproval"
import { Panel } from "@/components/app/Panel"
import { PageSkeleton } from "@/components/app/PageSkeleton"
import { PeopleList } from "@/components/app/PeopleList"
import { SignupToggle } from "@/components/app/SignupToggle"
import { isSignupOpen } from "@/lib/auth/signup"
import { avatarSrc } from "@/lib/auth/avatar"
import { currentUser, listUsers } from "@/lib/auth/users"
import { requireOwner } from "@/lib/auth/access"
import { pageTitle } from "@/lib/pageTitle"

/** Owner only: the check stays here because a server function is its own way in. */
const loadPeople = createServerFn().handler(async () => {
  await requireOwner()
  const waiting = await db.select().from(betaWaitlist).where(eq(betaWaitlist.status, "waiting")).orderBy(asc(betaWaitlist.joinedAt))
  const [me, people, signupOpen] = await Promise.all([currentUser(), listUsers(), isSignupOpen()])
  return {
    people: people.map((p) => ({
      email: p.email,
      role: p.role,
      name: p.name,
      lastSignInAt: p.lastSignInAt,
      avatarSrc: p.email === me?.email ? avatarSrc(p) : null,
    })),
    canManage: me?.role === "owner",
    myEmail: me?.email ?? "",
    waiting: waiting.map(({ email, name, website }) => ({ email, name, website })),
    signupOpen,
  }
})

export const Route = createFileRoute("/_main/settings/people")({
  loader: () => loadPeople(),
  head: () => pageTitle("People"),
  pendingComponent: () => <PageSkeleton sections={["table"]} bare />,
  component: PeopleSettingsPage,
})

function PeopleSettingsPage() {
  const { people, canManage, myEmail, waiting, signupOpen } = Route.useLoaderData()

  return (
    <>
      <Panel title="Sign-up" description="Whether new people can create an account on their own.">
        <SignupToggle open={signupOpen} />
      </Panel>
      <Panel className="mt-4" title="Who can sign in" description="Everyone with an account. Each person creates their own private workspaces.">
        <PeopleList people={people} canManage={canManage} myEmail={myEmail} />
      </Panel>
      <Panel className="mt-4" title="Waitlist" description={signupOpen ? "People who asked to join before sign-up opened. They can now sign up on their own, so let them know." : "People who asked to join. Approving lets them sign in. It doesn't share your workspaces or send them an email."}>        {waiting.length ? <ul className="divide-y divide-(--ink)/10">{waiting.map((entry) => <li key={entry.email} className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="min-w-0"><p className="break-all text-sm text-(--fg)">{entry.name || entry.email}</p><p className="break-all text-xs text-(--fg-3)">{entry.email}{entry.website ? ` · ${entry.website}` : ""}</p></div>
          <WaitlistApproval email={entry.email} />
        </li>)}</ul> : <p className="text-sm text-(--fg-3)">No pending requests.</p>}
      </Panel>
    </>
  )
}
