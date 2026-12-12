import { createFileRoute } from "@tanstack/react-router"
import { SESSION_COOKIE } from "@/lib/auth/session"
import { isSameOrigin, appOrigin } from "@/lib/appOrigin"
import { redirectResponse } from "@/server/responses"

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: ({ request }) => {
        if (!isSameOrigin(request)) return Response.json({ error: "Not allowed." }, { status: 403 })
        return redirectResponse(new URL("/login", appOrigin()), { status: 303, clear: [SESSION_COOKIE] })
      },
    },
  },
})
