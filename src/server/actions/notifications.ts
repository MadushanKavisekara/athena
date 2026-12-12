
import { requireUser } from "@/lib/auth/access"
import { markAllNotificationsRead } from "@/db/notifications"

/** Opening the bell counts as reading everything in it. */
export async function markNotificationsRead() {
  const user = await requireUser()
  await markAllNotificationsRead(user.email)
}
