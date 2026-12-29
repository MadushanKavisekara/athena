import { createHmac } from "node:crypto"
import { BUILD } from "@/lib/build"
import { requestState } from "@/server/context"
import { SESSION_COOKIE, readSession } from "@/lib/auth/session"
import { getSignedInUser } from "@/lib/auth/users"
import { getOwnWorkspaces } from "@/db/queries"
import { getSharedWorkspaces } from "@/db/members"
import { devBypassEmail } from "@/lib/auth/devBypass"
import { isSameOrigin } from "@/lib/appOrigin"
import { assertProductionSecurity } from "@/lib/security"
import { consumeRequestLimit, REQUEST_LIMITS, requestClient, requestLimitResponse } from "@/lib/requestLimits"

/** Public entry points: sign-in, beta waitlist and the morning schedule (with its own secret). */
export const PUBLIC_PATHS = new Set(["/login", "/api/auth/login/start", "/api/auth/login/callback", "/api/cron/sync", "/api/cron/job", "/waitlist", "/api/waitlist"])

/**
 * Addresses AI agents use. They carry their own keys (src/server/agents), so
 * the browser's sign-in is never read here. /oauth/authorize isn't one of
 * them: a signed-in person approves the agent there.
 */
const AGENT_PATHS = new Set(["/mcp", "/oauth/register", "/oauth/token", "/oauth/revoke", "/.well-known/oauth-authorization-server"])

export function isAgentPath(address: string) {
  // People paste the address with a slash on the end too.
  const pathname = address === "/" ? address : address.replace(/\/$/, "")
  return AGENT_PATHS.has(pathname) || pathname === "/.well-known/oauth-protected-resource" || pathname.startsWith("/.well-known/oauth-protected-resource/")
}

/** Agents run on secure sites or on the person's own computer. Any other page has no business asking. */
function agentOriginAllowed(origin: string | null) {
  if (origin === null) return true
  try {
    const url = new URL(origin)
    return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  } catch { return false }
}

/** Pages only the installation owner may open. */
const OWNER_PAGES = ["/settings/people"]

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}

export function contentSecurityPolicy(nonce: string, https: boolean) {
  const development = process.env.NODE_ENV === "development"
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // Charts and existing components set inline styles. Scripts need a nonce.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:",
    "font-src 'self' data:",
    "worker-src 'self'",
    `connect-src 'self'${development ? " ws: wss:" : ""}`,
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ")
}

/** Pages that depend on where someone is in signing in or setting up. */
const NOT_COPIED = /^\/(api|oauth|welcome)(\/|$)/

/**
 * Lets the browser keep a copy of a page or its data, to show at once next
 * time (src/lib/pageCopies.ts). The mark names this build of the app and,
 * unreadably, the person, so a copy is never used across either.
 */
function markCopy(response: Response, request: Request, email: string, serverFn: boolean) {
  if (request.method !== "GET" || response.status !== 200 || requestState()?.copyable === false) return response
  if (!serverFn && NOT_COPIED.test(new URL(request.url).pathname)) return response
  const person = createHmac("sha256", process.env.SESSION_SECRET ?? "").update(`copy\0${email.toLowerCase()}`).digest("hex").slice(0, 16)
  try { response.headers.set("X-Athena-Copy", `${BUILD}.${person}`) } catch {}
  return response
}

/** A fresh value for the page's script nonce. */
export function createNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return btoa(String.fromCharCode(...bytes))
}

function cookieValue(request: Request, name: string) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=")
    if (index > 0 && part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()) } catch { return undefined }
    }
  }
  return undefined
}

/**
 * Asks who this is and which workspaces they have in one go. Nearly every
 * request needs all three, and one after another each would be its own trip
 * to the database. Nothing uses the workspaces before the person is let in:
 * the loaders and saves that read them call requireUser() first.
 */
function lookUp(email: string) {
  for (const early of [getOwnWorkspaces(email), getSharedWorkspaces(email)]) early.catch(() => {})
  return getSignedInUser(email)
}

type GuardOptions = {
  /** A server function call (a page's data or a save), not a page or route. */
  serverFn: boolean
  nonce: string
  /** Runs the page, route or server function. */
  next: () => Promise<Response>
}

/**
 * Every request passes through here (see src/start.ts): security headers,
 * then sign-in. Anyone not on the People list is sent to the sign-in page.
 * Server functions are let through to check sign-in in their own handlers,
 * since the sign-in and waitlist pages use them before anyone has signed in.
 */
