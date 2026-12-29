import "@tanstack/react-start/server-only"
import { createAgentConnection, redeemCode, renewKeys, revokeByToken } from "@/db/agents"
import type { AccessLevel } from "@/lib/access"
import { findClient, redirectAllowed, registerClient, type AgentClient } from "@/lib/agents/clients"
import { appOrigin } from "@/lib/appOrigin"
import { requireUser } from "@/lib/auth/access"
import { getUser } from "@/lib/auth/users"
import { consumeRequestLimit, REQUEST_LIMITS, requestClient, requestLimitResponse } from "@/lib/requestLimits"

/**
 * How an AI app gets into Athena, following the MCP sign-in rules (OAuth 2.1):
 * it finds these addresses by itself, sends the person to /oauth/authorize to
 * approve it, then swaps the one-time code for keys at /oauth/token.
 */
export const AGENT_SCOPE = "athena"

/** The address people paste into their AI app. */
export const agentAddress = () => `${appOrigin()}/mcp`
export const resourceMetadataUrl = () => `${appOrigin()}/.well-known/oauth-protected-resource/mcp`

export function resourceMetadata() {
  return Response.json({
    resource: agentAddress(),
    authorization_servers: [appOrigin()],
    scopes_supported: [AGENT_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Athena",
  })
}

export function serverMetadata() {
  const origin = appOrigin()
  return Response.json({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    scopes_supported: [AGENT_SCOPE],
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  })
}

const oauthError = (error: string, status = 400) => Response.json({ error }, { status })

/** The body as text, or null once it passes the size limit. */
export async function boundedText(request: Request, limit = 16_384) {
  const reader = request.body?.getReader()
  if (!reader) return ""
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return Buffer.concat(chunks).toString("utf8")
    size += value.byteLength
    if (size > limit) { await reader.cancel(); return null }
    chunks.push(value)
  }
}

async function limited(request: Request, scope: string, run: () => Promise<Response>) {
  try {
    // Hosted apps such as Claude reach many people from few addresses.
    await consumeRequestLimit(scope, requestClient(request.headers), REQUEST_LIMITS.reads)
  } catch (error) { return requestLimitResponse(error) }
  return run()
}

export const register = (request: Request) => limited(request, "agent-register", async () => {
  const text = await boundedText(request)
  let body: unknown = null
  try { body = JSON.parse(text ?? "") } catch { /* Refused below. */ }
  const client = registerClient(body)
  if (!client) return oauthError("invalid_redirect_uri")
  return Response.json({
    client_id: client.id,
    client_name: client.name,
    redirect_uris: client.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, { status: 201 })
})

export const token = (request: Request) => limited(request, "agent-token", async () => {
  const form = new URLSearchParams(await boundedText(request) ?? "")
  const get = (name: string) => form.get(name) ?? ""
  if (form.has("resource") && !isAgentAddress(get("resource"))) return oauthError("invalid_target")
  const grant = get("grant_type")
  if (grant !== "authorization_code" && grant !== "refresh_token") return oauthError("unsupported_grant_type")
  const keys = grant === "authorization_code"
    ? await redeemCode({ code: get("code"), clientId: get("client_id"), redirectUri: get("redirect_uri"), verifier: get("code_verifier") })
    : await renewKeys({ refresh: get("refresh_token"), clientId: get("client_id") })
  // Someone removed from Athena takes their agents with them.
  if (!keys || !(await getUser(keys.email))) return oauthError("invalid_grant")
  return Response.json({
    access_token: keys.access, token_type: "Bearer", expires_in: keys.expiresIn, refresh_token: keys.refresh, scope: AGENT_SCOPE,
  }, { headers: { "Cache-Control": "no-store" } })
})

export const revoke = (request: Request) => limited(request, "agent-token", async () => {
  const form = new URLSearchParams(await boundedText(request) ?? "")
  await revokeByToken(form.get("token") ?? "", form.get("client_id") ?? "")
  return new Response(null, { status: 200 })
})

function isAgentAddress(value: string) {
  try { return new URL(value).href.replace(/\/$/, "") === agentAddress() } catch { return false }
}

export type AuthorizationParams = Record<string, unknown>

type Authorization =
  /** Nothing to go back to safely, so the page explains instead. */
  | { status: "refused" }
  /** The app asked for something Athena doesn't do. Send it back with the reason. */
  | { status: "return"; href: string }
  | { status: "ready"; client: AgentClient; redirectUri: string; codeChallenge: string; state: string | null }

function returnTo(redirectUri: string, values: Record<string, string | null>) {
  const url = new URL(redirectUri)
  for (const [key, value] of Object.entries({ ...values, iss: appOrigin() })) if (value !== null) url.searchParams.set(key, value)
  return url.href
}

/** Checks what an app asked for. Used to show the approval page and again when it's answered. */
export async function readAuthorization(params: AuthorizationParams): Promise<Authorization> {
  const get = (name: string) => (typeof params[name] === "string" ? params[name] : "")
  const client = await findClient(get("client_id"))
  const redirectUri = get("redirect_uri")
  if (!client || !redirectAllowed(client, redirectUri)) return { status: "refused" }
  const state = get("state") || null
  const fail = (error: string): Authorization => ({ status: "return", href: returnTo(redirectUri, { error, state }) })
  if (get("response_type") !== "code") return fail("unsupported_response_type")
  if (get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(get("code_challenge"))) return fail("invalid_request")
  if (get("resource") && !isAgentAddress(get("resource"))) return fail("invalid_target")
  return { status: "ready", client, redirectUri, codeChallenge: get("code_challenge"), state }
}

/** The person said yes. Returns the address that hands the app its one-time code. */
export async function approveAuthorization(params: AuthorizationParams, access: { level: AccessLevel; workspaceIds: string[] | null }) {
  const user = await requireUser()
  const request = await readAuthorization(params)
  if (request.status !== "ready") return request.status === "return" ? request.href : null
  const code = await createAgentConnection({
    email: user.email, clientId: request.client.id, clientName: request.client.name,
    redirectUri: request.redirectUri, codeChallenge: request.codeChallenge, ...access,
  })
  return returnTo(request.redirectUri, { code, state: request.state })
}

/** The person said no. */
export async function declineAuthorization(params: AuthorizationParams) {
  const request = await readAuthorization(params)
  if (request.status !== "ready") return request.status === "return" ? request.href : null
  return returnTo(request.redirectUri, { error: "access_denied", state: request.state })
}
