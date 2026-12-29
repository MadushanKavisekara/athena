import { and, asc, count, eq, isNull, lt, or } from "drizzle-orm"
import { db } from "."
import { perRequestBy } from "@/server/context"
import { appUsers, workspaceMembers, workspaces } from "./schema"
import type { AccessLevel } from "@/lib/access"

export const MAX_MEMBERS = 50

type MemberAccess = { level: AccessLevel; pages: string[] | null }

/** Everyone a workspace is shared with, oldest invite first. */
export async function getMembers(workspaceId: string) {
  return db
    .select({
      email: workspaceMembers.email,
      level: workspaceMembers.level,
      pages: workspaceMembers.pages,
      invitedAt: workspaceMembers.invitedAt,
      lastOpenedAt: workspaceMembers.lastOpenedAt,
      name: appUsers.name,
    })
    .from(workspaceMembers)
    .leftJoin(appUsers, eq(appUsers.email, workspaceMembers.email))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.invitedAt), asc(workspaceMembers.email))
}

export async function getMember(workspaceId: string, email: string) {
  const [row] = await db.select().from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.email, email.toLowerCase())))
  return row ?? null
}

/** Whether any workspace is shared with this email, which lets it sign in. */
export async function isInvited(email: string) {
  const [row] = await db.select({ email: workspaceMembers.email }).from(workspaceMembers)
    .where(eq(workspaceMembers.email, email.toLowerCase())).limit(1)
  return Boolean(row)
}

/**
 * Workspaces shared with someone, with who shared them. Archived ones are
 * left out. Asked once per request.
 */
export const getSharedWorkspaces = perRequestBy(async (email: string) =>
  db
    .select({ workspace: workspaces, member: workspaceMembers, ownerName: appUsers.name })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .innerJoin(appUsers, eq(appUsers.email, workspaces.ownerEmail))
    .where(and(eq(workspaceMembers.email, email.toLowerCase()), isNull(workspaces.archivedAt)))
    .orderBy(asc(workspaces.name)))

export async function countMembers(workspaceId: string) {
  const [row] = await db.select({ n: count() }).from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId))
  return row.n
}

/** Returns false when they already have access. */
export async function addMember(workspaceId: string, email: string, access: MemberAccess) {
  const added = await db.insert(workspaceMembers).values({ workspaceId, email: email.toLowerCase(), ...access })
    .onConflictDoNothing().returning({ email: workspaceMembers.email })
  return added.length > 0
}

/** Returns false when they no longer have access. */
export async function setMemberAccess(workspaceId: string, email: string, access: MemberAccess) {
  const saved = await db.update(workspaceMembers).set(access)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.email, email.toLowerCase())))
    .returning({ email: workspaceMembers.email })
  return saved.length > 0
}

export async function removeMember(workspaceId: string, email: string) {
  await db.delete(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.email, email.toLowerCase())))
}

/** Notes that they opened the workspace, at most once an hour. */
export async function recordOpened(workspaceId: string, email: string) {
  const now = new Date()
  await db.update(workspaceMembers).set({ lastOpenedAt: now }).where(and(
    eq(workspaceMembers.workspaceId, workspaceId),
    eq(workspaceMembers.email, email.toLowerCase()),
    or(isNull(workspaceMembers.lastOpenedAt), lt(workspaceMembers.lastOpenedAt, new Date(now.getTime() - 60 * 60_000))),
  ))
}
