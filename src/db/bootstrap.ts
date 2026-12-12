import { sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "./index"
import { appUsers, channels } from "./schema"
import { CHANNELS } from "../lib/constants"

/** Explicit operator setup. Never run automatically from a web request. */
export async function bootstrapInstance(ownerEmail: string) {
  const email = z.email().parse(ownerEmail.trim().toLowerCase())
  return db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE app_users IN EXCLUSIVE MODE`)
    const users = await tx.select({ email: appUsers.email, role: appUsers.role }).from(appUsers)
    if (users.length && !users.some((u) => u.email === email && u.role === "owner")) {
      throw new Error("This installation already has users. Bootstrap cannot replace its owner.")
    }
    await tx.insert(appUsers).values({ email, role: "owner" }).onConflictDoNothing()
    await tx.insert(channels).values(CHANNELS.map((c) => ({ ...c }))).onConflictDoNothing()
    return { created: users.length === 0 }
  })
}
