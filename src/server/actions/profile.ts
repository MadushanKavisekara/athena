
import { cookies, revalidatePath } from "@/server/request"
import { purgeAccount } from "@/db/deleteData"
import { SESSION_COOKIE } from "@/lib/auth/session"
import { WORKSPACE_COOKIE } from "@/lib/workspace"
import { currentUser, removeAvatar, saveAvatar } from "@/lib/auth/users"
import type { ActionResult } from "./metrics"
import { prepareAvatar } from "@/lib/avatarUpload"

/**
 * The browser crops and shrinks the photo to a small square before sending
 * it, so anything near this size is not one of ours.
 */
const MAX_BYTES = 300 * 1024

export async function uploadAvatar(formData: FormData): Promise<ActionResult> {
  const me = await currentUser()
  if (!me) return { ok: false, error: "Sign in again, then try once more." }

  const file = formData.get("photo")
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo first." }
  if (file.size > MAX_BYTES) return { ok: false, error: "That photo is too large. Try a smaller one." }

  const bytes = Buffer.from(await file.arrayBuffer())
  let photo: Awaited<ReturnType<typeof prepareAvatar>>
  try { photo = await prepareAvatar(bytes) } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Choose a JPG or PNG photo." }
  }
  await saveAvatar(me.email, photo.contentType, photo.bytes.toString("base64"))
  revalidatePath("/", "layout")
  return { ok: true, message: "Photo updated." }
}

export async function deleteAvatar(): Promise<ActionResult> {
  const me = await currentUser()
  if (!me) return { ok: false, error: "Sign in again, then try once more." }

  await removeAvatar(me.email)
  revalidatePath("/", "layout")
  return {
    ok: true,
    message: me.picture ? "Photo removed. Your Google photo shows instead." : "Photo removed.",
  }
}

/**
 * Deletes the signed-in person's account, every workspace they own and all of
 * its data, then signs them out. They type their email to confirm. The
 * installation owner can't delete their own account here.
 */
export async function deleteMyAccount(confirmEmail: string): Promise<ActionResult> {
  const me = await currentUser()
  if (!me) return { ok: false, error: "Sign in again, then try once more." }
  if (me.role === "owner") return { ok: false, error: "The owner account can't be deleted from here." }
  if (confirmEmail.trim().toLowerCase() !== me.email) {
    return { ok: false, error: "Type your email address exactly as shown to confirm." }
  }
  await purgeAccount(me.email)
  const store = await cookies()
  store.delete(SESSION_COOKIE)
  store.delete(WORKSPACE_COOKIE)
  return { ok: true, message: "Your account and all its data have been deleted." }
}