export async function guardRequest(request: Request, { serverFn, nonce, next }: GuardOptions): Promise<Response> {
  const url = new URL(request.url)
  const { pathname } = url
  const policy = contentSecurityPolicy(nonce, url.protocol === "https:")
  const finish = (response: Response) => {
    try {
      for (const [key, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(key, value)
      // Pages and data are private. A route that set its own caching (a
      // profile photo) keeps it.
      if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "private, no-store")
      if (!serverFn) response.headers.set("Content-Security-Policy", policy)
    } catch {
      // Some responses (a redirect from fetch) have read-only headers.
    }
    return response
  }

  try { assertProductionSecurity() } catch {
    return finish(Response.json({ error: "This installation's security settings need attention." }, { status: 503 }))
  }
  if (pathname === "/privacy" && process.env.PRIVACY_URL) return finish(Response.redirect(process.env.PRIVACY_URL, 307))
  if (pathname === "/terms" && process.env.TERMS_URL) return finish(Response.redirect(process.env.TERMS_URL, 307))

  // Cloudflare serves the built files itself, so one that gets here doesn't
  // exist (for a moment, while a new version is published). Never answer with
  // the sign-in page: the browser would take that for the file.
  if (pathname.startsWith("/assets/") && !serverFn) {
    return finish(new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } }))
  }

  if (isAgentPath(pathname) && !serverFn) {
    if (!agentOriginAllowed(request.headers.get("origin"))) return finish(Response.json({ error: "This page can't connect to Athena." }, { status: 403 }))
    return finish(await next())
  }

  if ((pathname.startsWith("/api/") || serverFn) && request.headers.has("origin") && !isSameOrigin(request)) {
    return finish(Response.json({ error: "Use this installation's address." }, { status: 403 }))
  }

  if (PUBLIC_PATHS.has(pathname) && !serverFn) {
    if (pathname.startsWith("/api/auth/login/")) {
      try {
        await consumeRequestLimit("login-total", "installation", REQUEST_LIMITS.loginTotal)
        await consumeRequestLimit("login", requestClient(request.headers), REQUEST_LIMITS.login)
      } catch (error) { return finish(requestLimitResponse(error)) }
    }
    return finish(await next())
  }

  // A share link: the token in the address is the key, checked by the
  // page's own server function. Rate-limited per visitor and never indexed.
  if (pathname.startsWith("/share/") && !serverFn) {
    try {
      await consumeRequestLimit("share", requestClient(request.headers), REQUEST_LIMITS.share)
    } catch (error) { return finish(requestLimitResponse(error)) }
    const response = finish(await next())
    try { response.headers.set("X-Robots-Tag", "noindex, nofollow") } catch {}
    return response
  }

  const devEmail = devBypassEmail(request.headers.get("host"))
  const session = readSession(cookieValue(request, SESSION_COOKIE))
  const email = devEmail ?? session?.email
  const mutation = request.method === "POST"

  // A server function checks sign-in in its own handler, with the same
  // lookup, so it starts right away instead of waiting for the answer here.
  if (serverFn) {
    if (!email) return finish(await next())
    if (mutation && !isSameOrigin(request)) {
      return finish(Response.json({ error: "Use this installation's address." }, { status: 403 }))
    }
    lookUp(email).catch(() => {})
    try {
      await consumeRequestLimit(mutation ? "actions" : "reads", email.toLowerCase(), mutation ? REQUEST_LIMITS.actions : REQUEST_LIMITS.reads)
    } catch (error) { return finish(requestLimitResponse(error)) }
    return finish(markCopy(await next(), request, email, serverFn))
  }

  const user = email ? await lookUp(email) : null

  if (user) {
    if (OWNER_PAGES.some((path) => pathname === path || pathname.startsWith(`${path}/`)) && user.role !== "owner") {
      return finish(Response.json({ error: "Only the installation owner can open this page." }, { status: 403 }))
    }
    if (mutation && !isSameOrigin(request)) {
      return finish(Response.json({ error: "Use this installation's address." }, { status: 403 }))
    }
    try {
      await consumeRequestLimit(mutation ? "actions" : "reads", user.email, mutation ? REQUEST_LIMITS.actions : REQUEST_LIMITS.reads)
    } catch (error) { return finish(requestLimitResponse(error)) }
    return finish(markCopy(await next(), request, user.email, serverFn))
  }

  if (pathname.startsWith("/api/")) {
    return finish(Response.json({ error: "Sign in first." }, { status: 401 }))
  }
  const login = new URL("/login", request.url)
  if (pathname !== "/") login.searchParams.set("returnTo", `${pathname}${url.search}`)
  const headers = new Headers({ Location: login.toString() })
  if (session) headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`)
  return finish(new Response(null, { status: 307, headers }))
}
