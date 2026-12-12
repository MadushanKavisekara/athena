import "@tanstack/react-start/server-only"
import { z } from "zod"
import { db } from "@/db"
import { betaWaitlist } from "@/db/schema"

const signup = z.object({
  email: z.email().max(254).transform((email) => email.toLowerCase()),
  name: z.string().trim().max(80),
  website: z.string().trim().max(253).refine((value) => !value || /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,63}$/i.test(value), "Enter a website domain, such as example.com."),
})

/** Joining the waitlist never creates a user or changes an existing approval. */
export async function joinWaitlist(input: unknown) {
  const result = signup.safeParse(input)
  if (!result.success) return { ok: false as const, error: result.error.issues[0]?.message ?? "Check your details." }
  await db.insert(betaWaitlist).values({ ...result.data, name: result.data.name || null, website: result.data.website || null }).onConflictDoNothing()
  return { ok: true as const }
}
