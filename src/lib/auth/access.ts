import { canEdit, canOpen, OWNER_ACCESS, type Access, type AccessLevel } from "@/lib/access"
import { requestState } from "@/server/context"
import { currentUser } from "./users"

/** Check at the entry point, even when the proxy has already checked sign-in. */
export async function requireUser() {
  const user = await currentUser()
  if (!user) throw new Error("Sign in first.")
  return user
}

/**
 * A workspace by id for someone whose sign-in is already checked. Their own
 * come from the list this request has anyway, which saves a database trip.
 */
async function workspaceById(id: string, email: string) {
  const { getOwnWorkspaces } = await import("@/db/queries")
  const own = (await getOwnWorkspaces(email)).find((workspace) => workspace.id === id)
  if (own) return own
  const { db } = await import("@/db")
  const { workspaces } = await import("@/db/schema")
  const { eq } = await import("drizzle-orm")
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, id))
  return workspace
}

/** Settings, connections and people are for the person, never an agent acting for them. */
function refuseAgents() {
  if (requestState()?.agent) throw new Error("AI agents can't do this.")
}

export async function requireOwner() {
  refuseAgents()
  const user = await requireUser()
  if (user.role !== "owner") throw new Error("Only the installation owner can do this.")
  return user
}

/** Someone who may look tried to change something. Safe to show as it is. */
export class EditError extends Error {}

/**
 * The workspace's owner only: settings, connections, people and anything not
 * tied to one page. For pages other people may share, use requirePageAccess().
 * A workspace id from a cookie, URL or form is never proof of ownership.
 */
export async function requireWorkspaceAccess(workspaceId: string) {
  refuseAgents()
  const user = await requireUser()
  const workspace = await workspaceById(workspaceId, user.email)
  if (!workspace || workspace.ownerEmail !== user.email) throw new Error("Workspace not found.")
  return workspace
}

/**
 * The owner, or someone the workspace is shared with who can open every page
 * named, and change things there when `level` is "edit". Returns the
 * workspace: use its ownerEmail, never the visitor's own, to reach the
 * owner's connections and paid accounts.
 */
export async function requirePageAccess(workspaceId: string, page: string | string[], level: AccessLevel = "view") {
  const user = await requireUser()
  const { getMember } = await import("@/db/members")
  const { readPreview } = await import("./preview")
  const workspace = await workspaceById(workspaceId, user.email)
  const agent = requestState()?.agent
  if (!workspace || (agent?.workspaceIds && !agent.workspaceIds.includes(workspaceId))) throw new Error("Workspace not found.")
  if (agent && level === "edit" && agent.level !== "edit") throw new EditError("This agent can look at the website but not change it.")

  let access: Access
  let previewing = false
  if (workspace.ownerEmail === user.email) {
    const preview = await readPreview()
    previewing = preview?.workspaceId === workspace.id
    access = previewing ? { role: preview!.level, pages: preview!.pages } : OWNER_ACCESS
  } else {
    const member = workspace.archivedAt ? null : await getMember(workspaceId, user.email)
    if (!member) throw new Error("Workspace not found.")
    access = { role: member.level === "edit" ? "edit" : "view", pages: member.pages }
  }

  const pages = Array.isArray(page) ? page : [page]
  if (level === "view") {
    if (!pages.every((href) => canOpen(access, href))) throw new Error("This page isn't shared with you.")
  } else {
    if (previewing) throw new EditError("This is a preview, so nothing is saved.")
    if (!pages.every((href) => canEdit(access, href))) throw new EditError("You can look at this website but not change it.")
  }
  return workspace
}
