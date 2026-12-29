import { Link as RouterLink } from "@tanstack/react-router"
import { useAccess } from "@/components/app/Access"
import { canFollow } from "@/lib/access"
import type { AnchorHTMLAttributes, ComponentProps, Ref } from "react"

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string
  /** Load the next page's data on hover. False turns that off. */
  prefetch?: boolean | null
  /** Replace the current history entry instead of adding one. */
  replace?: boolean
  /** Scroll to the top after navigating (the default). */
  scroll?: boolean
  ref?: Ref<HTMLAnchorElement>
}

/**
 * A link inside the app: navigates without a full page load. In a workspace
 * someone shared, a link to a page they left out is plain content, and a link
 * to the owner's settings isn't there at all.
 */
export default function Link({ href, prefetch, replace, scroll, ...rest }: Props) {
  const follow = canFollow(useAccess(), href)
  if (follow === "hidden") return null
  if (follow === "plain") return <span className={rest.className} title={rest.title}>{rest.children}</span>
  // Server routes (signing in, connecting Google) aren't pages: the router
  // would show "Page not found", so these load the address in full.
  if (href.startsWith("/api/")) return <a {...rest} href={href} />
  // The router accepts a ready-made href in place of a typed `to`.
  const props = {
    ...rest,
    href,
    replace,
    resetScroll: scroll,
    preload: prefetch === false ? false : undefined,
    // Only the exact page counts as "current" by default, so "/" or
    // "/settings" isn't announced as current on every page below it. Links
    // that cover sub-pages pass their own aria-current.
    activeOptions: { exact: true, includeSearch: false },
  } as unknown as ComponentProps<typeof RouterLink>
  return <RouterLink {...props} />
}
