import { createFileRoute } from "@tanstack/react-router"
import { currentUser, getAvatar } from "@/lib/auth/users"

/**
 * An uploaded profile photo. Each upload has its own id, so the response can
 * be cached for good. It stays behind sign-in like everything else.
 */
export const Route = createFileRoute("/api/avatar/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const user = await currentUser()
        if (!user) return new Response(null, { status: 401 })
        const avatar = await getAvatar(params.id, user)
        if (!avatar) return new Response(null, { status: 404 })
        return new Response(Buffer.from(avatar.data, "base64"), {
          headers: {
            "Content-Type": avatar.contentType,
            "Cache-Control": "private, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        })
      },
    },
  },
})
