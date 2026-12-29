import { createFileRoute } from "@tanstack/react-router"
import { revoke } from "@/server/agents/oauth"

export const Route = createFileRoute("/oauth/revoke")({
  server: { handlers: { POST: ({ request }) => revoke(request) } },
})
