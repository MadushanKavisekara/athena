import { eq } from "drizzle-orm"
import { db } from "@/db"
import { settings } from "@/db/schema"

const SIGNUP_KEY = "signup:open"

/**
 * Whether anyone with a Google account can create an account by signing in.
 * On unless the owner turns it off in Settings > People. When it is off, only
 * people on the People list can sign in and everyone else is sent to the waitlist.
 */
export async function isSignupOpen() {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, SIGNUP_KEY))
  return row?.value !== false
}

export async function setSignupOpen(open: boolean) {
  await db.insert(settings).values({ key: SIGNUP_KEY, value: open })
    .onConflictDoUpdate({ target: settings.key, set: { value: open } })
}
