import { createFileRoute } from "@tanstack/react-router"
import { consumeRequestLimit, REQUEST_LIMITS, requestLimitResponse } from "@/lib/requestLimits"
import { safeErrorMessage } from "@/lib/security"
import { getWorkspaceById } from "@/db/queries"
import { currentUser } from "@/lib/auth/users"
import { requestOrigin } from "@/lib/appOrigin"
import { ANALYTICS_SCOPE, GOOGLE_OAUTH_COOKIE, googleAuthorizationUrl } from "@/lib/google/oauth"
import { getStoredGoogleCredential } from "@/lib/google/credentials"
import { redirectResponse } from "@/server/responses"

/** Starts connecting a workspace to Google Search Console, and Analytics when asked for. */
export const Route = createFileRoute("/api/auth/google/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const user = await currentUser()
        if (!user) return Response.json({ error: "Sign in first." }, { status: 401 })
        let origin: string
        try { origin = requestOrigin(request) } catch {
          return Response.json({ error: "Use this installation's configured address." }, { status: 400 })
        }
        try { await consumeRequestLimit("google-connection", user.email, REQUEST_LIMITS.provider) } catch (error) {
          return requestLimitResponse(error)
        }
        const params = new URL(request.url).searchParams
        const workspaceId = params.get("workspaceId") ?? ""
        const workspace = await getWorkspaceById(workspaceId)
        if (!workspace) return Response.json({ error: "Workspace not found." }, { status: 404 })
        // Reconnecting must not drop Analytics for a site that already uses it.
        const stored = await getStoredGoogleCredential(workspaceId).catch(() => null)
        const withAnalytics = params.get("analytics") === "1" || Boolean(workspace.ga4PropertyId) ||
          Boolean(stored?.scopes.includes(ANALYTICS_SCOPE))

        try {
          const returnTo = `/settings/integrations/google?workspaceId=${encodeURIComponent(workspaceId)}`
          const authorization = googleAuthorizationUrl(workspaceId, returnTo, origin, user.email, withAnalytics)
          return redirectResponse(authorization.url, {
            set: [[GOOGLE_OAUTH_COOKIE, authorization.nonce, {
              httpOnly: true,
              maxAge: 10 * 60,
              path: "/",
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
            }]],
          })
        } catch (error) {
          const message = safeErrorMessage(error, "Google setup failed. Check the server configuration.")
          return redirectResponse(new URL(`/settings/integrations?googleError=${encodeURIComponent(message)}`, request.url))
        }
      },
    },
  },
})
