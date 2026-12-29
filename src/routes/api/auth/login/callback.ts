import { createFileRoute } from "@tanstack/react-router"
import { auth } from "@/lib/google/api"
import { readLoginState } from "@/lib/auth/loginState"
import { requestOrigin } from "@/lib/appOrigin"
import { LOGIN_NONCE_COOKIE, loginRedirectUri, safeReturnTo } from "@/lib/auth/login"
import { SESSION_COOKIE, createSessionValue, sessionCookieOptions } from "@/lib/auth/session"
import { isAllowed, recordSignIn, signUpUser } from "@/lib/auth/users"
import { isSignupOpen } from "@/lib/auth/signup"
import { isInvited } from "@/db/members"
import { verifiedGoogleProfileSchema } from "@/lib/inputSchemas"
import { redirectResponse, requestCookie } from "@/server/responses"

function fail(request: Request, reason: string, email?: string) {
  const url = new URL("/login", request.url)
  url.searchParams.set("error", reason)
  if (email) url.searchParams.set("email", email)
  return redirectResponse(url, { clear: [LOGIN_NONCE_COOKIE] })
}

export const Route = createFileRoute("/api/auth/login/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try { requestOrigin(request) } catch {
          return Response.json({ error: "Use this installation's configured address." }, { status: 400 })
        }
        const params = new URL(request.url).searchParams
        const code = params.get("code")
        const rawState = params.get("state") ?? ""
        if (params.get("error") || !code) return fail(request, "cancelled")

        const state = readLoginState(rawState, requestCookie(request, LOGIN_NONCE_COOKIE))
        if (!state) return fail(request, "expired")

        let email: string
        let name: string | null
        let picture: string | null
        try {
          const client = new auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            loginRedirectUri(request),
          )
          const { tokens } = await client.getToken(code)
          const ticket = await client.verifyIdToken({
            idToken: tokens.id_token ?? "",
            audience: process.env.GOOGLE_CLIENT_ID,
          })
          const parsed = verifiedGoogleProfileSchema.safeParse(ticket.getPayload())
          if (!parsed.success) return fail(request, "unverified")
          const profile = parsed.data
          email = profile.email.toLowerCase()
          name = profile.name ?? null
          picture = profile.picture ?? null
        } catch {
          return fail(request, "google")
        }

        if (!(await isAllowed(email))) {
          // An invite to someone's workspace is enough to create an account.
          const created = ((await isSignupOpen()) || (await isInvited(email))) && (await signUpUser(email))
          if (!created) return fail(request, "not-allowed", email)
        }
        await recordSignIn(email, name, picture)

        return redirectResponse(new URL(safeReturnTo(state.returnTo), request.url), {
          set: [[SESSION_COOKIE, createSessionValue(email), sessionCookieOptions]],
          clear: [LOGIN_NONCE_COOKIE],
        })
      },
    },
  },
})
