import { currentUser } from "./users"

/** Check at the entry point, even when the proxy has already checked sign-in. */
export async function requireUser() {
  const user = await currentUser()
  if (!user) throw new Error("Sign in first.")
  return user
}

export async function requireOwner() {
  const user = await requireUser()
  if (user.role !== "owner") throw new Error("Only the installation owner can do this.")
  return user
}

/** A workspace id from a cookie, URL or form is never proof of ownership. */
export async function requireWorkspaceAccess(workspaceId: string) {
  const user = await requireUser()
  const { db } = await import("@/db")
  const { workspaces } = await import("@/db/schema")
  const { and, eq } = await import("drizzle-orm")
  const [workspace] = await db.select().from(workspaces).where(and(
    eq(workspaces.id, workspaceId), eq(workspaces.ownerEmail, user.email),
  ))
  if (!workspace) throw new Error("Workspace not found.")
  return workspace
}
