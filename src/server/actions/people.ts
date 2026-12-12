
import { revalidatePath } from "@/server/request"
import { z } from "zod"
import { addUser, currentUser, getUser, removeUser } from "@/lib/auth/users"
import { setSignupOpen } from "@/lib/auth/signup"
import type { ActionResult } from "./metrics"

const Email = z.email()

export async function addPerson(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const me = await currentUser()
  if (me?.role !== "owner") return { ok: false, error: "Only the owner can add people." }

  const parsed = Email.safeParse(String(formData.get("email") ?? "").trim().toLowerCase())
  if (!parsed.success) return { ok: false, error: "Enter a full email address, like name@gmail.com." }
  if (await getUser(parsed.data)) return { ok: false, error: `${parsed.data} can already sign in.` }

  await addUser(parsed.data)
  revalidatePath("/settings/people")
  return { ok: true, message: `${parsed.data} can now sign in with Google.` }
}

export async function removePerson(email: string): Promise<ActionResult> {
  const me = await currentUser()
  if (me?.role !== "owner") return { ok: false, error: "Only the owner can remove people." }

  const target = await getUser(email)
  if (!target) return { ok: true, message: "Already removed." }
  if (target.role === "owner") return { ok: false, error: "The owner can't be removed." }

  await removeUser(email)
  revalidatePath("/settings/people")
  return { ok: true, message: `${email} can no longer sign in.` }
}

/** Owner only: lets anyone sign up with Google, or goes back to approving people from the waitlist. */
export async function setSignup(open: boolean): Promise<ActionResult> {
  const me = await currentUser()
  if (me?.role !== "owner") return { ok: false, error: "Only the owner can change sign-up." }
  await setSignupOpen(open)
  revalidatePath("/settings/people")
  return { ok: true, message: open ? "Anyone can now create an account." : "Sign-up is closed. New people join the waitlist." }
}
