import type { AnyRouter } from "@tanstack/react-router"

/**
 * The router in the browser, so code outside components (a save button's
 * server call) can reload the page's data or follow a redirect.
 */
let active: AnyRouter | null = null

export function setActiveRouter(router: AnyRouter) {
  if (typeof window !== "undefined") active = router
}

export function activeRouter() {
  return active
}
