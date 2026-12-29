import { createFileRoute } from "@tanstack/react-router"
import { register } from "@/server/agents/oauth"

export const Route = createFileRoute("/oauth/register")({
  server: { handlers: { POST: ({ request }) => register(request) } },
})
