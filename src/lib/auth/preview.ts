import { z } from "zod"
import { cookies } from "@/server/request"
import { cleanPages } from "@/lib/access"

const PREVIEW_COOKIE = "athena_preview"

/**
 * An owner looking at their own workspace as someone they share it with. It
 * can only take away from what the owner may do, so the cookie needs no
 * signature.
 */
const previewSchema = z.object({
  workspaceId: z.string().min(1).max(100),
  label: z.string().max(254),
  level: z.enum(["view", "edit"]),
  pages: z.array(z.string().max(200)).max(100).transform(cleanPages).nullable(),
})

export type Preview = z.infer<typeof previewSchema>

export async function readPreview(): Promise<Preview | null> {
  const value = (await cookies()).get(PREVIEW_COOKIE)?.value
  if (!value) return null
  try {
    const parsed = previewSchema.safeParse(JSON.parse(value))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export async function writePreview(preview: Preview) {
  // No max age: closing the browser ends it.
  (await cookies()).set(PREVIEW_COOKIE, JSON.stringify(preview), { path: "/", httpOnly: true, sameSite: "lax" })
}

export async function clearPreview() {
  (await cookies()).delete(PREVIEW_COOKIE)
}
