import { createMiddleware, createStart } from "@tanstack/react-start"
import { env, waitUntil } from "cloudflare:workers"
import { requestStorage, type RequestState } from "@/server/context"
import { createNonce, guardRequest } from "@/server/gate"

/**
 * Every request: open the per-request state (database connection through
 * Hyperdrive, background work), then the security headers and sign-in check
 * in src/server/gate.ts. The database connection closes once the response is
 * on its way.
 */
const gate = createMiddleware().server(async ({ request, handlerType, next }) => {
  const hyperdrive = (env as { HYPERDRIVE?: { connectionString: string } }).HYPERDRIVE
  const state: RequestState = {
    databaseUrl: hyperdrive?.connectionString,
    closers: [],
    waitUntil: (promise) => waitUntil(promise),
    changed: false,
    memo: new Map(),
    nonce: createNonce(),
  }
  return requestStorage.run(state, async () => {
    try {
      return await guardRequest(request, {
        serverFn: handlerType === "serverFn",
        nonce: state.nonce,
        next: async () => (await next()).response,
      })
    } finally {
      if (state.closers.length) waitUntil(Promise.allSettled(state.closers.map((close) => close())))
    }
  })
})

export const startInstance = createStart(() => ({
  requestMiddleware: [gate],
}))
