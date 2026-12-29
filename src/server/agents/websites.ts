import "@tanstack/react-start/server-only"
import { getSharedWorkspaces } from "@/db/members"
import { getWorkspaces } from "@/db/queries"
import type { Workspace } from "@/db/schema"
import { ACCESS_PAGES, canOpen, OWNER_ACCESS, type Access } from "@/lib/access"
import { requirePageAccess, requireUser } from "@/lib/auth/access"
import { resolveHiddenPages, turnedOffPage } from "@/lib/sidebarOrder"
import { requestState } from "@/server/context"

/** Something the agent should be told in plain words. Any other error stays private. */
export class AgentError extends Error {}

export type AgentWebsite = { workspace: Workspace; access: Access }

/** The websites this agent may open: the person's own and those shared with them, within what they allowed. */
export async function agentWebsites(): Promise<AgentWebsite[]> {
  const user = await requireUser()
  const [own, shared] = await Promise.all([getWorkspaces(), getSharedWorkspaces(user.email)])
  const allowed = requestState()?.agent?.workspaceIds
  return [
    ...own.filter((workspace) => !workspace.archivedAt).map((workspace) => ({ workspace, access: OWNER_ACCESS })),
    ...shared.map(({ workspace, member }): AgentWebsite => ({
      workspace, access: { role: member.level === "edit" ? "edit" : "view", pages: member.pages },
    })),
  ].filter(({ workspace }) => !allowed || allowed.includes(workspace.id))
}

/** Pages an agent has a tool for and may use on this website. */
export function openPages({ workspace, access }: AgentWebsite, hrefs: readonly string[]) {
  const hidden = resolveHiddenPages(workspace.hiddenPages)
  return hrefs.filter((href) => canOpen(access, href) && !turnedOffPage(href, hidden))
}

const pageName = (href: string) => ACCESS_PAGES.find((page) => page.href === href)?.name ?? "This page"

/** The website an agent named, once it's clear the agent may use that page of it. */
export async function openWebsite(reference: string, page: string): Promise<AgentWebsite> {
  const wanted = reference.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")
  const all = await agentWebsites()
  const byDomain = all.filter(({ workspace }) => workspace.domain.toLowerCase() === wanted)
  if (byDomain.length > 1) throw new AgentError("More than one website has that domain. Use the id from list_websites.")
  const website = all.find(({ workspace }) => workspace.id === reference.trim()) ?? byDomain[0]
  if (!website) throw new AgentError("No website by that name here. Call list_websites to see the ones you can open.")
  if (!canOpen(website.access, page)) throw new AgentError(`${pageName(page)} isn't shared with this person for ${website.workspace.name}.`)
  if (!openPages(website, [page]).length) throw new AgentError(`${pageName(page)} is turned off for ${website.workspace.name}.`)
  // The same check the app's own pages and saves use has the last word.
  await requirePageAccess(website.workspace.id, page, "view")
  return website
}
