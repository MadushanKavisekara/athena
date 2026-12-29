import { createMiddleware, createStart } from "@tanstack/react-start"
import { env, waitUntil } from "cloudflare:workers"
import { requestStorage, type RequestState } from "@/server/context"
import { fetchPageData } from "@/lib/pageCopies"
import { createNonce, guardRequest, isAgentPath } from "@/server/gate"

/**
 * Remembers how fresh a visitor's reads must be. D1 serves reads from the
 * copy nearest the visitor; after a save, this bookmark makes the next page
 * load wait for a copy that already has it, so nobody sees their own change
 * vanish.
 */
const BOOKMARK_COOKIE = "athena_db"

function bookmarkFrom(request: Request) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=")
    if (name === BOOKMARK_COOKIE) return rest.join("=") || undefined
  }
  return undefined
}

/**
 * Every request: open the per-request state (a D1 session, background work),
 * then the security headers and sign-in check in src/server/gate.ts.
 */
const gate = createMiddleware().server(async ({ request, handlerType, next }) => {
  const database = (env as { DB?: D1Database }).DB
  const bookmark = bookmarkFrom(request)
  // Agents send no cookies, so they read the main copy: a key must work the
  // moment it's issued and stop the moment it's taken away.
  const agent = isAgentPath(new URL(request.url).pathname)
  const session = database?.withSession ? database.withSession(agent ? "first-primary" : bookmark ?? "first-unconstrained") : undefined
  const state: RequestState = {
    database: session ?? database,
    waitUntil: (promise) => waitUntil(promise),
    changed: false,
    memo: new Map(),
    nonce: createNonce(),
  }
  return requestStorage.run(state, async () => {
    const response = await guardRequest(request, {
      serverFn: handlerType === "serverFn",
      nonce: state.nonce,
      next: async () => (await next()).response,
    })
    const latest = session?.getBookmark()
    if (latest && latest !== bookmark && !agent) {
      try {
        response.headers.append("Set-Cookie", `${BOOKMARK_COOKIE}=${latest}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax; Secure`)
      } catch {
        // Some responses (a redirect from fetch) have read-only headers.
      }
    }
    return response
  })
})

export const startInstance = createStart(() => ({
  requestMiddleware: [gate],
  // In the browser, a page's data comes from its copy first.
  serverFns: { fetch: fetchPageData },
}))
