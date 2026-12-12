import { createRouter } from "@tanstack/react-router"
import { createIsomorphicFn } from "@tanstack/react-start"
import { routeTree } from "./routeTree.gen"
import { requestState } from "@/server/context"
import { setActiveRouter } from "@/lib/router/active"
import { ErrorPage } from "@/components/app/ErrorPage"
import { NotFoundPage } from "@/components/app/NotFoundPage"

/**
 * Search params stay plain strings, as the pages expect: "?limit=10" is the
 * text "10", and a repeated key becomes a list.
 */
function parseSearch(search: string) {
  const out: Record<string, string | string[]> = {}
  for (const [key, value] of new URLSearchParams(search)) {
    const existing = out[key]
    out[key] = existing === undefined ? value : Array.isArray(existing) ? [...existing, value] : [existing, value]
  }
  return out
}

function stringifySearch(search: Record<string, unknown>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(search)) {
    if (value === undefined || value === null) continue
    for (const item of Array.isArray(value) ? value : [value]) params.append(key, String(item))
  }
  const text = params.toString()
  return text ? `?${text}` : ""
}

const requestNonce = createIsomorphicFn()
  .server(() => requestState()?.nonce)
  .client(() => undefined)

export function getRouter() {
  const router = createRouter({
    routeTree,
    parseSearch,
    stringifySearch,
    scrollRestoration: true,
    defaultPreload: "intent",
    // Keep a visited (or hovered, or quietly loaded) page for five minutes, so
    // moving between pages is instant. Numbers change once a morning; any
    // save reloads the data straight away (see the rpc client), so nothing
    // goes stale after an edit.
    defaultStaleTime: 5 * 60_000,
    defaultPreloadStaleTime: 5 * 60_000,
    defaultGcTime: 30 * 60_000,
    // Show a page's grey outline almost at once, as the old loading screens did.
    defaultPendingMs: 100,
    defaultPendingMinMs: 300,
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
    ssr: { nonce: requestNonce() },
  })
  setActiveRouter(router)
  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
