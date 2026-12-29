import { useMemo } from "react"
import {
  type NavigateOptions,
  notFound as routerNotFound,
  redirect as routerRedirect,
  useLocation,
  useParams as useRouterParams,
  useRouter as useTanstackRouter,
} from "@tanstack/react-router"

import { dropCopies } from "@/lib/pageCopies"
import { justReloaded } from "@/lib/rpc/client"

/** Moves around the app from a button or effect. */
export function useRouter() {
  const router = useTanstackRouter()
  // A ready-made href stands in for a typed `to`.
  const go = (options: { href: string; replace?: boolean; resetScroll?: boolean }) =>
    router.navigate(options as NavigateOptions)
  return useMemo(() => ({
    push: (href: string, options?: { scroll?: boolean }) =>
      go({ href, resetScroll: options?.scroll }),
    replace: (href: string, options?: { scroll?: boolean }) =>
      go({ href, replace: true, resetScroll: options?.scroll }),
    /** Reloads the current page's data. */
    refresh: async () => {
      if (justReloaded()) return
      await dropCopies()
      await router.invalidate({ sync: true })
    },
    back: () => router.history.back(),
    forward: () => router.history.forward(),
    prefetch: (href: string) => { void router.preloadRoute({ href } as NavigateOptions).catch(() => {}) },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [router])
}

export function usePathname() {
  return useLocation({ select: (location) => location.pathname })
}

export function useSearchParams() {
  const search = useLocation({ select: (location) => location.searchStr })
  return useMemo(() => new URLSearchParams(search), [search])
}

export function useParams<T extends Record<string, string> = Record<string, string>>() {
  return useRouterParams({ strict: false } as never) as T
}

/** Sends the person to another address. */
export function redirect(href: string): never {
  throw routerRedirect({ href })
}

/** Shows the not-found page. */
export function notFound(): never {
  throw routerNotFound()
}
