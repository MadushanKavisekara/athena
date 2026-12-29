import { createFileRoute } from "@tanstack/react-router"
import { token } from "@/server/agents/oauth"

export const Route = createFileRoute("/oauth/token")({
  server: { handlers: { POST: ({ request }) => token(request) } },
})
