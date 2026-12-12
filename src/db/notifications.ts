import "@tanstack/react-start/server-only"
import { and, desc, eq, isNull, notInArray } from "drizzle-orm"
import { db } from "./index"
import { notifications, workspaces } from "./schema"

export type NotificationLevel = "error" | "warning" | "success"

/** How many notices the bell keeps. Older ones are removed as new ones arrive. */
const KEEP = 50

/**
 * Adds a notice for a workspace's owner. With a `topic`, an unread notice on
 * the same topic is updated in place and moved to the top instead, so the
 * bell never fills with the same failure day after day.
 */
export async function notify(input: {
  workspaceId: string
  level: NotificationLevel
  title: string
  body?: string | null
  href?: string | null
  topic?: string | null
}) {
  const [workspace] = await db
    .select({ ownerEmail: workspaces.ownerEmail })
    .from(workspaces)
    .where(eq(workspaces.id, input.workspaceId))
  if (!workspace) return

  const values = {
    level: input.level,
    title: input.title,
    body: input.body ?? null,
    href: input.href ?? null,
    createdAt: new Date(),
  }
  if (input.topic) {
    const updated = await db
      .update(notifications)
      .set(values)
      .where(and(
        eq(notifications.ownerEmail, workspace.ownerEmail),
        eq(notifications.topic, input.topic),
        isNull(notifications.readAt),
      ))
      .returning({ id: notifications.id })
    if (updated.length) return
  }
  await db.insert(notifications).values({
    id: `note_${crypto.randomUUID()}`,
    ownerEmail: workspace.ownerEmail,
    workspaceId: input.workspaceId,
    topic: input.topic ?? null,
    ...values,
  })
  const keep = db
    .select({ id: notifications.id })
    .from(notifications)
    .where(eq(notifications.ownerEmail, workspace.ownerEmail))
    .orderBy(desc(notifications.createdAt))
    .limit(KEEP)
  await db
    .delete(notifications)
    .where(and(eq(notifications.ownerEmail, workspace.ownerEmail), notInArray(notifications.id, keep)))
}

/** The problem on this topic went away, so its unread notice no longer needs attention. */
export async function resolveNotification(ownerEmail: string, topic: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(
      eq(notifications.ownerEmail, ownerEmail),
      eq(notifications.topic, topic),
      isNull(notifications.readAt),
    ))
}

export type NotificationView = Awaited<ReturnType<typeof getNotifications>>[number]

export async function getNotifications(ownerEmail: string) {
  return db
    .select({
      id: notifications.id,
      level: notifications.level,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
      workspaceId: notifications.workspaceId,
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
    })
    .from(notifications)
    .leftJoin(workspaces, eq(workspaces.id, notifications.workspaceId))
    .where(eq(notifications.ownerEmail, ownerEmail))
    .orderBy(desc(notifications.createdAt))
    .limit(KEEP)
}

export async function markAllNotificationsRead(ownerEmail: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.ownerEmail, ownerEmail), isNull(notifications.readAt)))
}
