import { createFileRoute } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { plainSearch, searchInput } from "@/lib/router/search"
import { pageTitle } from "@/lib/pageTitle"
import { SignInCard } from "@/components/app/SignInCard"
import { safeReturnTo } from "@/lib/auth/login"
import { isSignupOpen } from "@/lib/auth/signup"


const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled. Try again when you're ready.",
  expired: "That sign-in took too long. Please try again.",
  unverified: "Google couldn't confirm that email address. Try another account.",
  google: "Google didn't complete the sign-in. Please try again.",
}

const NOTICES: Record<string, string> = {
  deleted: "Your account and all its data have been deleted.",
}

/** Public: the page anyone is sent to before signing in. */
const loadLogin = createServerFn()
  .validator(searchInput)
  .handler(async ({ data: params }) => {
    const error = typeof params.error === "string" ? params.error : null
    const email = typeof params.email === "string" ? params.email : null
    const notice = params.deleted === "1" ? NOTICES.deleted : null
    return {
      error,
      email,
      notice,
      returnTo: safeReturnTo(typeof params.returnTo === "string" ? params.returnTo : null),
      privacyUrl: process.env.PRIVACY_URL ?? null,
      termsUrl: process.env.TERMS_URL ?? null,
      signupOpen: await isSignupOpen(),
    }
  })

export const Route = createFileRoute("/login")({
  validateSearch: plainSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadLogin({ data: deps }),
  head: () => pageTitle("Sign in"),
  component: LoginPage,
})

function LoginPage() {
  const { error, email, notice, returnTo, privacyUrl, termsUrl, signupOpen } = Route.useLoaderData()

  const message =
    error === "not-allowed"
      ? signupOpen
        ? `${email ?? "That account"} can't sign in to Athena. If you think this is a mistake, contact us.`
        : `${email ?? "That account"} hasn't been approved yet. Join the waitlist, or sign in with an approved account.`
      : error
        ? (ERRORS[error] ?? ERRORS.google)
        : null

  return (
    <div className="flex min-h-dvh items-center justify-center bg-(--bg) px-4">
      <SignInCard
        signupOpen={signupOpen}
        notice={notice}
        message={message}
        href={`/api/auth/login/start?${new URLSearchParams({ returnTo })}`}
        privacyUrl={privacyUrl}
        termsUrl={termsUrl}
      />
    </div>
  )
}
