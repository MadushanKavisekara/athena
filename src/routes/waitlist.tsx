import { createFileRoute, redirect } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import Link from "@/lib/router/link"
import { plainSearch } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { isSignupOpen } from "@/lib/auth/signup"

const field = "mt-1.5 h-9 w-full rounded-lg border border-(--ink)/[0.08] bg-(--sunken) px-3 text-sm text-(--fg) placeholder:text-(--dim) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--fg)"
const label = "text-xs text-(--fg-3)"

/** Public: the privacy link, and whether sign-up is open (then there is no waitlist). */
const loadWaitlist = createServerFn().handler(async () => ({
  privacyUrl: process.env.PRIVACY_URL ?? null,
  signupOpen: await isSignupOpen(),
}))

export const Route = createFileRoute("/waitlist")({
  validateSearch: plainSearch,
  loader: async () => {
    const data = await loadWaitlist()
    // With sign-up open, old "Join wait list" links go straight to creating an account.
    if (data.signupOpen) throw redirect({ to: "/login" })
    return data
  },
  head: () => pageTitle("Join the waitlist"),
  component: WaitlistPage,
})

function WaitlistPage() {
  const params = Route.useSearch()
  const { privacyUrl } = Route.useLoaderData()
  const joined = params.joined === "1"
  const error = params.error === "limit" ? "Too many attempts. Try again in ten minutes." : params.error === "unavailable" ? "We couldn't save your request. Please try again shortly." : params.error ? "Enter a valid email and, if provided, a website domain such as example.com." : null
  return (
    <div className="flex min-h-dvh items-center justify-center bg-(--bg) px-4 py-12">
      <main className="w-full max-w-sm card p-6">
        <h1 className="text-base font-medium tracking-[-0.01em] text-(--fg)">
          {joined ? "You're on the waitlist" : "Join the Athena waitlist"}
        </h1>
        <p className="mt-1 text-sm text-(--muted-2)">{joined ? "We'll be in touch when a spot opens up." : "We're letting a few people in at a time. Once approved, you get your own private workspaces. Nobody else can see your sites or data."}</p>
        {!joined && <>
          {error && <p id="waitlist-error" role="alert" className="mt-4 rounded-lg border border-(--bad)/60 bg-(--bad)/40 px-3 py-2 text-sm text-(--bad-text)">{error}</p>}
          <form action="/api/waitlist" method="post" className="mt-5 space-y-3" aria-describedby={error ? "waitlist-error" : undefined}>
            <div><label htmlFor="email" className={label}>Google account email</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254} placeholder="you@gmail.com" className={field} aria-describedby="email-help" /><p id="email-help" className="mt-1.5 text-xs text-(--dim)">The address you&apos;ll sign in with.</p></div>
            <div><label htmlFor="name" className={label}>Name <span className="text-(--dim)">(optional)</span></label><input id="name" name="name" autoComplete="name" maxLength={80} className={field} /></div>
            <div><label htmlFor="website" className={label}>Website <span className="text-(--dim)">(optional)</span></label><input id="website" name="website" placeholder="example.com" autoCapitalize="none" maxLength={253} className={field} /></div>
            <div hidden><label htmlFor="company">Company</label><input id="company" name="company" tabIndex={-1} autoComplete="off" /></div>
            <button type="submit" className="!mt-5 flex h-9 w-full items-center justify-center rounded-lg bg-(--fg) text-sm font-medium text-(--on-accent) hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--fg)">Join the waitlist</button>
          </form>
        </>}
        <p className="mt-4 text-sm text-(--fg-3)">Already approved? <Link href="/login" className="text-(--fg) underline">Sign in</Link></p>
        {!joined && (
          <p className="mt-4 text-xs text-(--dim)">
            We only use these details to review your request and contact you about access.{" "}
            {privacyUrl && <a href={privacyUrl} className="underline hover:text-(--muted-2)">Privacy</a>}
          </p>
        )}
      </main>
    </div>
  )
}
