import "@tanstack/react-start/server-only"
import { randomBytes } from "node:crypto"
import { auth, oauth2 as googleOauth2 } from "@/lib/google/api"
import { signValue, validSignature } from "./crypto"
import { getStoredGoogleCredential, saveStoredGoogleCredential } from "./credentials"
import type { GoogleTokens } from "./types"
import { safeReturnTo } from "../auth/login"

export const GOOGLE_OAUTH_COOKIE = "google_oauth_nonce"
export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly"
export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly"

/**
 * Search Console is asked for on its own. Analytics is a sensitive permission
 * that Google reviews separately, so it is only requested when someone chooses
 * to connect Analytics, or already uses it. Earlier grants are not pulled in
 * (no include_granted_scopes): a past Analytics grant would bring back Google's
 * "hasn't verified this app" screen on a plain Search Console connect.
 */
export function googleScopes(withAnalytics: boolean) {
  return ["openid", "email", SEARCH_CONSOLE_SCOPE, ...(withAnalytics ? [ANALYTICS_SCOPE] : [])]
}

type OAuthState = {
  workspaceId: string
  nonce: string
  returnTo: string
  createdAt: number
  actorEmail: string
}

function oauthConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth is not configured in .env.local.")
  }
  return { clientId, clientSecret }
}

/**
 * Google returns people to the address they started from (localhost or the
 * production domain), so the nonce cookie set at the
 * start is there to meet them. Each origin must be listed on the OAuth client.
 */
export function googleCallbackUri(origin: string) {
  return `${origin}/api/auth/google/callback`
}

/** `origin` only matters when exchanging a code; refreshing tokens ignores it. */
export function createGoogleOAuthClient(tokens?: GoogleTokens, origin?: string) {
  const { clientId, clientSecret } = oauthConfig()
  const client = new auth.OAuth2(clientId, clientSecret, origin ? googleCallbackUri(origin) : undefined)
  if (tokens) client.setCredentials(tokens)
  return client
}

export function createOAuthState(workspaceId: string, returnTo: string, actorEmail: string) {
  const state: OAuthState = {
    workspaceId,
    nonce: randomBytes(24).toString("base64url"),
    returnTo: safeReturnTo(returnTo),
    createdAt: Date.now(),
    actorEmail,
  }
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url")
  return {
    state: `${payload}.${signValue(payload)}`,
    nonce: state.nonce,
  }
}

export function readOAuthState(value: string): OAuthState {
  const parts = value.split(".")
  const [payload, signature] = parts
  if (value.length > 4096 || parts.length !== 2 || !payload || !signature || !validSignature(payload, signature)) {
    throw new Error("Google authorization state is invalid.")
  }

  const state = JSON.parse(
    Buffer.from(payload, "base64url").toString("utf8"),
  ) as OAuthState
  if (!Number.isFinite(state.createdAt) || state.createdAt > Date.now() ||
      Date.now() - state.createdAt > 10 * 60 * 1000 || typeof state.workspaceId !== "string" ||
      typeof state.actorEmail !== "string" || !state.nonce || typeof state.returnTo !== "string") {
    throw new Error("Google authorization state has expired.")
  }
  return { ...state, returnTo: safeReturnTo(state.returnTo) }
}

export function googleAuthorizationUrl(workspaceId: string, returnTo: string, origin: string, actorEmail: string, withAnalytics = false) {
  const { state, nonce } = createOAuthState(workspaceId, returnTo, actorEmail)
  const client = createGoogleOAuthClient(undefined, origin)
  return {
    nonce,
    url: client.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: googleScopes(withAnalytics),
      state,
    }),
  }
}

export async function exchangeGoogleCode(workspaceId: string, code: string, origin: string) {
  const client = createGoogleOAuthClient(undefined, origin)
  const { tokens } = await client.getToken(code)
  client.setCredentials(tokens)

  const oauth2 = googleOauth2({ version: "v2", auth: client })
  const profile = await oauth2.userinfo.get()
  if (!profile.data.email || profile.data.verified_email !== true) throw new Error("Google could not verify the connected account email.")
  await saveStoredGoogleCredential(
    workspaceId,
    tokens as GoogleTokens,
    profile.data.email,
  )
}

export async function authorizedGoogleClient(workspaceId: string) {
  const stored = await getStoredGoogleCredential(workspaceId)
  if (!stored?.tokens.refresh_token) {
    throw new Error("Reconnect Google to grant offline access.")
  }
  return createGoogleOAuthClient(stored.tokens)
}

export async function persistClientTokens(
  workspaceId: string,
  client: ReturnType<typeof createGoogleOAuthClient>,
) {
  await saveStoredGoogleCredential(
    workspaceId,
    client.credentials as GoogleTokens,
  )
}
