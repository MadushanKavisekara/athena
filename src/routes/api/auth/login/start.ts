import { createFileRoute } from "@tanstack/react-router"
import { auth } from "@/lib/google/api"
import { createLoginState } from "@/lib/auth/loginState"
import { LOGIN_NONCE_COOKIE, loginRedirectUri, safeReturnTo } from "@/lib/auth/login"
import { requestOrigin } from "@/lib/appOrigin"
import { redirectResponse } from "@/server/responses"

/**
 * Sends the visitor to Google to pick an account. Only the email is asked
 * for; the Search Console and Analytics grants stay a separate step in
 * Settings, Integrations, so signing in never touches them.
 */
export const Route = createFileRoute("/api/auth/login/start")({
  server: {
    handlers: {
      GET: ({ request }) => {
        try { requestOrigin(request) } catch {
          return Response.json({ error: "Use this installation's configured address." }, { status: 400 })
        }
        const returnTo = safeReturnTo(new URL(request.url).searchParams.get("returnTo"))
        const { nonce, state } = createLoginState(returnTo)
        const client = new auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET,
          loginRedirectUri(request),
        )
        const url = client.generateAuthUrl({
          scope: ["openid", "email", "profile"],
          prompt: "select_account",
          state,
        })
        return redirectResponse(url, {
          set: [[LOGIN_NONCE_COOKIE, nonce, {
            httpOnly: true,
            maxAge: 10 * 60,
            path: "/",
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
          }]],
        })
      },
    },
  },
})
