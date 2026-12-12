import { AsyncLocalStorage } from "node:async_hooks"

/**
 * What one request carries while it runs on the server: its database
 * session, the jobs to finish after the response, and whether a change was
 * saved (so the page reloads its data). Set by the request middleware in
 * src/start.ts. Terminal scripts and tests run without it.
 */
export type RequestState = {
  /** The D1 database (a session of it) this request reads and saves through. */
  database?: Pick<D1Database, "prepare" | "batch">
  /** Keeps background work alive after the response (Cloudflare's waitUntil). */
  waitUntil: (promise: Promise<unknown>) => void
  /** A save ran: the page that asked should reload its data. */
  changed: boolean
  /** Per-request memo, the stand-in for React's cache() on the server. */
  memo: Map<unknown, Promise<unknown>>
  nonce: string
}

export const requestStorage = new AsyncLocalStorage<RequestState>()

export function requestState(): RequestState | undefined {
  return requestStorage.getStore()
}

/**
 * Runs a lookup once per request, however many loaders ask for it. Outside a
 * request (scripts, tests) it simply runs every time.
 */
export function perRequest<T>(fn: () => Promise<T>): () => Promise<T> {
  return () => {
    const state = requestState()
    if (!state) return fn()
    let hit = state.memo.get(fn) as Promise<T> | undefined
    if (!hit) {
      hit = fn()
      state.memo.set(fn, hit)
      // A failed lookup should be tried again by the next caller.
      hit.catch(() => state.memo.delete(fn))
    }
    return hit
  }
}
