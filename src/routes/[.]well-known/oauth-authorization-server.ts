import { createFileRoute } from "@tanstack/react-router"
import { serverMetadata } from "@/server/agents/oauth"

/** Tells an AI app how Athena's sign-in for agents works. */
export const Route = createFileRoute("/.well-known/oauth-authorization-server")({
  server: { handlers: { GET: () => serverMetadata() } },
})
