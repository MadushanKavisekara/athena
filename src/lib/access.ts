import { navigation, type NavGroup } from "@/app/siteConfig"

/**
 * What someone may do in one workspace. The owner can do everything. People
 * it is shared with can view or edit, on every page or only on some.
 * Plain data, used on the server to decide and in the browser to hide what
 * wouldn't work.
 */
export type AccessLevel = "view" | "edit"
export type Access = {
  role: "owner" | AccessLevel
  /** Pages they can open, by href. Null means every page. */
  pages: string[] | null
}

export const OWNER_ACCESS: Access = { role: "owner", pages: null }

const RESEARCH = "/research"

/** The pages an owner can switch on or off for someone. All research tools are one switch. */
export const ACCESS_GROUPS: NavGroup[] = navigation.map((group) =>
  group.id === "research" ? { ...group, items: [{ name: "Research", href: RESEARCH }] } : group)

export const ACCESS_PAGES = ACCESS_GROUPS.flatMap((group) => group.items)

const within = (pathname: string, href: string) =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))

/** The page an address belongs to, or null for Settings and other places access doesn't cover. */
export function accessPage(pathname: string) {
  return ACCESS_PAGES.find((page) => within(pathname, page.href)) ?? null
}

/** Whether they can open the page at an address. */
export function canOpen(access: Access, pathname: string) {
  const page = accessPage(pathname)
  if (!page) return access.role === "owner"
  return !access.pages || access.pages.includes(page.href)
}

/** Whether they can change things on a page. */
export function canEdit(access: Access, pathname: string) {
  return access.role !== "view" && canOpen(access, pathname)
}

/** Keeps only real pages, once each and in menu order. */
export function cleanPages(pages: readonly string[]) {
  return ACCESS_PAGES.map((page) => page.href).filter((href) => pages.includes(href))
}

/**
 * The menu with only the pages they can open. Research tools collect paid
 * data, so people who only view get the saved results and not the tools.
 */
export function allowedGroups(groups: NavGroup[], access: Access): NavGroup[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((item) => canOpen(access, item.href) && (access.role !== "view" || !within(item.href, RESEARCH) || item.href === `${RESEARCH}/saved`)) }))
    .filter((group) => group.items.length > 0)
}

/** Settings that belong to the person rather than to a workspace. */
const OWN_SETTINGS = ["/settings/profile", "/settings/workspaces", "/settings/agents", "/settings/people"]

/** What a link to an address should be for this person: a link, its content alone, or nothing. */
export function canFollow(access: Access, href: string): "link" | "plain" | "hidden" {
  if (access.role === "owner" || !href.startsWith("/")) return "link"
  const pathname = href.split(/[?#]/)[0]
  if (accessPage(pathname)) return canOpen(access, pathname) ? "link" : "plain"
  if (pathname.startsWith("/api/auth/google")) return "hidden"
  if (pathname.startsWith("/settings/")) return OWN_SETTINGS.includes(pathname) ? "link" : "hidden"
  return "link"
}

/** "Can view, 4 pages" */
export function describeAccess(access: Access) {
  const pages = access.pages ? `${access.pages.length} ${access.pages.length === 1 ? "page" : "pages"}` : "every page"
  return `${access.role === "edit" ? "Can edit" : "Can view"}, ${pages}`
}

/** Where someone lands when the Overview isn't shared with them. */
export function firstPage(access: Access, hidden: readonly string[] = []) {
  return allowedGroups(navigation, access).flatMap((group) => group.items)
    .find((item) => item.href !== "/" && !hidden.includes(item.href))?.href ?? null
}
