import { createFileRoute } from "@tanstack/react-router"
import { consumeRequestLimit, REQUEST_LIMITS, requestLimitResponse } from "@/lib/requestLimits"
import { safeErrorMessage } from "@/lib/security"
import { getWorkspaceById } from "@/db/queries"
import { setConnectionState } from "@/db/connections"
import { currentUser } from "@/lib/auth/users"
import { requestOrigin } from "@/lib/appOrigin"
import { GOOGLE_OAUTH_COOKIE, exchangeGoogleCode, readOAuthState } from "@/lib/google/oauth"
import { redirectResponse, requestCookie } from "@/server/responses"

function redirectWithError(request: Request, message: string) {
  return redirectResponse(new URL(`/settings/integrations?googleError=${encodeURIComponent(message)}`, request.url), {
    clear: [GOOGLE_OAUTH_COOKIE],
  })
}

/** Where Google sends people back after granting Search Console and Analytics. */
export const Route = createFileRoute("/api/auth/google/callback")({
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
        const code = params.get("code")
        const rawState = params.get("state")
        // Backing out on Google's screen is a choice, not a failure: say so calmly.
        if (params.get("error")) {
          return redirectResponse(new URL("/settings/integrations?google=cancelled", request.url), { clear: [GOOGLE_OAUTH_COOKIE] })
        }
        if (!code || !rawState) return redirectWithError(request, "Google did not return an authorization code.")

        try {
          const state = readOAuthState(rawState)
          if (state.actorEmail !== user.email) throw new Error("The signed-in account changed. Start the connection again.")
          const nonce = requestCookie(request, GOOGLE_OAUTH_COOKIE)
          if (!nonce || nonce !== state.nonce) throw new Error("Google authorization could not be verified.")

          const workspace = await getWorkspaceById(state.workspaceId)
          if (!workspace) throw new Error("Workspace not found.")

          await exchangeGoogleCode(state.workspaceId, code, origin)
          await Promise.all([
            setConnectionState({
              workspaceId: state.workspaceId,
              provider: "gsc",
              status: workspace.gscProperty ? "connected" : "disconnected",
              lastError: null,
            }),
            setConnectionState({
              workspaceId: state.workspaceId,
              provider: "ga4",
              status: workspace.ga4PropertyId ? "connected" : "disconnected",
              lastError: null,
            }),
          ])
          return redirectResponse(new URL(state.returnTo, request.url), { clear: [GOOGLE_OAUTH_COOKIE] })
        } catch (error) {
          return redirectWithError(request, safeErrorMessage(error, "Google authorization failed. Reconnect and try again."))
        }
      },
    },
  },
})
