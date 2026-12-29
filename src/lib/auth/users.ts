import { randomUUID } from "node:crypto"
import { and, asc, eq, ne } from "drizzle-orm"
import { cookies, headers } from "@/server/request"
import { perRequest, perRequestBy, requestState } from "@/server/context"
import { db } from "@/db"
import { runBatch } from "@/db/bulk"
import { appUsers, betaWaitlist, userAvatars } from "@/db/schema"
import { SESSION_COOKIE, readSession } from "./session"
import { devBypassEmail } from "./devBypass"

export async function isAllowed(email: string) {
  return Boolean(await getUser(email))
}

export async function listUsers() {
  return db.select().from(appUsers).where(eq(appUsers.active, true)).orderBy(asc(appUsers.addedAt))
}

export async function getUser(email: string) {
  const [row] = await db.select().from(appUsers).where(and(eq(appUsers.email, email.toLowerCase()), eq(appUsers.active, true)))
  return row ?? null
}

/** The same, asked once per request: the gate and every loader share the answer. */
export const getSignedInUser = perRequestBy(getUser)

/** The account for an email whether or not it may still sign in. */
export async function getAccount(email: string) {
  const [row] = await db.select().from(appUsers).where(eq(appUsers.email, email.toLowerCase()))
  return row ?? null
}

/** Approval grants sign-in only. The person creates their own workspaces. */
export async function addUser(email: string) {
  const normalized = email.trim().toLowerCase()
  const [user] = await db.insert(appUsers).values({ email: normalized, role: "member" })
    .onConflictDoUpdate({ target: appUsers.email, set: { active: true } }).returning()
  await db.update(betaWaitlist).set({ status: "approved" }).where(eq(betaWaitlist.email, normalized))
  return user
}

/**
 * Creates the account of someone signing in for the first time while sign-up
 * is open. Returns false for anyone the owner removed: removing a person must
 * keep them out, so an existing row is never switched back on here.
 */
export async function signUpUser(email: string) {
  const normalized = email.trim().toLowerCase()
  const created = await db.insert(appUsers).values({ email: normalized, role: "member" })
    .onConflictDoNothing({ target: appUsers.email }).returning({ email: appUsers.email })
  if (created.length) {
    await db.update(betaWaitlist).set({ status: "approved" }).where(eq(betaWaitlist.email, normalized))
  }
  return created.length > 0
}

/** Revoke sign-in without deleting the person's workspaces or provider history. */
export async function removeUser(email: string) {
  await db.update(appUsers).set({ active: false }).where(eq(appUsers.email, email.toLowerCase()))
}

export async function recordSignIn(email: string, name: string | null, picture: string | null) {
  await db
    .update(appUsers)
    .set({ lastSignInAt: new Date(), ...(name ? { name } : {}), ...(picture ? { picture } : {}) })
    .where(eq(appUsers.email, email.toLowerCase()))
}

/** Replaces the person's uploaded photo. Older uploads are deleted in the same step. */
export async function saveAvatar(email: string, contentType: string, data: string) {
  const id = randomUUID()
  const owner = email.toLowerCase()
  await runBatch([
    db.insert(userAvatars).values({ id, email: owner, contentType, data }),
    db.update(appUsers).set({ avatarId: id }).where(eq(appUsers.email, owner)),
    db.delete(userAvatars).where(and(eq(userAvatars.email, owner), ne(userAvatars.id, id))),
  ])
}

/** Drops the uploaded photo, so the Google photo (or initials) shows again. */
export async function removeAvatar(email: string) {
  const owner = email.toLowerCase()
  await runBatch([
    db.update(appUsers).set({ avatarId: null }).where(eq(appUsers.email, owner)),
    db.delete(userAvatars).where(eq(userAvatars.email, owner)),
  ])
}

export async function getAvatar(id: string, viewer?: { email: string; role: string }) {
  const [row] = await db
    .select({ contentType: userAvatars.contentType, data: userAvatars.data })
    .from(userAvatars)
    .where(and(eq(userAvatars.id, id), viewer ? eq(userAvatars.email, viewer.email) : undefined))
  return row ?? null
}

/**
 * The signed-in person, for pages and actions. The proxy has already let them
 * in. Cached per request, so the layout and the page share one lookup.
 */
export const currentUser = perRequest(async () => {
  // An AI agent's key names the person. Cookies play no part in its requests.
  const agent = requestState()?.agent
  if (agent) return getSignedInUser(agent.email)
  const devEmail = devBypassEmail((await headers()).get("host"))
  if (devEmail) return getSignedInUser(devEmail)
  const session = readSession((await cookies()).get(SESSION_COOKIE)?.value)
  return session ? getSignedInUser(session.email) : null
})
