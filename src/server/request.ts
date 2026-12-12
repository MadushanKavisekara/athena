import { deleteCookie, getCookie, getRequest, setCookie } from "@tanstack/react-start/server"
import { notFound as routerNotFound, redirect as routerRedirect } from "@tanstack/react-router"
import { requestState } from "./context"

type CookieOptions = {
  httpOnly?: boolean
  secure?: boolean
  sameSite?: "lax" | "strict" | "none"
  path?: string
  maxAge?: number
  expires?: Date
  domain?: string
}

/** The request's cookies, readable and writable from loaders, actions and routes. */
export async function cookies() {
  return {
    get(name: string) {
      const value = getCookie(name)
      return value === undefined ? undefined : { name, value }
    },
    set(name: string, value: string, options: CookieOptions = {}) {
      setCookie(name, value, options)
    },
    delete(name: string) {
      deleteCookie(name, { path: "/" })
    },
  }
}

/** The incoming request's headers. */
export async function headers() {
  return getRequest().headers
}

/**
 * Marks that saved data changed, so the page that made the change reloads
 * what it shows. Paths are ignored: the current page reloads all its data.
 */
export function revalidatePath(_path?: string, _type?: "page" | "layout") {
  const state = requestState()
  if (state) state.changed = true
}

/** Same as revalidatePath: the current page reloads its data. */
export function refresh() {
  revalidatePath()
}

/** Sends the person to another address. */
export function redirect(href: string): never {
  throw routerRedirect({ href })
}

/** Shows the not-found page. */
export function notFound(): never {
  throw routerNotFound()
}

/**
 * Finishes work after the response has gone. On Cloudflare that work gets up
 * to 30 seconds; in scripts and tests it simply runs.
 */
export function after(task: () => Promise<unknown> | unknown) {
  const run = Promise.resolve().then(task).catch((error) => {
    console.error("Background work stopped unexpectedly.", error instanceof Error ? error.message : "")
  })
  requestState()?.waitUntil(run)
}
