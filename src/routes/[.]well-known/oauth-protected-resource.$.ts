import { createFileRoute } from "@tanstack/react-router"
import { resourceMetadata } from "@/server/agents/oauth"

/** Tells an AI app where to sign in for the agent address, /mcp. */
export const Route = createFileRoute("/.well-known/oauth-protected-resource/$")({
  server: { handlers: { GET: () => resourceMetadata() } },
})
