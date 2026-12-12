import Link from "@/lib/router/link"
import { RiGoogleFill } from "@remixicon/react"

/**
 * The sign-in card on the login page. The website's set-up section shows
 * this same card, so the two always look alike.
 */
export function SignInCard({
  signupOpen,
  notice,
  message,
  href,
  privacyUrl,
  termsUrl,
}: {
  signupOpen: boolean
  notice?: string | null
  message?: string | null
  href: string
  privacyUrl?: string | null
  termsUrl?: string | null
}) {
  return (
    <div className="w-full max-w-sm card p-6">
      <h1 className="text-base font-medium tracking-[-0.01em] text-(--fg)">Athena</h1>
      <p className="mt-1 text-sm text-(--muted-2)">
        {signupOpen ? "Sign in or create your free account with Google." : "Sign in with your approved Google account."}
      </p>

      {notice && !message && (
        <p role="status" className="mt-4 rounded-lg border border-(--ink)/10 bg-(--ink)/[0.04] px-3 py-2 text-sm text-(--fg-2)">
          {notice}
        </p>
      )}

      {message && (
        <p role="alert" className="mt-4 rounded-lg border border-(--bad)/60 bg-(--bad)/40 px-3 py-2 text-sm text-(--bad-text)">
          {message}
        </p>
      )}

      {/* Use navigation so form-action 'self' does not block the Google redirect. */}
      <a
        href={href}
        className="mt-5 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-(--fg) text-sm font-medium text-(--on-accent) hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--fg)"
      >
        <RiGoogleFill className="size-4" aria-hidden />
        Sign in with Google
      </a>

      {!signupOpen && (
        <p className="mt-4 text-sm text-(--fg-3)">New to Athena? <Link href="/waitlist" className="underline text-(--fg)">Join the waitlist</Link></p>
      )}

      <p className="mt-4 text-xs text-(--dim)">
        {signupOpen ? "New here? Signing in creates your account. Your sites stay private to you." : "Only approved accounts can open this app."}
      </p>
      {(privacyUrl || termsUrl) && (
        <p className="mt-2 text-xs text-(--dim)">
          {signupOpen && "By continuing you agree to the "}
          {termsUrl && <a href={termsUrl} className="underline hover:text-(--muted-2)">Terms</a>}
          {privacyUrl && termsUrl && (signupOpen ? " and " : " · ")}
          {privacyUrl && <a href={privacyUrl} className="underline hover:text-(--muted-2)">{signupOpen ? "Privacy Policy" : "Privacy"}</a>}
          {signupOpen && "."}
        </p>
      )}
    </div>
  )
}
