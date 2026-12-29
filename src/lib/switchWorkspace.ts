import type { setActiveWorkspace } from "@/server/actions/workspace"
import { dropPages, keepCurrentPage } from "@/lib/pageCopies"
import { activeRouter } from "@/lib/router/active"
import { runQuietly } from "@/lib/rpc/client"

/**
 * Opens another website. The choice is a cookie (src/lib/workspace.ts), so
 * the browser sets it and loads the page's data right away, from its copies
 * if that website was open before. The server checks access on every read,
 * so an address nobody shared simply isn't opened. Its own action still runs
 * beside this, to end a preview and keep the choice for a year.
 */
export async function switchWorkspace(slug: string) {
  document.cookie = `active_workspace=${encodeURIComponent(slug)}; path=/; max-age=31536000; samesite=lax`
  await dropPages()
  const router = activeRouter()
  // Pages of the website left behind must not flash up on the next click.
  router?.clearCache()
  const saved = runQuietly("workspace.setActiveWorkspace", [slug] satisfies Parameters<typeof setActiveWorkspace>)
  await Promise.all([router?.invalidate({ sync: true }), saved])
  keepCurrentPage()
}
