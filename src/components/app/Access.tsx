import * as React from "react"
import { usePathname } from "@/lib/router/navigation"
import { canEdit, OWNER_ACCESS, type Access } from "@/lib/access"

/**
 * What this person may do in the open workspace, for hiding buttons and links
 * that wouldn't work. The server checks every page and save itself. Without a
 * provider (the share link, the website's demo) everything shows.
 */
const AccessContext = React.createContext<Access>(OWNER_ACCESS)

export const AccessProvider = AccessContext.Provider

export function useAccess() {
  return React.useContext(AccessContext)
}

/** Whether they can change things on this page, or on every page named. */
export function useCanEdit(...pages: string[]) {
  const access = useAccess()
  const pathname = usePathname()
  if (access.role === "owner") return true
  return (pages.length ? pages : [pathname]).every((page) => canEdit(access, page))
}

/** Shows a button or form only to people who can use it. */
export function EditOnly({ pages = [], children }: { pages?: string[]; children: React.ReactNode }) {
  return useCanEdit(...pages) ? children : null
}

/** Settings links and forms that only the workspace's owner can use. */
export function OwnerOnly({ children }: { children: React.ReactNode }) {
  return useAccess().role === "owner" ? children : null
}
