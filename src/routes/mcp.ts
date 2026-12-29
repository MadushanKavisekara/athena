import { createFileRoute } from "@tanstack/react-router"
import { handleAgentRequest } from "@/server/agents/mcp"

/** The address AI agents connect to. Every request carries its own key. */
export const Route = createFileRoute("/mcp")({
  server: { handlers: { ANY: ({ request }) => handleAgentRequest(request) } },
})
